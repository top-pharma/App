/**
 * @file StocktakePage.jsx
 * @description صفحة الجرد — قائمة + إنشاء + تفاصيل + عدّ — #2.
 *
 * ✅ v11.0 (2026-12-06):
 * - إضافة بحث ديناميكي في اختيار الأصناف (بدلاً من تحميل كل الأصناف).
 * - إزالة availableItems (التي كانت تحمل 100 صنف فقط).
 * - البحث يستدعي itemsAPI.listItems({ search, limit: 20 }).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ClipboardList, Plus, Search, RefreshCw, AlertCircle, CheckCircle2,
  Clock, Ban, Eye, Play, Calculator, X, Package, FileText, ChevronRight,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as stocktakesAPI from '../api/stocktakesAPI.js';
import * as warehousesAPI from '../api/warehousesAPI.js';
import * as categoriesAPI from '../api/categoriesAPI.js';
import * as itemsAPI from '../api/itemsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Input from '../components/UI/Input.jsx';
import Modal from '../components/UI/Modal.jsx';
import Table from '../components/UI/Table.jsx';
import Pagination from '../components/UI/Pagination.jsx';
import Loading from '../components/UI/Loading.jsx';

import { formatDate, formatNumber } from '../utils/formatters.js';

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

function StatusBadge({ status }) {
  const map = {
    draft: { label: 'مسودة', icon: FileText, class: 'bg-neutral-200 text-neutral-700' },
    in_progress: { label: 'جارٍ', icon: Play, class: 'bg-info-100 text-info-800' },
    completed: { label: 'مكتمل', icon: CheckCircle2, class: 'bg-success-100 text-success-800' },
    cancelled: { label: 'ملغى', icon: Ban, class: 'bg-danger-100 text-danger-800' },
  };
  const c = map[status] || map.draft;
  const Icon = c.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold ${c.class}`}>
      <Icon size={12} />{c.label}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════
// Main Component
// ═══════════════════════════════════════════════════════════════

export default function StocktakePage() {
  const { isAdmin, isStorekeeper } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  // State
  const [stocktakes, setStocktakes] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Dropdowns
  const [warehouses, setWarehouses] = useState([]);
  const [categories, setCategories] = useState([]);

  // Create Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createWarehouse, setCreateWarehouse] = useState('');
  const [createScope, setCreateScope] = useState('full');
  const [createCategory, setCreateCategory] = useState('');
  const [createItemIds, setCreateItemIds] = useState([]);
  const [createFreeze, setCreateFreeze] = useState(false);
  const [createNotes, setCreateNotes] = useState('');
  const [creating, setCreating] = useState(false);

  // ✅ بحث الأصناف (ديناميكي)
  const [itemSearch, setItemSearch] = useState('');
  const [itemSearchResults, setItemSearchResults] = useState([]);
  const [itemSearchLoading, setItemSearchLoading] = useState(false);
  const [selectedItemsMap, setSelectedItemsMap] = useState({}); // { id: item }

  // Detail Modal
  const [detailStocktake, setDetailStocktake] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [itemCounts, setItemCounts] = useState({}); // { [index]: value }
  const [completing, setCompleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // ═══════════════════════════════════════════════════════════════
  // Load
  // ═══════════════════════════════════════════════════════════════

  const loadStocktakes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (warehouseFilter) params.warehouse = warehouseFilter;

      const result = await stocktakesAPI.listStocktakes(params);
      setStocktakes(result.items || []);
      setPagination(result.pagination || { page: 1, limit: 20, total: 0 });
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل الجلسات.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [page, limit, debouncedSearch, statusFilter, warehouseFilter, toast]);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { loadStocktakes(); }, [loadStocktakes]);

  // Load dropdowns
  useEffect(() => {
    (async () => {
      try {
        const [whRes, catRes] = await Promise.all([
          warehousesAPI.listWarehouses({ limit: 100, isActive: true }),
          categoriesAPI.listCategories({ limit: 100, isActive: true }),
        ]);
        setWarehouses(whRes.items || []);
        setCategories(catRes.items || []);
      } catch { /* ignore */ }
    })();
  }, []);

  // ✅ بحث ديناميكي للأصناف (debounced)
  useEffect(() => {
    if (!createModalOpen || createScope !== 'partial' || createCategory) return;

    const timer = setTimeout(async () => {
      if (!itemSearch.trim()) {
        setItemSearchResults([]);
        return;
      }
      setItemSearchLoading(true);
      try {
        const result = await itemsAPI.listItems({
          search: itemSearch.trim(),
          limit: 20,
          isActive: true,
        });
        setItemSearchResults(result.items || []);
      } catch (err) {
        console.error('خطأ في بحث الأصناف:', err);
      } finally {
        setItemSearchLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [itemSearch, createModalOpen, createScope, createCategory]);

  // ═══════════════════════════════════════════════════════════════
  // Actions
  // ═══════════════════════════════════════════════════════════════

  const openCreateModal = () => {
    setCreateWarehouse('');
    setCreateScope('full');
    setCreateCategory('');
    setCreateItemIds([]);
    setSelectedItemsMap({});
    setItemSearch('');
    setItemSearchResults([]);
    setCreateFreeze(false);
    setCreateNotes('');
    setCreateModalOpen(true);
  };

  const toggleItemSelection = (item, checked) => {
    setCreateItemIds((prev) =>
      checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
    );
    setSelectedItemsMap((prev) => {
      const next = { ...prev };
      if (checked) next[item.id] = item;
      else delete next[item.id];
      return next;
    });
  };

  const handleCreate = async () => {
    if (!createWarehouse) {
      toast.error('اختر المخزن.');
      return;
    }
    if (createScope === 'partial' && !createCategory && createItemIds.length === 0) {
      toast.error('الجرد الجزئي يتطلب تصنيفاً أو أصنافاً.');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        warehouse: createWarehouse,
        scope: createScope,
        freezeWarehouse: createFreeze,
        notes: createNotes || undefined,
      };
      if (createScope === 'partial') {
        payload.itemFilter = {
          category: createCategory || undefined,
          itemIds: createItemIds.length > 0 ? createItemIds : undefined,
        };
      }
      const st = await stocktakesAPI.createStocktake(payload);
      toast.success(`تم إنشاء جلسة ${st.stocktakeNumber} — ${st.items?.length || 0} بند`);
      setCreateModalOpen(false);
      loadStocktakes();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الإنشاء.');
    } finally {
      setCreating(false);
    }
  };

  const openDetail = async (row) => {
    setDetailLoading(true);
    setDetailStocktake(null);
    setItemCounts({});
    try {
      const st = await stocktakesAPI.getStocktake(row.id);
      setDetailStocktake(st);
      const counts = {};
      (st.items || []).forEach((it, idx) => {
        counts[idx] = it.countedQuantity !== null && it.countedQuantity !== undefined
          ? String(it.countedQuantity)
          : '';
      });
      setItemCounts(counts);
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل تحميل الجلسة.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStart = async (stocktakeId) => {
    try {
      const st = await stocktakesAPI.startStocktake(stocktakeId);
      setDetailStocktake(st);
      toast.success('تم بدء الجلسة.');
      loadStocktakes();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل البدء.');
    }
  };

  const handleCountUpdate = async (idx, value) => {
    if (!detailStocktake) return;
    setItemCounts((prev) => ({ ...prev, [idx]: value }));

    try {
      const payload = { countedQuantity: value === '' ? null : Number(value) };
      const st = await stocktakesAPI.updateItemCount(detailStocktake.id, idx, payload);
      setDetailStocktake(st);
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل تحديث العدّ.');
      const original = detailStocktake.items[idx];
      setItemCounts((prev) => ({
        ...prev,
        [idx]: original.countedQuantity !== null && original.countedQuantity !== undefined
          ? String(original.countedQuantity)
          : '',
      }));
    }
  };

  const handleComplete = async () => {
    if (!detailStocktake) return;
    if (detailStocktake.stats.countedItems < detailStocktake.stats.totalItems) {
      toast.error('لا يمكن الإكمال — لم تُعدّ كل البنود بعد.');
      return;
    }

    setCompleting(true);
    try {
      const result = await stocktakesAPI.completeStocktake(detailStocktake.id);
      toast.success(
        result.adjustment
          ? `تم الإكمال — مستند الضبط: ${result.adjustment.adjustmentNumber}`
          : 'تم الإكمال — لا توجد فروقات'
      );
      setDetailStocktake(null);
      loadStocktakes();
      if (result.adjustment) {
        setTimeout(() => navigate(`/inventory/stock-adjustments/${result.adjustment.id}`), 500);
      }
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الإكمال.');
    } finally {
      setCompleting(false);
    }
  };

  const handleCancel = async () => {
    if (!detailStocktake || !cancelReason.trim()) {
      toast.error('سبب الإلغاء مطلوب.');
      return;
    }
    setCancelling(true);
    try {
      await stocktakesAPI.cancelStocktake(detailStocktake.id, { cancelReason });
      toast.success('تم إلغاء الجلسة.');
      setDetailStocktake(null);
      setCancelReason('');
      loadStocktakes();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الإلغاء.');
    } finally {
      setCancelling(false);
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // Columns
  // ═══════════════════════════════════════════════════════════════

  const columns = [
    {
      key: 'stocktakeNumber',
      label: 'رقم الجلسة',
      render: (row) => (
        <span className="font-mono text-sm text-primary-800 font-bold">{row.stocktakeNumber}</span>
      ),
    },
    {
      key: 'warehouse',
      label: 'المخزن',
      render: (row) => <span className="text-sm">{row.warehouse?.name || '—'}</span>,
    },
    {
      key: 'scope',
      label: 'النطاق',
      align: 'center',
      render: (row) => (
        <span className="text-xs px-2 py-0.5 rounded bg-neutral-100 text-neutral-700">
          {row.scope === 'full' ? 'كامل' : 'جزئي'}
        </span>
      ),
    },
    {
      key: 'stats',
      label: 'الإنجاز',
      align: 'center',
      render: (row) => {
        const total = row.stats?.totalItems || 0;
        const counted = row.stats?.countedItems || 0;
        const pct = total > 0 ? Math.round((counted / total) * 100) : 0;
        return (
          <div className="flex flex-col items-center gap-1">
            <span className="text-xs numeric">{counted} / {total}</span>
            <div className="w-16 h-1.5 bg-neutral-200 rounded-full overflow-hidden">
              <div
                className={`h-full ${pct >= 100 ? 'bg-success-500' : pct >= 50 ? 'bg-info-500' : 'bg-warning-500'}`}
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: 'stats2',
      label: 'فروقات',
      align: 'center',
      render: (row) => (
        <span className={`text-sm numeric font-bold ${row.stats?.itemsWithDifference > 0 ? 'text-warning-700' : 'text-neutral-500'}`}>
          {row.stats?.itemsWithDifference || 0}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'التاريخ',
      render: (row) => <span className="text-xs">{formatDate(row.createdAt)}</span>,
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
      width: '120px',
      render: (row) => (
        <div className="flex items-center justify-center gap-1">
          <Button variant="ghost" size="sm" icon={Eye} onClick={() => openDetail(row)} title="عرض">
            {''}
          </Button>
          {row.status === 'draft' && (
            <Button
              variant="ghost"
              size="sm"
              icon={Play}
              onClick={() => { openDetail(row).then(() => handleStart(row.id)); }}
              title="بدء"
              className="text-info-600"
            >
              {''}
            </Button>
          )}
        </div>
      ),
    },
  ];

  // ═══════════════════════════════════════════════════════════════
  // Render
  // ═══════════════════════════════════════════════════════════════

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <ClipboardList size={26} className="text-primary-700" />
            جرد المخازن
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            جلسات جرد كاملة أو جزئية — تُنشئ مستندات ضبط تلقائياً
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link to="/inventory/stock-adjustments">
            <Button variant="outline" icon={FileText}>مستندات الضبط</Button>
          </Link>
          {(isAdmin || isStorekeeper) && (
            <Button variant="primary" icon={Plus} onClick={openCreateModal}>
              جلسة جرد جديدة
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card noPadding>
        <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث برقم الجلسة..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm"
          >
            <option value="">كل الحالات</option>
            <option value="draft">مسودة</option>
            <option value="in_progress">جارٍ</option>
            <option value="completed">مكتمل</option>
            <option value="cancelled">ملغى</option>
          </select>
          <select
            value={warehouseFilter}
            onChange={(e) => { setWarehouseFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm"
          >
            <option value="">كل المخازن</option>
            {warehouses.map((w) => <option key={w.id || w._id} value={w.id || w._id}>{w.name}</option>)}
          </select>
        </div>
      </Card>

      {/* Error */}
      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded p-4">
          <p className="text-sm text-danger-800">{error}</p>
        </div>
      )}

      {/* Table */}
      <Table
        columns={columns}
        data={stocktakes}
        loading={loading && stocktakes.length === 0}
        emptyMessage="لا توجد جلسات جرد"
        rowKey="id"
      />

      {pagination.total > 0 && (
        <Pagination
          page={page}
          limit={limit}
          total={pagination.total}
          onPageChange={setPage}
          onLimitChange={(l) => { setLimit(l); setPage(1); }}
        />
      )}

      {/* Create Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="جلسة جرد جديدة"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateModalOpen(false)} disabled={creating}>إلغاء</Button>
            <Button variant="primary" onClick={handleCreate} loading={creating}>بدء الجلسة</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block mb-1 text-sm font-medium">المخزن *</label>
            <select
              value={createWarehouse}
              onChange={(e) => setCreateWarehouse(e.target.value)}
              className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
            >
              <option value="">— اختر —</option>
              {warehouses.map((w) => <option key={w.id || w._id} value={w.id || w._id}>{w.name}</option>)}
            </select>
          </div>

          <div>
            <label className="block mb-1 text-sm font-medium">النطاق *</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreateScope('full')}
                className={`flex-1 py-2 rounded border ${createScope === 'full' ? 'bg-primary-800 text-white' : 'bg-white border-neutral-300'}`}
              >
                كامل (كل الأصناف)
              </button>
              <button
                type="button"
                onClick={() => setCreateScope('partial')}
                className={`flex-1 py-2 rounded border ${createScope === 'partial' ? 'bg-primary-800 text-white' : 'bg-white border-neutral-300'}`}
              >
                جزئي (تصنيف/أصناف)
              </button>
            </div>
          </div>

          {createScope === 'partial' && (
            <>
              <div>
                <label className="block mb-1 text-sm font-medium">تصنيف (اختياري)</label>
                <select
                  value={createCategory}
                  onChange={(e) => { setCreateCategory(e.target.value); setCreateItemIds([]); setSelectedItemsMap({}); setItemSearch(''); setItemSearchResults([]); }}
                  className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
                >
                  <option value="">— كل التصنيفات —</option>
                  {categories.map((c) => <option key={c.id || c._id} value={c.name || c.id}>{c.label || c.name}</option>)}
                </select>
              </div>

              {!createCategory && (
                <div>
                  <label className="block mb-1 text-sm font-medium">ابحث عن أصناف (اختياري)</label>
                  <input
                    type="text"
                    placeholder="اكتب اسم الصنف..."
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
                  />

                  {/* نتائج البحث */}
                  {itemSearchLoading && <p className="text-xs text-neutral-500 mt-1">جاري البحث...</p>}

                  {itemSearchResults.length > 0 && (
                    <div className="border border-neutral-300 rounded p-2 max-h-40 overflow-y-auto mt-1">
                      {itemSearchResults.map((item) => (
                        <label key={item.id} className="flex items-center gap-2 text-sm py-1 hover:bg-neutral-50 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={createItemIds.includes(item.id)}
                            onChange={(e) => toggleItemSelection(item, e.target.checked)}
                          />
                          <span>
                            {item.tradeName}
                            {item.scientificName && <span className="text-xs text-neutral-500"> ({item.scientificName})</span>}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}

                  {itemSearch.trim() && !itemSearchLoading && itemSearchResults.length === 0 && (
                    <p className="text-xs text-neutral-500 mt-1">لا توجد نتائج.</p>
                  )}

                  {/* الأصناف المختارة */}
                  {createItemIds.length > 0 && (
                    <div className="mt-2">
                      <p className="text-xs font-medium text-neutral-700">المختارة ({createItemIds.length}):</p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {createItemIds.map((id) => {
                          const item = selectedItemsMap[id];
                          return (
                            <span key={id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-100 text-primary-800 text-xs">
                              {item?.tradeName || id}
                              <button
                                type="button"
                                onClick={() => toggleItemSelection({ id }, false)}
                                className="text-primary-600 hover:text-primary-800"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={createFreeze}
              onChange={(e) => setCreateFreeze(e.target.checked)}
            />
            <span className="text-sm">تجميد المخزن أثناء الجرد (منع الصرف/الاستلام)</span>
          </label>

          <div>
            <label className="block mb-1 text-sm font-medium">ملاحظات (اختياري)</label>
            <textarea
              value={createNotes}
              onChange={(e) => setCreateNotes(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
              maxLength={1000}
            />
          </div>
        </div>
      </Modal>

      {/* Detail Modal */}
      {detailStocktake && (
        <Modal
          isOpen={Boolean(detailStocktake)}
          onClose={() => { setDetailStocktake(null); setItemCounts({}); setCancelReason(''); }}
          title={`جلسة ${detailStocktake.stocktakeNumber}`}
          size="xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => { setDetailStocktake(null); setItemCounts({}); setCancelReason(''); }} disabled={completing || cancelling}>
                إغلاق
              </Button>
              {detailStocktake.status === 'draft' && (
                <Button variant="primary" icon={Play} onClick={() => handleStart(detailStocktake.id)}>
                  بدء العدّ
                </Button>
              )}
              {detailStocktake.status === 'in_progress' && (
                <Button
                  variant="success"
                  icon={CheckCircle2}
                  onClick={handleComplete}
                  loading={completing}
                  disabled={detailStocktake.stats.countedItems < detailStocktake.stats.totalItems}
                >
                  إكمال وإنشاء مستند ضبط
                </Button>
              )}
            </>
          }
        >
          <div className="space-y-4">
            {/* Info */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              <div className="bg-neutral-50 rounded p-2">
                <p className="text-neutral-500">المخزن</p>
                <p className="font-bold">{detailStocktake.warehouse?.name}</p>
              </div>
              <div className="bg-neutral-50 rounded p-2">
                <p className="text-neutral-500">النطاق</p>
                <p className="font-bold">{detailStocktake.scope === 'full' ? 'كامل' : 'جزئي'}</p>
              </div>
              <div className="bg-info-50 rounded p-2">
                <p className="text-info-700">مُعدّ</p>
                <p className="font-bold text-info-800">{detailStocktake.stats.countedItems} / {detailStocktake.stats.totalItems}</p>
              </div>
              <div className="bg-warning-50 rounded p-2">
                <p className="text-warning-700">فروقات</p>
                <p className="font-bold text-warning-800">{detailStocktake.stats.itemsWithDifference}</p>
              </div>
            </div>

            {/* Items table */}
            <div className="overflow-x-auto border rounded max-h-[60vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-neutral-50 sticky top-0 z-10">
                  <tr>
                    <th className="px-2 py-2 text-center text-xs font-bold w-10">#</th>
                    <th className="px-2 py-2 text-right text-xs font-bold">الصنف</th>
                    <th className="px-2 py-2 text-center text-xs font-bold">الدفعة</th>
                    <th className="px-2 py-2 text-center text-xs font-bold">نظام</th>
                    <th className="px-2 py-2 text-center text-xs font-bold">فعلي</th>
                    <th className="px-2 py-2 text-center text-xs font-bold">الفرق</th>
                    <th className="px-2 py-2 text-center text-xs font-bold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {(detailStocktake.items || []).map((it, idx) => {
                    const counted = itemCounts[idx] !== '' && itemCounts[idx] !== undefined;
                    const diff = counted ? Number(itemCounts[idx]) - (it.systemQuantity || 0) : null;
                    const isDiff = diff !== null && Math.abs(diff) > 0.0001;
                    const canEdit = detailStocktake.status === 'in_progress';
                    return (
                      <tr key={idx} className={isDiff ? 'bg-warning-50' : ''}>
                        <td className="px-2 py-1.5 text-center text-xs">{idx + 1}</td>
                        <td className="px-2 py-1.5 text-xs">
                          <p className="font-medium">{it.item?.tradeName || '—'}</p>
                          <p className="text-[10px] text-neutral-500">{it.item?.scientificName || ''}</p>
                        </td>
                        <td className="px-2 py-1.5 text-center text-xs font-mono">{it.batch}</td>
                        <td className="px-2 py-1.5 text-center text-xs numeric">{formatNumber(it.systemQuantity)}</td>
                        <td className="px-2 py-1.5 text-center">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={itemCounts[idx] ?? ''}
                            onChange={(e) => setItemCounts((prev) => ({ ...prev, [idx]: e.target.value }))}
                            onBlur={(e) => {
                              const v = e.target.value;
                              if (v !== (it.countedQuantity !== null && it.countedQuantity !== undefined ? String(it.countedQuantity) : '')) {
                                handleCountUpdate(idx, v);
                              }
                            }}
                            disabled={!canEdit}
                            className="w-20 px-2 py-1 text-center rounded border border-neutral-300 text-xs numeric disabled:bg-neutral-100"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-center text-xs numeric">
                          {diff !== null ? (
                            <span className={`font-bold ${diff > 0 ? 'text-success-700' : diff < 0 ? 'text-danger-700' : 'text-neutral-500'}`}>
                              {diff > 0 ? '+' : ''}{formatNumber(diff)}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          {counted ? (
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${isDiff ? 'bg-warning-100 text-warning-800' : 'bg-success-100 text-success-800'}`}>
                              {isDiff ? 'فرق' : 'مطابق'}
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 text-neutral-700">
                              معلق
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cancel section */}
            {detailStocktake.status !== 'completed' && detailStocktake.status !== 'cancelled' && (isAdmin || isStorekeeper) && (
              <div className="bg-danger-50 border border-danger-200 rounded p-3 space-y-2">
                <p className="text-xs text-danger-800 font-bold">إلغاء الجلسة</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="سبب الإلغاء..."
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="flex-1 px-2 py-1 rounded border border-danger-300 text-xs"
                  />
                  <Button
                    variant="danger"
                    size="sm"
                    icon={X}
                    onClick={handleCancel}
                    loading={cancelling}
                    disabled={!cancelReason.trim()}
                  >
                    إلغاء الجلسة
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}