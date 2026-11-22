/**
 * @file ItemMovementReportPage.jsx
 * @description
 * صفحة تقرير حركة صنف (batch-level traceability) — #5.
 *
 * ✅ جديد (2026-11-18).
 *
 * المسار: /reports/item-movement/:itemId
 * الميزات:
 * - فلتر: تاريخ من/إلى، batch، نوع الحركة
 * - جدول: التاريخ، النوع، المرجع، الدفعة، الكمية، التكلفة، الطرف الآخر
 * - تجميع حسب batch
 * - ⚠️ #5: "من استلم batch X" — قائمة الصيدليات (للاستعادة)
 * - زر تصدير Excel + PDF
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight, Search, RefreshCw, Download, Printer, Package,
  TrendingUp, TrendingDown, AlertCircle, Building2, Users, Calendar,
} from 'lucide-react';

import { useToast } from '../hooks/useToast.js';
import * as reportsAPI from '../api/reportsAPI.js';
import * as itemsAPI from '../api/itemsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Loading from '../components/UI/Loading.jsx';
import downloadBlob from '../utils/downloadBlob.js';

import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';

export default function ItemMovementReportPage() {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState({ pdf: false, xlsx: false });

  // Filters
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [batch, setBatch] = useState('');
  const [type, setType] = useState('');

  const loadItem = useCallback(async () => {
    try {
      const it = await itemsAPI.getItem(itemId);
      setItem(it);
    } catch {
      toast.error('الصنف غير موجود.');
      navigate('/inventory/items');
    }
  }, [itemId, navigate, toast]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await reportsAPI.getItemMovementReport(itemId, {
        from: from || undefined,
        to: to || undefined,
        batch: batch || undefined,
        type: type || undefined,
      });
      setData(result);
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل التقرير.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [itemId, from, to, batch, type, toast]);

  useEffect(() => { loadItem(); }, [loadItem]);
  useEffect(() => { load(); }, [load]);

  const handleExport = async (format) => {
    setExporting((prev) => ({ ...prev, [format]: true }));
    try {
      const { blob, filename } = await reportsAPI.exportItemMovementReport(itemId, format, {
        from: from || undefined,
        to: to || undefined,
        batch: batch || undefined,
        type: type || undefined,
      });
      downloadBlob(blob, filename);
      toast.success(`تم تصدير ${format === 'pdf' ? 'PDF' : 'Excel'}.`);
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل التصدير.');
    } finally {
      setExporting((prev) => ({ ...prev, [format]: false }));
    }
  };

  const clearFilters = () => {
    setFrom('');
    setTo('');
    setBatch('');
    setType('');
  };

  const hasActiveFilters = Boolean(from || to || batch || type);

  if (loading && !data) return <Loading text="جاري تحميل التقرير..." />;

  if (error && !data) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" icon={ArrowRight} onClick={() => navigate(-1)}>عودة</Button>
        <Card>
          <div className="text-center py-8">
            <AlertCircle size={48} className="text-danger-500 mx-auto mb-3" />
            <p className="text-danger-700 mb-3">{error}</p>
            <Button variant="primary" icon={RefreshCw} onClick={load}>إعادة المحاولة</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-md text-neutral-500 hover:bg-neutral-100"
            title="رجوع"
          >
            <ArrowRight size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
              <Package size={26} className="text-primary-700" />
              حركة صنف: {item?.tradeName || data?.item?.tradeName || '—'}
            </h1>
            <p className="text-sm text-neutral-600 mt-1">
              {item?.scientificName || ''} {item?.barcode ? `· ${item.barcode}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" icon={Download} onClick={() => handleExport('xlsx')} loading={exporting.xlsx}>
            Excel
          </Button>
          <Button variant="primary" icon={Printer} onClick={() => handleExport('pdf')} loading={exporting.pdf}>
            PDF / طباعة
          </Button>
        </div>
      </div>

      {/* Stats */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary-50 text-primary-700 flex items-center justify-center">
                <Package size={20} />
              </div>
              <div>
                <p className="text-xs text-neutral-500">إجمالي الحركات</p>
                <p className="text-xl font-bold numeric">{formatNumber(data.totals.movementsCount)}</p>
              </div>
            </div>
          </Card>
          <Card>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-success-50 text-success-700 flex items-center justify-center">
                <TrendingUp size={20} />
              </div>
              <div>
                <p className="text-xs text-neutral-500">إجمالي الدخول</p>
                <p className="text-xl font-bold numeric text-success-700">{formatNumber(data.totals.totalIn)}</p>
              </div>
            </div>
          </Card>
          <Card>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-danger-50 text-danger-700 flex items-center justify-center">
                <TrendingDown size={20} />
              </div>
              <div>
                <p className="text-xs text-neutral-500">إجمالي الخروج</p>
                <p className="text-xl font-bold numeric text-danger-700">{formatNumber(data.totals.totalOut)}</p>
              </div>
            </div>
          </Card>
          <Card>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-info-50 text-info-700 flex items-center justify-center">
                <Building2 size={20} />
              </div>
              <div>
                <p className="text-xs text-neutral-500">عدد الدفعات</p>
                <p className="text-xl font-bold numeric">{formatNumber(data.totals.batchesCount)}</p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card noPadding>
        <div className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">من تاريخ</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">إلى تاريخ</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">الدفعة</label>
              <input
                type="text"
                placeholder="مثال: BATCH-001"
                value={batch}
                onChange={(e) => setBatch(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">نوع الحركة</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm"
              >
                <option value="">الكل</option>
                <option value="in">دخول</option>
                <option value="out">خروج</option>
              </select>
            </div>
          </div>
          {hasActiveFilters && (
            <div className="mt-3 text-right">
              <button
                type="button"
                onClick={clearFilters}
                className="text-sm text-primary-700 hover:text-primary-900 font-medium"
              >
                مسح الفلاتر
              </button>
            </div>
          )}
        </div>
      </Card>

      {/* Batch Pharmacies (للاستعادة) */}
      {data?.batchPharmacies?.length > 0 && (
        <Card title="من استلم كل دفعة؟" icon={Users} subtitle="مفيد للاستعادة عند اكتشاف مشكلة في دفعة">
          <div className="space-y-2">
            {data.batchPharmacies.map((b) => (
              <div key={b.batch} className="flex items-start gap-3 p-2 bg-neutral-50 rounded">
                <span className="font-mono text-xs bg-neutral-200 px-2 py-1 rounded font-bold flex-shrink-0">
                  {b.batch}
                </span>
                <div className="flex flex-wrap gap-1">
                  {b.pharmacies.map((p) => (
                    <span key={p} className="text-xs bg-primary-50 text-primary-800 px-2 py-0.5 rounded-full">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Movements Table */}
      {data && (
        <Card noPadding title="الحركات" icon={Calendar}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200">
                <tr>
                  <th className="px-3 py-3 text-center text-xs font-bold">التاريخ</th>
                  <th className="px-3 py-3 text-center text-xs font-bold">النوع</th>
                  <th className="px-3 py-3 text-right text-xs font-bold">المرجع</th>
                  <th className="px-3 py-3 text-center text-xs font-bold">الدفعة</th>
                  <th className="px-3 py-3 text-center text-xs font-bold">الكمية</th>
                  <th className="px-3 py-3 text-right text-xs font-bold">الطرف الآخر</th>
                  <th className="px-3 py-3 text-right text-xs font-bold">المستخدم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {data.movements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-12 text-center text-neutral-500">
                      لا توجد حركات في هذه الفترة
                    </td>
                  </tr>
                )}
                {data.movements.map((m, idx) => (
                  <tr key={idx} className="hover:bg-neutral-50">
                    <td className="px-3 py-2 text-center text-xs">{m.dateLabel}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${
                        m.type === 'in' ? 'bg-success-100 text-success-800' :
                        m.type === 'out' ? 'bg-danger-100 text-danger-800' :
                        'bg-info-100 text-info-800'
                      }`}>
                        {m.typeLabel}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <p className="font-mono font-bold text-primary-800">{m.referenceNumber}</p>
                      <p className="text-[10px] text-neutral-500">{m.referenceType}</p>
                    </td>
                    <td className="px-3 py-2 text-center font-mono text-xs">{m.batch}</td>
                    <td className={`px-3 py-2 text-center numeric font-bold ${m.type === 'in' ? 'text-success-700' : 'text-danger-700'}`}>
                      {m.quantityLabel}
                    </td>
                    <td className="px-3 py-2 text-xs">{m.counterparty || '—'}</td>
                    <td className="px-3 py-2 text-xs text-neutral-600">{m.user || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* By Batch Summary */}
      {data?.byBatch?.length > 0 && (
        <Card title="ملخص حسب الدفعة" icon={Package}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200">
                <tr>
                  <th className="px-3 py-2 text-center text-xs font-bold">الدفعة</th>
                  <th className="px-3 py-2 text-center text-xs font-bold">عدد الحركات</th>
                  <th className="px-3 py-2 text-center text-xs font-bold">إجمالي الدخول</th>
                  <th className="px-3 py-2 text-center text-xs font-bold">إجمالي الخروج</th>
                  <th className="px-3 py-2 text-center text-xs font-bold">الصافي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {data.byBatch.map((b) => (
                  <tr key={b.batch} className="hover:bg-neutral-50">
                    <td className="px-3 py-2 text-center font-mono text-xs font-bold">{b.batch}</td>
                    <td className="px-3 py-2 text-center numeric">{formatNumber(b.movementsCount)}</td>
                    <td className="px-3 py-2 text-center numeric text-success-700">{formatNumber(b.totalIn)}</td>
                    <td className="px-3 py-2 text-center numeric text-danger-700">{formatNumber(b.totalOut)}</td>
                    <td className={`px-3 py-2 text-center numeric font-bold ${b.net >= 0 ? 'text-primary-800' : 'text-danger-700'}`}>
                      {formatNumber(b.net)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}