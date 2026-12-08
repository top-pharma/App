/**
 * @file InvoicesPage.jsx
 * @description صفحة الفواتير — v13.0 (2026-12-08)
 * ✅ v13.0:
 * - إضافة أزرار "اعتماد سريع" و "إلغاء سريع" مباشرة من القائمة.
 * - إضافة Modal للاعتماد السريع (يحدد طريقة الدفع).
 * - إضافة Modal للإلغاء السريع (يطلب السبب).
 */

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Plus, FileText, Search, X, Eye, AlertCircle, Clock, CheckCircle2, Ban,
  FileEdit, Send, Banknote, Printer, XCircle, Loader2,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useInvoices } from '../hooks/useInvoices.js';
import { useToast } from '../hooks/useToast.js';

import Button from '../components/UI/Button.jsx';
import Input from '../components/UI/Input.jsx';
import Table from '../components/UI/Table.jsx';
import Pagination from '../components/UI/Pagination.jsx';
import Modal from '../components/UI/Modal.jsx';
import InvoiceForm from '../components/Sales/InvoiceForm.jsx';

import { INVOICE_STATUS_LABELS_AR, PAYMENT_TYPE_LABELS_AR } from '../utils/constants.js';
import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';
import * as invoicesAPI from '../api/invoicesAPI.js';

// ═══════════════════════════════════════════════
// 1. مكونات فرعية
// ═══════════════════════════════════════════════

