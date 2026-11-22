/**
 * @file PurchaseReceiptsPage.jsx
 * @description
 * صفحة إيصالات الاستلام — #4 (البونص).
 *
 * ✅ v10.17 (2026-11-19) — #4:
 * - عمود بونص في الجدول (يظهر الإجمالي — أخضر إذا > 0)
 * - زر طباعة لكل إيصال (يستخدم PurchaseReceiptPrint)
 * - زر تأكيد (للمسودات) — مع Modal اختيار الصندوق
 * - زر إلغاء (للمسودات)
 * - فلتر: الحالة + المورد + المخزن + بحث
 * - الإحصائيات: إجمالي / مسودات / مستلمة / ملغاة
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus, Search, X, Eye, Printer, CheckCircle2, XCircle, AlertCircle,
  Package, Clock, Ban, Gift, RefreshCw, Send,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as purchaseReceiptsAPI from '../api/purchaseReceiptsAPI.js';
import * as suppliersAPI from '../api/suppliersAPI.js';
import * as warehousesAPI from '../api/warehousesAPI.js';
import * as cashFundsAPI from '../api/cashFundsAPI.js';

import Button from '../components/UI/Button.jsx';
import Input from '../components/UI/Input.jsx';
import Table from '../components/UI/Table.jsx';
import Pagination from '../components/UI/Pagination.jsx';
import Modal from '../components/UI/Modal.jsx';
import Card from '../components/UI/Card.jsx';
import Loading from '../components/UI/Loading.jsx';
import PurchaseReceiptForm from '../components/Sales/PurchaseReceiptForm.jsx';
import PurchaseReceiptPrint from '../components/Sales/PurchaseReceiptPrint.jsx';

import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';

// ═══════════════════════════════════════════════════════════════
// 1. Helpers
// ═══════════════════════════════════════════════════════════════

function StatusBadge({ status }) {
  const map = {
    draft: { label: 'مسودة', class: 'bg-neutral-200 text-neutral-700', icon: Clock },
    received: { label: 'مستلم', class: 'bg-success-100 text-success-800', icon: CheckCircle2 },
    cancelled: { label: 'ملغى', class: 'bg-danger-100 text-danger-800', icon: Ban },
  };
  const c = map[status] || map.draft;
  const Icon = c.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold ${c.class}`}>
      <Icon size={12} />{c.label}
    </span>
  );
}

function MiniStat({ label, value, color = 'primary' }) {
  const colors = {
    primary: 'text-primary-700',
    warning: 'text-warning-700',
    danger: 'text-danger-700',
    success: 'text-success-700',
    neutral: 'text-neutral-700',
  };
  return (
    <div className="bg-white rounded-lg border border-neutral-200 px-4 py-3">
      <p className="text-xs text-neutral-500 mb-1">{label}</p>
      <p className={`text-lg font-bold numeric ${colors[color]}`}>{formatNumber(value)}</p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// 2. Main Component
// ═══════════════════════════════════════════════════════════════

function PurchaseReceiptsPage() {
  const { isAdmin, isStorekeeper, isAccountant } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  // State — list
  const [receipts, setReceipts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({ total: 0, drafts: 0, received: 0, cancelled: 0 });

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [currentLimit, setCurrentLimit] = useState(20);

  // Dropdowns
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [cashFunds, setCashFunds] = useState([]);

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [printReceipt, setPrintReceipt] = useState(null);
  const [printLoading, setPrintLoading] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmFundId, setConfirmFundId] = useState('');
  const [confirmProcessing, setConfirmProcessing] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelProcessing, setCancelProcessing] = useState(false);

  // ═══════════════════════════════════════════════════════════════
  // 3. Load
  // ═══════════════════════════════════════════════════════════════

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = {
        page: currentPage,
        limit: currentLimit,
        sortBy: 'receiptDate',
        sortOrder: 'desc',
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (supplierFilter) params.supplierId = supplierFilter;
      if (warehouseFilter) params.warehouse = warehouseFilter;

      const result = await purchaseReceiptsAPI.listPurchaseReceipts(params);
      setReceipts(result.items || []);
      setPagination(result.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل الإيصالات.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [currentPage, currentLimit, debouncedSearch, statusFilter, supplierFilter, warehouseFilter, toast]);

  const loadStats = useCallback(async () => {
    try {
      const [totalRes, draftRes, receivedRes, cancelledRes] = await Promise.all([
        purchaseReceiptsAPI.listPurchaseReceipts({ limit: 1 }),
        purchaseReceiptsAPI.listPurchaseReceipts({ status: 'draft', limit: 1 }),
        purchaseReceiptsAPI.listPurchaseReceipts({ status: 'received', limit: 1 }),
        purchaseReceiptsAPI.listPurchaseReceipts({ status: 'cancelled', limit: 1 }),
      ]);
      setStats({
        total: totalRes.pagination?.total || 0,
        drafts: draftRes.pagination?.total || 0,
        received: receivedRes.pagination?.total || 0,
        cancelled: cancelledRes.pagination?.total || 0,
      });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setCurrentPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { loadReceipts(); }, [loadReceipts]);
  useEffect(() => { loadStats(); }, [loadStats]);

  // Load dropdowns
  useEffect(() => {
    (async () => {
      try {
        const [supRes, whRes, fundsRes] = await Promise.all([
          suppliersAPI.listSuppliers({ limit: 100, isActive: true }),
          warehousesAPI.listWarehouses({ limit: 100, isActive: true }),
          cashFundsAPI.getCashFunds({ limit: 50 }),
        ]);
        setSuppliers(supRes.items || []);
        setWarehouses(whRes.items || []);
        setCashFunds(fundsRes.items || []);
      } catch { /* ignore */ }
    })();
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // 4. Actions
  // ═══════════════════════════════════════════════════════════════

  const handleCreateSuccess = () => {
    setIsFormOpen(false);
    loadReceipts();
    loadStats();
    toast.success('تم إنشاء الإيصال (مسودة) — أكّده لإدخال البضاعة للمخزون.');
  };

  // ✅ #4: طباعة — تحتاج جلب الإيصال الكامل (مع populate)
  const handlePrint = async (row) => {
    setPrintLoading(true);
    try {
      const full = await purchaseReceiptsAPI.getPurchaseReceipt(row.id);
      setPrintReceipt(full);
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل تحميل الإيصال للطباعة.');
    } finally {
      setPrintLoading(false);
    }
  };

  // ✅ #4: تأكيد — يفتح Modal اختيار الصندوق
  const openConfirmModal = (row) => {
    setConfirmTarget(row);
    // اختر الصندوق الافتراضي تلقائياً
    const defaultFund = cashFunds.find((f) => f.isDefault);
    setConfirmFundId(defaultFund?.id || cashFunds[0]?.id || '');
  };

  const handleConfirm = async () => {
    if (!confirmTarget) return;
    const remaining = (confirmTarget.total || 0) - (confirmTarget.paidAmount || 0);
    if (remaining > 0 && confirmTarget.paymentType === 'cash' && !confirmFundId) {
      toast.error('اختر الصندوق لدفع المتبقي.');
      return;
    }

    setConfirmProcessing(true);
    try {
      await purchaseReceiptsAPI.confirmPurchaseReceipt(confirmTarget.id, {
        cashFundId: confirmFundId || null,
      });
      toast.success('تم تأكيد الاستلام — تم إدخال البضاعة للمخزون.');
      setConfirmTarget(null);
      setConfirmFundId('');
      loadReceipts();
      loadStats();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل التأكيد.');
    } finally {
      setConfirmProcessing(false);
    }
  };

  const openCancelModal = (row) => {
    setCancelTarget(row);
    setCancelReason('');
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelProcessing(true);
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
      toast.error(err?.error?.message || err?.message || 'فشل الإلغاء.');
    } finally {
      setCancelProcessing(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setSupplierFilter('');
    setWarehouseFilter('');
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(search || statusFilter || supplierFilter || warehouseFilter);

  // ═══════════════════════════════════════════════════════════════
  // 5. Columns
  // ═══════════════════════════════════════════════════════════════

  const columns = [
    {
      key: 'receiptNumber',
      label: 'رقم الإيصال',
      render: (row) => (
        <Link to={`/sales/purchase-receipts/${row.id}`} className="font-mono text-sm text-primary-800 font-bold hover:underline">
          {row.receiptNumber}
        </Link>
      ),
    },
    {
      key: 'supplier',
      label: 'المورد',
      render: (row) => (
        <div>
          <p className="font-medium text-neutral-900">{row.supplier?.name || '—'}</p>
          <p className="text-xs text-neutral-500">{row.supplierInvoiceNumber || ''}</p>
        </div>
      ),
    },
    {
      key: 'warehouse',
      label: 'المخزن',
      render: (row) => (
        <span className="text-sm text-neutral-700">{row.warehouse?.name || '—'}</span>
      ),
    },
    {
      key: 'receiptDate',
      label: 'التاريخ',
      render: (row) => <span className="text-sm">{formatDate(row.receiptDate)}</span>,
    },
    {
      key: 'items',
      label: 'البنود',
      align: 'center',
      render: (row) => (
        <span className="text-sm numeric">{row.items?.length || 0}</span>
      ),
    },
    {
      // ✅ #4: عمود بونص
      key: 'bonusTotal',
      label: 'بونص',
      align: 'center',
      render: (row) => {
        const bonus = Number(row.bonusTotal) || 0;
        if (bonus <= 0) {
          return <span className="text-neutral-400 text-xs">—</span>;
        }
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-100 text-success-800 font-bold text-xs">
            <Gift size={12} />
            <span className="numeric">+{formatNumber(bonus)}</span>
          </span>
        );
      },
    },
    {
      key: 'total',
      label: 'الإجمالي',
      align: 'end',
      render: (row) => (
        <span className="font-medium numeric">{formatCurrency(row.total, false)}</span>
      ),
    },
    {
      key: 'paidAmount',
      label: 'المدفوع',
      align: 'end',
      render: (row) => (
        <span className="font-medium numeric text-success-700">{formatCurrency(row.paidAmount || 0, false)}</span>
      ),
    },
    {
      key: 'remainingAmount',
      label: 'المتبقي',
      align: 'end',
      render: (row) => {
        const remaining = Number(row.remainingAmount) || 0;
        return (
          <span className={`font-medium numeric ${remaining > 0 ? 'text-danger-700' : 'text-neutral-500'}`}>
            {formatCurrency(remaining, false)}
          </span>
        );
      },
    },
    {
      key: 'status',
      label: 'الحالة',
      align: 'center',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      label: 'إجراءات',
      align: 'center',
      width: '220px',
      render: (row) => {
        const isDraft = row.status === 'draft';
        const isReceived = row.status === 'received';
        const canPrint = row.status !== 'cancelled';

        return (
          <div className="flex items-center justify-center gap-1 flex-wrap">
            {/* عرض */}
            <Link to={`/sales/purchase-receipts/${row.id}`}>
              <Button variant="ghost" size="sm" icon={Eye} title="عرض">
                {''}
              </Button>
            </Link>

            {/* تأكيد (للمسودات فقط) */}
            {isDraft && (isAdmin || isStorekeeper) && (
              <Button
                variant="ghost"
                size="sm"
                icon={Send}
                onClick={() => openConfirmModal(row)}
                title="تأكيد الاستلام"
                className="text-success-600 hover:bg-success-50"
              >
                {''}
              </Button>
            )}

            {/* إلغاء (للمسودات فقط) */}
            {isDraft && (isAdmin || isAccountant) && (
              <Button
                variant="ghost"
                size="sm"
                icon={XCircle}
                onClick={() => openCancelModal(row)}
                title="إلغاء"
                className="text-danger-600 hover:bg-danger-50"
              >
                {''}
              </Button>
            )}

            {/* طباعة (دائماً ما عدا الملغاة) */}
            {canPrint && (
              <Button
                variant="ghost"
                size="sm"
                icon={Printer}
                onClick={() => handlePrint(row)}
                title="طباعة"
                loading={printLoading}
              >
                {''}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  // ═══════════════════════════════════════════════════════════════
  // 6. Render
  // ═══════════════════════════════════════════════════════════════

  const canCreate = isAdmin || isStorekeeper;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <Package size={24} className="text-primary-700" />
            إيصالات الاستلام
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            استلام البضاعة من الموردين
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" icon={RefreshCw} onClick={() => { loadReceipts(); loadStats(); }}>
            تحديث
          </Button>
          {canCreate && (
            <Button variant="primary" icon={Plus} onClick={() => setIsFormOpen(true)}>
              إيصال استلام جديد
            </Button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <MiniStat label="الإجمالي" value={stats.total} color="primary" />
        <MiniStat label="مسودات" value={stats.drafts} color="warning" />
        <MiniStat label="مستلمة" value={stats.received} color="success" />
        <MiniStat label="ملغاة" value={stats.cancelled} color="danger" />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg border border-neutral-200 p-4">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div className="md:col-span-2">
            <Input
              placeholder="بحث برقم الإيصال أو رقم فاتورة المورد..."
              icon={Search}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm"
          >
            <option value="">كل الحالات</option>
            <option value="draft">مسودة</option>
            <option value="received">مستلم</option>
            <option value="cancelled">ملغى</option>
          </select>
          <select
            value={supplierFilter}
            onChange={(e) => { setSupplierFilter(e.target.value); setCurrentPage(1); }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm"
          >
            <option value="">كل الموردين</option>
            {suppliers.map((s) => (
              <option key={s.id || s._id} value={s.id || s._id}>{s.name}</option>
            ))}
          </select>
          <select
            value={warehouseFilter}
            onChange={(e) => { setWarehouseFilter(e.target.value); setCurrentPage(1); }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm"
          >
            <option value="">كل المخازن</option>
            {warehouses.map((w) => (
              <option key={w.id || w._id} value={w.id || w._id}>{w.name}</option>
            ))}
          </select>
        </div>
        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-neutral-600">{pagination.total} نتيجة</span>
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1 text-primary-700 hover:text-primary-900 font-medium"
            >
              <X size={14} /> مسح الفلاتر
            </button>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded-lg p-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-danger-800">
            <AlertCircle size={18} /><span className="text-sm">{error}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={loadReceipts}>إعادة المحاولة</Button>
        </div>
      )}

      {/* Table */}
      <Table
        columns={columns}
        data={receipts}
        loading={loading && receipts.length === 0}
        emptyMessage="لا توجد إيصالات استلام مطابقة"
        rowKey="id"
      />

      {/* Pagination */}
      {pagination.total > 0 && (
        <Pagination
          page={currentPage}
          limit={currentLimit}
          total={pagination.total}
          onPageChange={setCurrentPage}
          onLimitChange={(l) => { setCurrentLimit(l); setCurrentPage(1); }}
        />
      )}

      {/* Modal: Create Form */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title="إيصال استلام جديد"
        size="full"
        closeOnOverlay={false}
      >
        <PurchaseReceiptForm
          onSuccess={handleCreateSuccess}
          onCancel={() => setIsFormOpen(false)}
        />
      </Modal>

      {/* Modal: Print */}
      {printReceipt && (
        <PurchaseReceiptPrint
          receipt={printReceipt}
          company={{
            name: 'شركة توب فارما التجارية لتوزيع الأدوية',
            subtitle: 'أدوية - مستلزمات طبية - كوزمتك',
            phone: '+249 123 456 789',
            email: 'info@toppharma.sd',
            address: 'الخرطوم - السودان',
            logoUrl: '/logo.png',
          }}
          onClose={() => setPrintReceipt(null)}
        />
      )}

      {/* Modal: Confirm */}
      <Modal
        isOpen={Boolean(confirmTarget)}
        onClose={() => { setConfirmTarget(null); setConfirmFundId(''); }}
        title="تأكيد استلام البضاعة"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setConfirmTarget(null); setConfirmFundId(''); }} disabled={confirmProcessing}>
              إلغاء
            </Button>
            <Button variant="primary" icon={CheckCircle2} onClick={handleConfirm} loading={confirmProcessing}>
              تأكيد الاستلام
            </Button>
          </>
        }
      >
        {confirmTarget && (
          <div className="space-y-4">
            <div className="bg-info-50 border border-info-200 rounded p-3 text-sm text-info-800 flex items-start gap-2">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <div>
                <p>عند التأكيد: تُضاف البضاعة للمخزون (مع البونص إن وُجد)، ويُسجَّل الدفع.</p>
                {Number(confirmTarget.bonusTotal) > 0 && (
                  <p className="mt-1 font-bold text-success-800">
                    🎁 البونص: {formatNumber(confirmTarget.bonusTotal)} وحدة
                  </p>
                )}
              </div>
            </div>

            <div className="bg-neutral-50 rounded p-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <span>الإيصال:</span>
                <span className="font-mono font-bold">{confirmTarget.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>المورد:</span>
                <span className="font-medium">{confirmTarget.supplier?.name}</span>
              </div>
              <div className="flex justify-between">
                <span>الإجمالي:</span>
                <span className="numeric font-bold">{formatCurrency(confirmTarget.total)}</span>
              </div>
              <div className="flex justify-between">
                <span>المدفوع:</span>
                <span className="numeric text-success-700">{formatCurrency(confirmTarget.paidAmount || 0)}</span>
              </div>
              <div className="flex justify-between border-t pt-2">
                <span className="font-bold">المتبقي:</span>
                <span className="numeric font-bold text-danger-700">{formatCurrency(confirmTarget.remainingAmount || 0)}</span>
              </div>
            </div>

            {/* اختيار الصندوق إن كان هناك دفع */}
            {(confirmTarget.paymentType === 'cash' || Number(confirmTarget.remainingAmount) > 0) && cashFunds.length > 0 && (
              <div>
                <label className="block mb-1 text-sm font-medium">الصندوق (للدفع):</label>
                <select
                  value={confirmFundId}
                  onChange={(e) => setConfirmFundId(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
                >
                  <option value="">— اختر —</option>
                  {cashFunds.map((f) => (
                    <option key={f.id || f._id} value={f.id || f._id}>
                      {f.name} — رصيد: {formatCurrency(f.currentBalance || 0, false)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal: Cancel */}
      <Modal
        isOpen={Boolean(cancelTarget)}
        onClose={() => { setCancelTarget(null); setCancelReason(''); }}
        title="إلغاء الإيصال"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setCancelTarget(null); setCancelReason(''); }} disabled={cancelProcessing}>
              رجوع
            </Button>
            <Button variant="danger" onClick={handleCancel} loading={cancelProcessing}>
              تأكيد الإلغاء
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="bg-danger-50 border border-danger-200 rounded p-3 text-sm text-danger-800 flex items-start gap-2">
            <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
            <p>سيتم إلغاء الإيصال نهائياً. لا يمكن التراجع.</p>
          </div>
          <div>
            <label className="block mb-1.5 text-sm font-medium text-neutral-700">سبب الإلغاء (اختياري)</label>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm"
              placeholder="اذكر سبب الإلغاء..."
              maxLength={500}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default PurchaseReceiptsPage;