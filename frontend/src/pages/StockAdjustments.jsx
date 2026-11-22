/**
 * @file StockAdjustments.jsx
 * @description قائمة مستندات ضبط المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 */

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Search, Eye, RefreshCw, AlertCircle, Plus, ClipboardList } from 'lucide-react';

import { useToast } from '../hooks/useToast.js';
import * as stockAdjustmentsAPI from '../api/stockAdjustmentsAPI.js';
import * as warehousesAPI from '../api/warehousesAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Table from '../components/UI/Table.jsx';
import Pagination from '../components/UI/Pagination.jsx';

import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';

const STATUS_LABELS = {
  draft: { label: 'مسودة', class: 'bg-neutral-200 text-neutral-700' },
  pending_approval: { label: 'معلّق', class: 'bg-warning-100 text-warning-800' },
  approved: { label: 'معتمد', class: 'bg-success-100 text-success-800' },
  rejected: { label: 'مرفوض', class: 'bg-danger-100 text-danger-800' },
  cancelled: { label: 'ملغى', class: 'bg-neutral-200 text-neutral-700' },
};

export default function StockAdjustmentsPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [adjustments, setAdjustments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [warehouses, setWarehouses] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;
      if (warehouseFilter) params.warehouse = warehouseFilter;

      const result = await stockAdjustmentsAPI.listAdjustments(params);
      setAdjustments(result.items || []);
      setPagination(result.pagination || { page: 1, limit: 20, total: 0 });
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل التحميل.';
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

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const res = await warehousesAPI.listWarehouses({ limit: 100, isActive: true });
        setWarehouses(res.items || []);
      } catch { /* ignore */ }
    })();
  }, []);

  const columns = [
    {
      key: 'adjustmentNumber',
      label: 'رقم المستند',
      render: (row) => (
        <Link to={`/inventory/stock-adjustments/${row.id}`} className="font-mono text-sm text-primary-800 font-bold hover:underline">
          {row.adjustmentNumber}
        </Link>
      ),
    },
    {
      key: 'warehouse',
      label: 'المخزن',
      render: (row) => <span className="text-sm">{row.warehouse?.name || '—'}</span>,
    },
    {
      key: 'adjustmentType',
      label: 'النوع',
      align: 'center',
      render: (row) => {
        const labels = { stocktake: 'جرد', damage: 'تلف', theft: 'سرقة', expiry: 'انتهاء', data_entry_error: 'خطأ إدخال', other: 'أخرى' };
        return <span className="text-xs px-2 py-0.5 rounded bg-neutral-100">{labels[row.adjustmentType] || row.adjustmentType}</span>;
      },
    },
    {
      key: 'itemsCount',
      label: 'البنود',
      align: 'center',
      render: (row) => <span className="text-sm numeric">{formatNumber(row.itemsCount)}</span>,
    },
    {
      key: 'costImpact',
      label: 'الأثر المالي',
      align: 'end',
      render: (row) => (
        <span className={`text-sm numeric font-bold ${row.costImpact >= 0 ? 'text-success-700' : 'text-danger-700'}`}>
          {formatCurrency(row.costImpact, false)}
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
      render: (row) => {
        const s = STATUS_LABELS[row.status] || STATUS_LABELS.draft;
        return <span className={`inline-block px-2 py-1 rounded-full text-xs font-bold ${s.class}`}>{s.label}</span>;
      },
    },
    {
      key: 'actions',
      label: 'إجراءات',
      align: 'center',
      width: '80px',
      render: (row) => (
        <Button variant="ghost" size="sm" icon={Eye} onClick={() => navigate(`/inventory/stock-adjustments/${row.id}`)}>
          {''}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <FileText size={26} className="text-primary-700" />
            مستندات ضبط المخزون
          </h1>
          <p className="text-sm text-neutral-600 mt-1">كل عمليات الضبط (جرد، تلف، سرقة، إلخ)</p>
        </div>
        <div className="flex gap-2">
          <Link to="/inventory/stocktake">
            <Button variant="outline" icon={ClipboardList}>جلسات الجرد</Button>
          </Link>
          <Button variant="outline" icon={RefreshCw} onClick={load}>تحديث</Button>
        </div>
      </div>

      <Card noPadding>
        <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث برقم المستند أو السبب..."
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
            <option value="pending_approval">معلّق</option>
            <option value="approved">معتمد</option>
            <option value="rejected">مرفوض</option>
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

      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded p-3 text-sm text-danger-800">{error}</div>
      )}

      <Table columns={columns} data={adjustments} loading={loading && adjustments.length === 0} emptyMessage="لا توجد مستندات" rowKey="id" />

      {pagination.total > 0 && (
        <Pagination page={page} limit={limit} total={pagination.total} onPageChange={setPage} onLimitChange={(l) => { setLimit(l); setPage(1); }} />
      )}
    </div>
  );
}