function StatusBadge({ status }) {
  const map = {
    draft: { label: 'فاتورة مبدئية', class: 'bg-neutral-200 text-neutral-700', icon: FileEdit },
    pending: { label: 'معلقة', class: 'bg-warning-100 text-warning-800', icon: Clock },
    paid: { label: 'مدفوعة', class: 'bg-success-100 text-success-800', icon: CheckCircle2 },
    partial: { label: 'مدفوعة جزئياً', class: 'bg-info-100 text-info-800', icon: Clock },
    overdue: { label: 'متأخرة', class: 'bg-danger-100 text-danger-800', icon: AlertCircle },
    cancelled: { label: 'ملغاة', class: 'bg-neutral-200 text-neutral-700', icon: Ban },
  };
  const c = map[status] || map.pending;
  const Icon = c.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold ${c.class}`}>
      <Icon size={12} />{c.label}
    </span>
  );
}

function MiniStat({ label, value, color = 'primary' }) {
  const colors = {
    primary: 'text-primary-700', warning: 'text-warning-700',
    danger: 'text-danger-700', success: 'text-success-700',
    neutral: 'text-neutral-700',
  };
  return (
    <div className="bg-white rounded-lg border border-neutral-200 px-4 py-3">
      <p className="text-xs text-neutral-500 mb-1">{label}</p>
      <p className={`text-lg font-bold numeric ${colors[color]}`}>{formatNumber(value)}</p>
    </div>
  );
}

// ═══════════════════════════════════════════════
// 2. المكون الرئيسي
// ═══════════════════════════════════════════════

function InvoicesPage() {
  const { isAdmin, isAccountant, isSalesRep } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const {
    invoices, pagination, loading, error, stats,
    fetchInvoices, fetchStats, resetError,
  } = useInvoices();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentTypeFilter, setPaymentTypeFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [currentLimit, setCurrentLimit] = useState(10);

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isDraftFormOpen, setIsDraftFormOpen] = useState(false);

  // Quick Actions
  const [finalizeModal, setFinalizeModal] = useState(null); // { invoice }
  const [finalizeData, setFinalizeData] = useState({ paymentType: 'cash', paidAmount: 0 });
  const [isFinalizing, setIsFinalizing] = useState(false);

  const [cancelModal, setCancelModal] = useState(null); // { invoice }
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  // ✅ 🅳: فتح نموذج الإنشاء تلقائياً عند الوصول من Dashboard
  useEffect(() => {
    if (location.state?.openCreateForm) {
      setIsFormOpen(true);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, navigate]);

  useEffect(() => { fetchStats?.(); }, [fetchStats]);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setCurrentPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadInvoices = useCallback(() => {
    const params = {
      page: currentPage, limit: currentLimit,
      sortBy: 'invoiceDate', sortOrder: 'desc',
    };
    if (debouncedSearch) params.search = debouncedSearch;
    if (statusFilter) params.status = statusFilter;
    if (paymentTypeFilter) params.paymentType = paymentTypeFilter;
    fetchInvoices(params);
  }, [currentPage, currentLimit, debouncedSearch, statusFilter, paymentTypeFilter, fetchInvoices]);

  useEffect(() => { loadInvoices(); }, [loadInvoices]);

  const handleClearFilters = () => {
    setSearch(''); setStatusFilter(''); setPaymentTypeFilter(''); setCurrentPage(1);
  };
  const hasActiveFilters = Boolean(search || statusFilter || paymentTypeFilter);

  const handleCreateSuccess = () => {
    setIsFormOpen(false);
    setIsDraftFormOpen(false);
    loadInvoices();
    fetchStats?.();
  };

  // ✅ إجراء الاعتماد السريع
  const openFinalizeModal = (invoice) => {
    setFinalizeModal(invoice);
    setFinalizeData({
      paymentType: 'cash',
      paidAmount: invoice.total // افتراضياً نقدي كامل
    });
  };

  const handleQuickFinalize = async () => {
    if (!finalizeModal) return;
    setIsFinalizing(true);
    try {
      await invoicesAPI.finalizeInvoice(finalizeModal.id, {
        paymentType: finalizeData.paymentType,
        paidAmount: finalizeData.paymentType === 'cash' ? finalizeModal.total : Number(finalizeData.paidAmount) || 0,
        dueDate: finalizeData.paymentType === 'credit' ? new Date(Date.now() + 30 * 86400000).toISOString() : undefined,
      });
      toast.success('تم اعتماد الفاتورة بنجاح');
      setFinalizeModal(null);
      loadInvoices();
      fetchStats?.();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل اعتماد الفاتورة');
    } finally {
      setIsFinalizing(false);
    }
  };

  // ✅ إجراء الإلغاء السريع
  const openCancelModal = (invoice) => {
    setCancelModal(invoice);
    setCancelReason('');
  };

  const handleQuickCancel = async () => {
    if (!cancelModal || !cancelReason.trim()) {
      toast.error('يجب إدخال سبب الإلغاء');
      return;
    }
    setIsCancelling(true);
    try {
      await invoicesAPI.cancelInvoice(cancelModal.id, { cancelReason: cancelReason.trim() });
      toast.success('تم إلغاء الفاتورة');
      setCancelModal(null);
      loadInvoices();
      fetchStats?.();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل إلغاء الفاتورة');
    } finally {
      setIsCancelling(false);
    }
  };

  const formatDueDate = (dueDate) => {
    if (!dueDate) return '—';
    const d = new Date(dueDate);
    if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return '—';
    return formatDate(dueDate);
  };

  const columns = [
    {
      key: 'invoiceNumber', label: 'رقم الفاتورة',
      render: (row) => (
        <span className="font-mono text-sm text-primary-800 font-bold">{row.invoiceNumber}</span>
      ),
    },
    {
      key: 'pharmacy', label: 'الصيدلية',
      render: (row) => (
        <div>
          <p className="font-medium text-neutral-900">{row.pharmacy?.name || '—'}</p>
          <p className="text-xs text-neutral-500">{row.pharmacy?.phone || ''}</p>
        </div>
      ),
    },
    {
      key: 'invoiceDate', label: 'التاريخ',
      render: (row) => <span className="text-sm">{formatDate(row.invoiceDate)}</span>,
    },
    {
      key: 'dueDate', label: 'الاستحقاق',
      render: (row) => <span className="text-sm">{formatDueDate(row.dueDate)}</span>,
    },
    {
      key: 'total', label: 'الإجمالي', align: 'end',
      render: (row) => <span className="font-medium numeric">{formatCurrency(row.total, false)}</span>,
    },
    {
      key: 'remainingAmount', label: 'المتبقي', align: 'end',
      render: (row) => (
        <span className={`font-medium numeric ${row.remainingAmount > 0 ? 'text-danger-700' : 'text-success-700'}`}>
          {formatCurrency(row.remainingAmount, false)}
        </span>
      ),
    },
    {
      key: 'status', label: 'الحالة', align: 'center',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions', label: 'إجراءات', align: 'center',
      render: (row) => {
        const isDraft = row.status === 'draft';
        const isCancelled = row.status === 'cancelled';
        const canPay = !isDraft && !isCancelled && row.remainingAmount > 0;
        const canCancel = !isCancelled && (isDraft || row.paidAmount === 0);

        return (
          <div className="flex items-center justify-center gap-1 flex-wrap">
            {/* عرض / متابعة */}
            <Link to={`/sales/invoices/${row.id}`}>
              <Button variant="ghost" size="sm" icon={isDraft ? FileEdit : Eye} title={isDraft ? 'متابعة التعديل' : 'عرض التفاصيل'}>
                {''}
              </Button>
            </Link>

            <Button
              variant="ghost"
              size="sm"
              icon={Printer}
              onClick={() => window.open(`/print/sales-invoice/${row.id}?autoprint=1`, '_blank')}
              title="طباعة الفاتورة"
              className="text-neutral-700 hover:bg-neutral-100"
            >
              {''}
            </Button>

            {/* اعتماد سريع (للمسودات فقط) */}
            {isDraft && (
              <Button
                variant="ghost"
                size="sm"
                icon={Send}
                onClick={() => openFinalizeModal(row)}
                className="text-success-600 hover:bg-success-50"
                title="اعتماد وتحويل لفاتورة مبيعات"
              >
                {''}
              </Button>
            )}

            {/* دفع (للفواتير النشطة) */}
            {canPay && (
              <Link to={`/sales/invoices/${row.id}`}>
                <Button variant="ghost" size="sm" icon={Banknote} title="تسجيل دفعة">
                  {''}
                </Button>
              </Link>
            )}

            {/* إلغاء سريع */}
            {canCancel && (
              <Button
                variant="ghost"
                size="sm"
                icon={XCircle}
                onClick={() => openCancelModal(row)}
                className="text-danger-600 hover:bg-danger-50"
                title="إلغاء الفاتورة"
              >
                {''}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <FileText size={24} className="text-primary-700" />الفواتير
          </h1>
          <p className="text-sm text-neutral-600 mt-1">إدارة فواتير المبيعات والفواتير المبدئية</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" icon={FileEdit} onClick={() => setIsDraftFormOpen(true)}>
            إنشاء فاتورة مبدئية
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setIsFormOpen(true)}>
            إنشاء فاتورة
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <MiniStat label="الإجمالي" value={stats?.total || 0} color="primary" />
        <MiniStat label="فواتير مبدئية" value={stats?.drafts || 0} color="neutral" />
        <MiniStat label="غير مدفوعة" value={stats?.unpaid || 0} color="warning" />
        <MiniStat label="متأخرة" value={stats?.overdue || 0} color="danger" />
        <MiniStat label="المعروض" value={pagination.total || 0} color="success" />
      </div>

      <div className="bg-white rounded-lg border border-neutral-200 p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <Input placeholder="ابحث برقم الفاتورة أو اسم الصيدلية..." icon={Search}
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
            className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
            <option value="">كل الحالات</option>
            {Object.entries(INVOICE_STATUS_LABELS_AR).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
          <select value={paymentTypeFilter}
            onChange={(e) => { setPaymentTypeFilter(e.target.value); setCurrentPage(1); }}
            className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
            <option value="">كل الأنواع</option>
            {Object.entries(PAYMENT_TYPE_LABELS_AR).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </div>
        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-neutral-600">{pagination.total} نتيجة</span>
            <button type="button" onClick={handleClearFilters}
              className="flex items-center gap-1 text-primary-700 hover:text-primary-900 font-medium">
              <X size={14} />مسح الفلاتر
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded-lg p-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-danger-800">
            <AlertCircle size={18} /><span className="text-sm">{error}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { resetError(); loadInvoices(); }}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      <Table columns={columns} data={invoices}
        loading={loading && invoices.length === 0}
        emptyMessage="لا توجد فواتير مطابقة للبحث" rowKey="id" />

      {pagination.total > 0 && (
        <Pagination page={currentPage} limit={currentLimit} total={pagination.total}
          onPageChange={setCurrentPage}
          onLimitChange={(l) => { setCurrentLimit(l); setCurrentPage(1); }} />
      )}

      {/* Modal: إنشاء فاتورة (نهائية) */}
      <Modal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} title="إنشاء فاتورة جديدة" size="full" closeOnOverlay={false}>
        <InvoiceForm
          mode="new"
          onSubmit={async (payload) => {
            try {
              await invoicesAPI.createInvoice(payload);
              handleCreateSuccess();
              toast.success('تم إنشاء الفاتورة بنجاح');
            } catch (err) {
              toast.error(err?.error?.message || err?.message || 'فشل حفظ الفاتورة');
            }
          }}
          onSubmitDraft={async (payload) => {
            try {
              await invoicesAPI.createDraftInvoice(payload);
              handleCreateSuccess();
              toast.success('تم حفظ الفاتورة المبدئية');
            } catch (err) {
              toast.error(err?.error?.message || err?.message || 'فشل حفظ الفاتورة المبدئية');
            }
          }}
          onClose={() => setIsFormOpen(false)}
        />
      </Modal>

      {/* Modal: إنشاء فاتورة مبدئية */}
      <Modal isOpen={isDraftFormOpen} onClose={() => setIsDraftFormOpen(false)} title="إنشاء فاتورة مبدئية" size="full" closeOnOverlay={false}>
        <InvoiceForm
          mode="new"
          onSubmitDraft={async (payload) => {
            try {
              await invoicesAPI.createDraftInvoice(payload);
              handleCreateSuccess();
              toast.success('تم حفظ الفاتورة المبدئية');
            } catch (err) {
              toast.error(err?.error?.message || err?.message || 'فشل حفظ الفاتورة المبدئية');
            }
          }}
          onClose={() => setIsDraftFormOpen(false)}
        />
      </Modal>

      {/* ✅ Modal: الاعتماد السريع */}
      <Modal
        isOpen={Boolean(finalizeModal)}
        onClose={() => setFinalizeModal(null)}
        title={`اعتماد الفاتورة ${finalizeModal?.invoiceNumber || ''}`}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFinalizeModal(null)} disabled={isFinalizing}>إلغاء</Button>
            <Button variant="success" onClick={handleQuickFinalize} loading={isFinalizing} icon={Send}>
              اعتماد وتحويل
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="bg-info-50 border border-info-200 rounded p-3 text-sm text-info-800 flex items-start gap-2">
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            <p>سيتم تحويل الفاتورة المبدئية إلى فاتورة مبيعات نهائية، وخصم المخزون، وتسجيل القيود المحاسبية.</p>
          </div>

          <div>
            <label className="block mb-1.5 text-sm font-medium text-neutral-700">طريقة الدفع *</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFinalizeData({ paymentType: 'cash', paidAmount: finalizeModal?.total || 0 })}
                className={`py-2 px-3 rounded border text-sm font-medium ${finalizeData.paymentType === 'cash' ? 'bg-primary-50 border-primary-500 text-primary-700' : 'bg-white border-neutral-300 text-neutral-700'}`}
              >
                نقدي (كامل)
              </button>
              <button
                type="button"
                onClick={() => setFinalizeData({ paymentType: 'credit', paidAmount: 0 })}
                className={`py-2 px-3 rounded border text-sm font-medium ${finalizeData.paymentType === 'credit' ? 'bg-primary-50 border-primary-500 text-primary-700' : 'bg-white border-neutral-300 text-neutral-700'}`}
              >
                آجل
              </button>
            </div>
          </div>

          {finalizeData.paymentType === 'credit' && (
            <div className="bg-warning-50 border border-warning-200 rounded p-3 text-xs text-warning-800">
              سيتم إضافة إجمالي الفاتورة ({formatCurrency(finalizeModal?.total || 0)}) إلى رصيد الصيدلية الآجل.
            </div>
          )}

          <div className="bg-neutral-50 p-3 rounded flex justify-between font-bold">
            <span>إجمالي الفاتورة:</span>
            <span className="numeric">{formatCurrency(finalizeModal?.total || 0)}</span>
          </div>
        </div>
      </Modal>

      {/* ✅ Modal: الإلغاء السريع */}
      <Modal
        isOpen={Boolean(cancelModal)}
        onClose={() => setCancelModal(null)}
        title={`إلغاء الفاتورة ${cancelModal?.invoiceNumber || ''}`}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelModal(null)} disabled={isCancelling}>رجوع</Button>
            <Button variant="danger" onClick={handleQuickCancel} loading={isCancelling} icon={XCircle}>
              تأكيد الإلغاء
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="bg-danger-50 border border-danger-200 rounded p-3 text-sm text-danger-800 flex items-start gap-2">
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            <p>سيتم إلغاء الفاتورة نهائياً. إذا كانت مسودة، لن تؤثر على المخزون. إذا كانت معتمدة، سيتم إرجاع المخزون.</p>
          </div>

          <div>
            <label className="block mb-1.5 text-sm font-medium text-neutral-700">سبب الإلغاء *</label>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm focus:ring-2 focus:ring-danger-200 outline-none"
              placeholder="مثال: طلب العميل، خطأ في الإدخال..."
              required
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default InvoicesPage;