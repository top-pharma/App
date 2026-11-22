/**
 * @file SalesRepsPage.jsx
 * @description
 * قائمة المناديب — v11.0 (2026-11-21).
 *
 * ✅ مبسّطة: 4 أعمدة + بحث + فلتر فترة. النقر على صف → /sales-reps/:id
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Search, RefreshCw, AlertCircle, ChevronLeft } from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as salesRepsAPI from '../api/salesRepsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Loading from '../components/UI/Loading.jsx';
import { formatCurrency, formatNumber } from '../utils/formatters.js';

const PERIOD_OPTIONS = [
  { value: 'month', label: 'هذا الشهر' },
  { value: 'lastMonth', label: 'الشهر الماضي' },
  { value: 'quarter', label: 'هذا الربع' },
  { value: 'year', label: 'هذه السنة' },
];

export default function SalesRepsPage() {
  const { user, isSalesRep } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [reps, setReps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('month');

  // sales_rep → صفحته الشخصية
  useEffect(() => {
    if (isSalesRep) {
      const id = user?.id || user?._id;
      if (id) navigate(`/sales-reps/${id}`, { replace: true });
    }
  }, [isSalesRep, user, navigate]);

  const load = useCallback(async () => {
    if (isSalesRep) return;
    setLoading(true);
    setError(null);
    try {
      const data = await salesRepsAPI.listReps({ period });
      setReps(Array.isArray(data) ? data : []);
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل المناديب.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [period, isSalesRep, toast]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    if (!search.trim()) return reps;
    const q = search.trim().toLowerCase();
    return reps.filter((r) =>
      (r.salesRep.name || '').toLowerCase().includes(q) ||
      (r.salesRep.email || '').toLowerCase().includes(q) ||
      (r.salesRep.phone || '').includes(q)
    );
  }, [reps, search]);

  const totals = useMemo(
    () => reps.reduce(
      (acc, r) => ({
        sales: acc.sales + (r.totalSales || 0),
        pharmacies: acc.pharmacies + (r.pharmaciesCount || 0),
      }),
      { sales: 0, pharmacies: 0 }
    ),
    [reps]
  );

  if (loading && reps.length === 0) return <Loading text="جاري تحميل المناديب..." />;

  if (error) {
    return (
      <div className="bg-danger-50 border border-danger-200 rounded-lg p-6 text-center">
        <AlertCircle size={48} className="text-danger-600 mx-auto mb-3" />
        <p className="text-lg font-bold text-danger-900 mb-2">تعذّر تحميل المناديب</p>
        <p className="text-sm text-danger-700 mb-4">{error}</p>
        <Button variant="primary" onClick={load} icon={RefreshCw}>إعادة المحاولة</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* الترويسة */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <Users size={26} className="text-primary-700" />
            المناديب
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            {reps.length} مندوب · {formatNumber(totals.pharmacies)} صيدلية · إجمالي: {formatCurrency(totals.sales, false)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <Button variant="outline" icon={RefreshCw} onClick={load} loading={loading}>تحديث</Button>
        </div>
      </div>

      {/* بحث */}
      <div className="relative">
        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
          <Search size={18} />
        </div>
        <input
          type="text"
          placeholder="ابحث بالاسم أو البريد أو الهاتف..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
        />
      </div>

      {/* الجدول */}
      <Card noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-4 py-3 text-right font-bold text-xs">المندوب</th>
                <th className="px-4 py-3 text-right font-bold text-xs">الهاتف</th>
                <th className="px-4 py-3 text-center font-bold text-xs">الصيدليات</th>
                <th className="px-4 py-3 text-left font-bold text-xs">مبيعات الفترة</th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-neutral-500">
                    لا يوجد مناديب مطابقون
                  </td>
                </tr>
              )}
              {filtered.map((row) => (
                <tr
                  key={row.salesRep._id}
                  onClick={() => navigate(`/sales-reps/${row.salesRep._id}`)}
                  className="hover:bg-primary-50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-neutral-900">{row.salesRep.name}</p>
                    <p className="text-xs text-neutral-500">{row.salesRep.email || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-neutral-700 numeric text-sm">
                    {row.salesRep.phone || '—'}
                  </td>
                  <td className="px-4 py-3 text-center numeric">
                    {row.pharmaciesCount || 0}
                  </td>
                  <td className="px-4 py-3 text-left numeric font-bold text-primary-800">
                    {formatCurrency(row.totalSales || 0, false)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <ChevronLeft size={16} className="text-neutral-400 inline" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}