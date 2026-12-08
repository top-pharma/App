/**
 * @file PurchaseReceiptsPage.jsx
 * @description
 * صفحة إدارة إيصالات استلام المشتريات — v13.0 (2026-12-08)
 * ✅ v13.0:
 * - إضافة زر "عرض" (Eye) لكل إيصال — يفتح Modal بالتفاصيل الكاملة.
 * - إضافة زر "تعديل" (Pencil) للمسودات فقط — يفتح النموذج معبأ.
 * - إعادة ترتيب أزرار المسودة: تعديل / تأكيد / إلغاء.
 * - إضافة زر "مرتجع مشتريات" للإيصالات المعتمدة — ينقل إلى صفحة مرتجعات الموردين.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus, Receipt, Search, X, AlertCircle, CheckCircle2, Clock, Ban,
  PackageCheck, XCircle, Banknote, Printer, Eye, Pencil, RotateCcw,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as purchaseReceiptsAPI from '../api/purchaseReceiptsAPI.js';

import Button from '../components/UI/Button.jsx';
import Input from '../components/UI/Input.jsx';
import Table from '../components/UI/Table.jsx';
import Pagination from '../components/UI/Pagination.jsx';
import Modal from '../components/UI/Modal.jsx';
import PurchaseReceiptForm from '../components/Sales/PurchaseReceiptForm.jsx';
import CashSelector from '../components/Finance/CashSelector.jsx';

import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';
import { PAYMENT_TYPE_LABELS_AR } from '../utils/constants.js';

// ═══════════════════════════════════════════════
// 1. مكونات مساعدة
// ═══════════════════════════════════════════════

function StatusBadge({ status }) {
  const map = {
    draft: { label: 'مسودة', class: 'bg-neutral-200 text-neutral-700', icon: Clock },
    received: { label: 'تم الاستلام', class: 'bg-success-100 text-success-800', icon: CheckCircle2 },
    cancelled: { label: 'ملغى', class: 'bg-danger-100 text-danger-800', icon: Ban },
  };
  const config = map[status] || map.draft;
  const Icon = config.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold ${config.class}`}>
      <Icon size={12} />
      {config.label}
    </span>
  );
}

function MiniStat({ label, value, color = 'primary' }) {
  const colors = {
    primary: 'text-primary-700',
    warning: 'text-warning-700',
    danger: 'text-danger-700',
    success: 'text-success-700',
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

function PurchaseReceiptsPage() {
  const { isAdmin, isStorekeeper } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [receipts, setReceipts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 });
  const [stats, setStats] = useState({ total: 0, draft: 0, received: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentTypeFilter, setPaymentTypeFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [currentLimit, setCurrentLimit] = useState(20);

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState(null); // null = new

  const [viewTarget, setViewTarget] = useState(null); // receipt to view
  const [viewLoading, setViewLoading] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const [cashFundId, setCashFundId] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = {
      page: currentPage,
      limit: currentLimit,
      sortBy: 'receiptDate',
      sortOrder: 'desc',
    };
    if (debouncedSearch) params.search = debouncedSearch;
    if (statusFilter) params.status = statusFilter;
    if (paymentTypeFilter) params.paymentType = paymentTypeFilter;

    try {
      const result = await purchaseReceiptsAPI.listPurchaseReceipts(params);
      setReceipts(result.items || []);
      setPagination(result.pagination || { page: 1, limit: 20, total: 0 });
    } catch (err) {
      setError(err?.error?.message || err?.message || 'فشل تحميل المشتريات.');
    } finally {
      setLoading(false);
    }
  }, [currentPage, currentLimit, debouncedSearch, statusFilter, paymentTypeFilter]);

  const loadStats = useCallback(async () => {
    try {
      const [totalRes, draftRes, receivedRes] = await Promise.all([
        purchaseReceiptsAPI.listPurchaseReceipts({ limit: 1 }),
        purchaseReceiptsAPI.listPurchaseReceipts({ status: 'draft', limit: 1 }),
        purchaseReceiptsAPI.listPurchaseReceipts({ status: 'received', limit: 1 }),
      ]);
      setStats({
        total: totalRes.pagination?.total || 0,
        draft: draftRes.pagination?.total || 0,
        received: receivedRes.pagination?.total || 0,
      });
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    loadReceipts();
    loadStats();
  }, [loadReceipts, loadStats]);

  const handleClearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPaymentTypeFilter('');
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(search || statusFilter || paymentTypeFilter);

  const handleCreateSuccess = () => {
    setIsFormOpen(false);
    setEditingReceipt(null);
    toast.success(editingReceipt ? 'تم تعديل الإيصال.' : 'تم إنشاء إيصال الاستلام.');
    loadReceipts();
    loadStats();
  };

  // ✅ عرض التفاصيل
  const handleView = async (row) => {
    setViewTarget(row);
    setViewLoading(true);
    try {
      const full = await purchaseReceiptsAPI.getPurchaseReceipt(row.id);
      setViewTarget(full.data || full);
    } catch (err) {
      toast.error('فشل تحميل تفاصيل الإيصال');
      setViewTarget(null);
    } finally {
      setViewLoading(false);
    }
  };

  // ✅ فتح التعديل
  const handleEdit = async (row) => {
    try {
      const full = await purchaseReceiptsAPI.getPurchaseReceipt(row.id);
      setEditingReceipt(full.data || full);
      setIsFormOpen(true);
    } catch (err) {
      toast.error('فشل تحميل الإيصال للتعديل');
    }
  };

  const handleOpenConfirm = (row) => {
    setConfirmTarget(row);
    setCashFundId('');
    setBankAccountId('');
  };

  const handleConfirmReceipt = async () => {
    if (!confirmTarget) return;
    const paidAmount = Number(confirmTarget.paidAmount) || 0;
    const method = confirmTarget.paymentType === 'cash' ? 'cash' : 'bank';

    if (paidAmount > 0 && method === 'cash' && !cashFundId) {
      toast.error('اختر الصندوق أولاً.'); return;
    }
    if (paidAmount > 0 && method === 'bank' && !bankAccountId) {
      toast.error('اختر الحساب البنكي أولاً.'); return;
    }

    setIsProcessing(true);
    try {
      const payload = {};
      if (paidAmount > 0) {
        if (method === 'cash') payload.cashFundId = cashFundId;
        if (method === 'bank') payload.bankAccountId = bankAccountId;
      }
      await purchaseReceiptsAPI.confirmPurchaseReceipt(confirmTarget.id, payload);
      toast.success('تم تأكيد الاستلام وإضافة البضاعة للمخزون.');
      setConfirmTarget(null);
      loadReceipts();
      loadStats();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل تأكيد الاستلام.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelReceipt = async () => {
    if (!cancelReason.trim()) { toast.error('سبب الإلغاء مطلوب.'); return; }
    setIsProcessing(true);
    try {
      await purchaseReceiptsAPI.cancelPurchaseReceipt(cancelTarget.id, {
        cancelReason: cancelReason.trim(),
      });
      toast.success('تم إلغاء الإيصال.');
      setCancelTarget(null);
      setCancelReason('');
      loadReceipts();
      loadStats();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل إلغاء الإيصال.');
    } finally {
      setIsProcessing(false);
    }
  };

  // ✅ الانتقال لمرتجع مشتريات
  const handleCreateReturn = (row) => {
    navigate(`/sales/supplier-returns?receiptId=${row.id}`);
  };

  // ─── أعمدة الجدول ───
  const columns = [
    {
      key: 'receiptNumber', label: 'رقم الإيصال',
      render: (row) => (
        <span className="font-mono text-sm text-primary-800 font-bold">{row.receiptNumber}</span>
      ),
    },
    {
      key: 'supplier', label: 'المورّد',
      render: (row) => (
        <div>
          <p className="font-medium text-neutral-900">{row.supplier?.name || '—'}</p>
          <p className="text-xs text-neutral-500">{row.supplier?.code || ''}</p>
        </div>
      ),
    },
    {
      key: 'supplierInvoiceNumber', label: 'فاتورة المورد',
      render: (row) => <span className="font-mono text-xs">{row.supplierInvoiceNumber || '—'}</span>,
    },
    {
      key: 'receiptDate', label: 'التاريخ',
      render: (row) => <span className="text-sm">{formatDate(row.receiptDate)}</span>,
    },
    {
      key: 'paymentType', label: 'نوع الدفع',
      render: (row) => <span className="text-sm">{PAYMENT_TYPE_LABELS_AR[row.paymentType] || '—'}</span>,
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
      key: 'actions', label: 'إجراءات', align: 'center', width: '320px',
      render: (row) => {
        const isDraft = row.status === 'draft';
        const isReceived = row.status === 'received';
        const isCancelled = row.status === 'cancelled';
        const canEdit = isDraft && (isAdmin || isStorekeeper);

        return (
          <div className="flex items-center justify-center gap-1 flex-wrap">
            {/* ✅ زر عرض (لكل الحالات) */}
            <Button variant="ghost" size="sm" icon={Eye} onClick={() => handleView(row)} title="عرض التفاصيل">
              {''}
            </Button>
            {/* ✅ زر طباعة — يفتح تاب جديد بمعاينة الطباعة */}
            <Button
              variant="ghost"
              size="sm"
              icon={Printer}
              onClick={() => window.open(`/print/purchase-receipt/${row.id}?autoprint=1`, '_blank')}
              title="طباعة الإيصال"
              className="text-neutral-700 hover:bg-neutral-100"
            >
              {''}
            </Button>

            {/* ✅ المسودة: تعديل */}
            {canEdit && (
              <Button variant="ghost" size="sm" icon={Pencil} onClick={() => handleEdit(row)} title="تعديل" className="text-primary-600 hover:bg-primary-50">
                {''}
              </Button>
            )}

            {/* ✅ المسودة: تأكيد */}
            {canEdit && (
              <Button variant="ghost" size="sm" icon={PackageCheck} onClick={() => handleOpenConfirm(row)} title="تأكيد الاستلام" className="text-success-600 hover:bg-success-50">
                {''}
              </Button>
            )}

            {/* ✅ المسودة: إلغاء */}
            {canEdit && (
              <Button variant="ghost" size="sm" icon={XCircle} onClick={() => { setCancelTarget(row); setCancelReason(''); }} title="إلغاء" className="text-danger-600 hover:bg-danger-50">
                {''}
              </Button>
            )}

            {/* ✅ المعتمد: مرتجع مشتريات */}
            {isReceived && (isAdmin || isStorekeeper) && (
              <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => handleCreateReturn(row)} title="إنشاء مرتجع مشتريات" className="text-warning-600 hover:bg-warning-50">
                مرتجع
              </Button>
            )}

            {/* ملغى: لا أزرار إجراءات */}
            {isCancelled && <span className="text-xs text-neutral-400">—</span>}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* الترويسة */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <Receipt size={24} className="text-primary-700" />
            إيصالات استلام المشتريات
          </h1>
          <p className="text-sm text-neutral-600 mt-1">استلام البضاعة من الموردين وإدخالها للمخزون</p>
        </div>
        <Button variant="primary" icon={Plus} onClick={() => { setEditingReceipt(null); setIsFormOpen(true); }}>
          إيصال استلام جديد
        </Button>
      </div>

      {/* الإحصاءات */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <MiniStat label="الإجمالي" value={stats.total} color="primary" />
        <MiniStat label="مسودات" value={stats.draft} color="warning" />
        <MiniStat label="مستلمة" value={stats.received} color="success" />
        <MiniStat label="المعروض" value={pagination.total} color="primary" />
      </div>

      {/* الفلاتر */}
      <div className="bg-white rounded-lg border border-neutral-200 p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <Input placeholder="ابحث برقم الإيصال أو فاتورة المورد..." icon={Search} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
            <option value="">كل الحالات</option>
            <option value="draft">مسودة</option>
            <option value="received">تم الاستلام</option>
            <option value="cancelled">ملغى</option>
          </select>
          <select value={paymentTypeFilter} onChange={(e) => { setPaymentTypeFilter(e.target.value); setCurrentPage(1); }} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
            <option value="">كل الأنواع</option>
            <option value="cash">نقدي</option>
            <option value="credit">آجل</option>
            <option value="partial">جزئي</option>
          </select>
        </div>
        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-neutral-600">{pagination.total} نتيجة</span>
            <button type="button" onClick={handleClearFilters} className="flex items-center gap-1 text-primary-700 hover:text-primary-900 font-medium">
              <X size={14} /> مسح الفلاتر
            </button>
          </div>
        )}
      </div>

      {/* الخطأ */}
      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded-lg p-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-danger-800"><AlertCircle size={18} /><span className="text-sm">{error}</span></div>
          <Button variant="ghost" size="sm" onClick={loadReceipts}>إعادة المحاولة</Button>
        </div>
      )}

      {/* الجدول */}
      <Table columns={columns} data={receipts} loading={loading && receipts.length === 0} emptyMessage="لا توجد إيصالات استلام مطابقة للبحث" rowKey="id" />

      {pagination.total > 0 && (
        <Pagination page={currentPage} limit={currentLimit} total={pagination.total}
          onPageChange={setCurrentPage}
          onLimitChange={(limit) => { setCurrentLimit(limit); setCurrentPage(1); }} />
      )}

      {/* Modal: عرض التفاصيل */}
      <Modal
        isOpen={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={`تفاصيل الإيصال ${viewTarget?.receiptNumber || ''}`}
        size="xl"
        footer={<Button variant="ghost" onClick={() => setViewTarget(null)}>إغلاق</Button>}
      >
        {viewLoading ? (
          <div className="py-12 text-center text-neutral-500">جاري التحميل...</div>
        ) : viewTarget ? (
          <div className="space-y-4">
            {/* ترويسة */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div className="bg-neutral-50 rounded p-2">
                <p className="text-xs text-neutral-500">المورّد</p>
                <p className="font-bold">{viewTarget.supplier?.name || '—'}</p>
              </div>
              <div className="bg-neutral-50 rounded p-2">
                <p className="text-xs text-neutral-500">فاتورة المورد</p>
                <p className="font-mono font-bold">{viewTarget.supplierInvoiceNumber || '—'}</p>
              </div>
              <div className="bg-neutral-50 rounded p-2">
                <p className="text-xs text-neutral-500">التاريخ</p>
                <p className="font-bold">{formatDate(viewTarget.receiptDate)}</p>
              </div>
              <div className="bg-neutral-50 rounded p-2">
                <p className="text-xs text-neutral-500">الحالة</p>
                <StatusBadge status={viewTarget.status} />
              </div>
            </div>

            {/* البنود */}
            <div>
              <h4 className="font-bold mb-2 text-sm">البنود ({viewTarget.items?.length || 0})</h4>
              <div className="border border-neutral-200 rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-neutral-100">
                    <tr>
                      <th className="px-2 py-1.5 text-right">الصنف</th>
                      <th className="px-2 py-1.5 text-center">الدفعة</th>
                      <th className="px-2 py-1.5 text-center">الصلاحية</th>
                      <th className="px-2 py-1.5 text-center">الكمية</th>
                      <th className="px-2 py-1.5 text-center">بونص</th>
                      <th className="px-2 py-1.5 text-center">التكلفة</th>
                      <th className="px-2 py-1.5 text-center">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewTarget.items || []).map((it, i) => (
                      <tr key={i} className="border-t border-neutral-200">
                        <td className="px-2 py-1.5 font-medium">{it.item?.tradeName || it.itemName || '—'}</td>
                        <td className="px-2 py-1.5 text-center font-mono">{it.batch}</td>
                        <td className="px-2 py-1.5 text-center">{formatDate(it.expiry)}</td>
                        <td className="px-2 py-1.5 text-center font-bold">{formatNumber(it.quantity)}</td>
                        <td className="px-2 py-1.5 text-center">{formatNumber(it.bonusQuantity || 0)}</td>
                        <td className="px-2 py-1.5 text-center numeric">{formatCurrency(it.unitCost, false)}</td>
                        <td className="px-2 py-1.5 text-center font-bold numeric">{formatCurrency(it.total, false)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* الملخص المالي */}
            <div className="bg-neutral-50 rounded p-3 space-y-1 text-sm">
              <div className="flex justify-between"><span>المجموع الفرعي:</span><span className="numeric">{formatCurrency(viewTarget.subtotal || 0)}</span></div>
              {viewTarget.discount > 0 && <div className="flex justify-between text-danger-700"><span>خصم:</span><span className="numeric">-{formatCurrency(viewTarget.discount)}</span></div>}
              {viewTarget.taxAmount > 0 && <div className="flex justify-between"><span>ضريبة:</span><span className="numeric">{formatCurrency(viewTarget.taxAmount)}</span></div>}
              <div className="flex justify-between font-bold border-t pt-1"><span>الإجمالي:</span><span className="numeric">{formatCurrency(viewTarget.total || 0)}</span></div>
              <div className="flex justify-between text-success-700"><span>المدفوع:</span><span className="numeric">{formatCurrency(viewTarget.paidAmount || 0)}</span></div>
              <div className="flex justify-between text-danger-700 font-bold"><span>المتبقي:</span><span className="numeric">{formatCurrency(viewTarget.remainingAmount || 0)}</span></div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Modal: إنشاء/تعديل */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => { setIsFormOpen(false); setEditingReceipt(null); }}
        title={editingReceipt ? 'تعديل إيصال الاستلام' : 'إيصال استلام مشتريات جديد'}
        size="full"
        closeOnOverlay={false}
      >
        <PurchaseReceiptForm
          mode={editingReceipt ? 'edit' : 'new'}
          initialData={editingReceipt}
          onSuccess={handleCreateSuccess}
          onCancel={() => { setIsFormOpen(false); setEditingReceipt(null); }}
        />
      </Modal>

      {/* Modal: تأكيد الاستلام */}
      <Modal
        isOpen={Boolean(confirmTarget)}
        onClose={() => { setConfirmTarget(null); setCashFundId(''); setBankAccountId(''); }}
        title="تأكيد الاستلام"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setConfirmTarget(null); setCashFundId(''); setBankAccountId(''); }} disabled={isProcessing}>إلغاء</Button>
            <Button variant="primary" onClick={handleConfirmReceipt} loading={isProcessing}>تأكيد</Button>
          </>
        }
      >
        {confirmTarget && (
          <div className="space-y-4">
            <div className="bg-neutral-50 rounded-md p-3 text-sm space-y-1">
              <div className="flex justify-between"><span>رقم الإيصال:</span><span className="font-mono font-bold">{confirmTarget.receiptNumber}</span></div>
              <div className="flex justify-between"><span>المورّد:</span><span className="font-medium">{confirmTarget.supplier?.name || '—'}</span></div>
              <div className="flex justify-between"><span>الإجمالي:</span><span className="font-bold numeric">{formatCurrency(confirmTarget.total)}</span></div>
            </div>
            {Number(confirmTarget.paidAmount) > 0 && (
              <div className="border-t pt-3">
                <h4 className="text-sm font-bold mb-2 flex items-center gap-2"><Banknote size={16} className="text-primary-700" />مصدر الدفع</h4>
                <CashSelector
                  method={confirmTarget.paymentType === 'cash' ? 'cash' : 'bank'}
                  value={confirmTarget.paymentType === 'cash' ? cashFundId : bankAccountId}
                  onChange={confirmTarget.paymentType === 'cash' ? setCashFundId : setBankAccountId}
                  required showBalance
                  label={confirmTarget.paymentType === 'cash' ? 'الصندوق المستلم منه' : 'الحساب البنكي'}
                />
              </div>
            )}
            <div className="bg-success-50 border border-success-200 rounded p-3 text-sm text-success-800">
              <CheckCircle2 size={16} className="inline mr-1" />
              بعد التأكيد ستُضاف البضاعة للمخزون وتُسجَّل القيود المحاسبية.
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: إلغاء المسودة */}
      <Modal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="إلغاء إيصال الاستلام"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelTarget(null)} disabled={isProcessing}>رجوع</Button>
            <Button variant="danger" onClick={handleCancelReceipt} loading={isProcessing}>تأكيد الإلغاء</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 bg-danger-50 border border-danger-200 rounded p-3 text-sm text-danger-800">
            <AlertCircle size={20} className="flex-shrink-0 mt-0.5" />
            <p>سيتم إلغاء المسودة نهائياً. لا يمكن التراجع.</p>
          </div>
          <div>
            <label className="block mb-1.5 text-sm font-medium text-neutral-700">سبب الإلغاء *</label>
            <textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300" rows={3} placeholder="اذكر سبب الإلغاء..." required />
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default PurchaseReceiptsPage;