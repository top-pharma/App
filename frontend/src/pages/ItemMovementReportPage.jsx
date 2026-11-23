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
      // ✅ result = { success, data: { item, movements, totals, byBatch, batchPharmacies } }
      setData(result?.data || result);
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
      {data && data.totals && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card>
            <p className="text-xs text-neutral-500">إجمالي الحركات</p>
            <p className="text-xl font-bold numeric">{formatNumber(data.totals.movementsCount || 0)}</p>
          </Card>
          <Card>
            <p className="text-xs text-neutral-500">إجمالي الدخول</p>
            <p className="text-xl font-bold numeric text-success-700">{formatNumber(data.totals.totalIn || 0)}</p>
          </Card>
          <Card>
            <p className="text-xs text-neutral-500">إجمالي الخروج</p>
            <p className="text-xl font-bold numeric text-danger-700">{formatNumber(data.totals.totalOut || 0)}</p>
          </Card>
          <Card>
            <p className="text-xs text-neutral-500">عدد الدفعات</p>
            <p className="text-xl font-bold numeric">{formatNumber(data.totals.batchesCount || 0)}</p>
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
                {(data.movements || []).map((m, idx) => (
                  <tr key={idx} className="hover:bg-neutral-50">
                    <td className="px-3 py-2 text-center text-xs">{m.dateLabel}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${m.type === 'in' ? 'bg-success-100 text-success-800' :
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
      {/* By Batch Summary — ✅ v18.14: UI محسّن (بطاقات + جدول مرتب) */}
      {data?.byBatch?.length > 0 && (
        <Card title="ملخص حسب الدفعة" icon={Package} subtitle={`${data.byBatch.length} دفعة`}>
          {/* بطاقات سريعة */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <div className="bg-success-50 border border-success-200 rounded-lg p-3">
              <p className="text-xs text-success-700 font-medium mb-1">إجمالي الدخول</p>
              <p className="text-2xl font-bold numeric text-success-800">
                {formatNumber(data.byBatch.reduce((s, b) => s + (b.totalIn || 0), 0))}
              </p>
            </div>
            <div className="bg-danger-50 border border-danger-200 rounded-lg p-3">
              <p className="text-xs text-danger-700 font-medium mb-1">إجمالي الخروج</p>
              <p className="text-2xl font-bold numeric text-danger-800">
                {formatNumber(data.byBatch.reduce((s, b) => s + (b.totalOut || 0), 0))}
              </p>
            </div>
            <div className="bg-primary-50 border border-primary-200 rounded-lg p-3">
              <p className="text-xs text-primary-700 font-medium mb-1">الصافي</p>
              <p className="text-2xl font-bold numeric text-primary-800">
                {formatNumber(data.byBatch.reduce((s, b) => s + (b.net || 0), 0))}
              </p>
            </div>
          </div>

          {/* جدول بتصميم محسّن */}
          <div className="overflow-x-auto rounded-lg border border-neutral-200">
            <table className="w-full text-sm">
              <thead className="bg-gradient-to-l from-neutral-100 to-neutral-50 border-b-2 border-neutral-300">
                <tr>
                  <th className="px-4 py-3 text-right text-xs font-bold text-neutral-700">الدفعة</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-neutral-700">عدد الحركات</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-success-700">إجمالي الدخول</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-danger-700">إجمالي الخروج</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-primary-700">الصافي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 bg-white">
                {data.byBatch.map((b) => (
                  <tr key={b.batch} className="hover:bg-primary-50/30 transition-colors">
                    <td className="px-4 py-3">
                      <span className="inline-block font-mono text-xs font-bold bg-neutral-100 text-neutral-800 px-2 py-1 rounded border border-neutral-200">
                        {b.batch}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center justify-center min-w-[32px] h-7 rounded-full bg-info-100 text-info-800 font-bold text-xs">
                        {formatNumber(b.movementsCount)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-left">
                      <span className="numeric font-bold text-success-700">
                        +{formatNumber(b.totalIn || 0)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-left">
                      <span className="numeric font-bold text-danger-700">
                        −{formatNumber(b.totalOut || 0)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-left">
                      <span className={`inline-block px-3 py-1 rounded-md font-bold numeric text-sm ${b.net > 0
                          ? 'bg-success-100 text-success-800'
                          : b.net < 0
                            ? 'bg-danger-100 text-danger-800'
                            : 'bg-neutral-100 text-neutral-600'
                        }`}>
                        {b.net > 0 ? '+' : ''}{formatNumber(b.net || 0)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              {/* Footer — إجمالي */}
              <tfoot className="bg-neutral-50 border-t-2 border-neutral-300">
                <tr>
                  <td className="px-4 py-3 text-right font-bold text-neutral-800 text-xs">الإجمالي</td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-bold numeric text-neutral-800">
                      {formatNumber(data.byBatch.reduce((s, b) => s + (b.movementsCount || 0), 0))}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-left">
                    <span className="font-bold numeric text-success-700">
                      +{formatNumber(data.byBatch.reduce((s, b) => s + (b.totalIn || 0), 0))}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-left">
                    <span className="font-bold numeric text-danger-700">
                      −{formatNumber(data.byBatch.reduce((s, b) => s + (b.totalOut || 0), 0))}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-left">
                    <span className={`font-bold numeric text-sm ${data.byBatch.reduce((s, b) => s + (b.net || 0), 0) >= 0
                        ? 'text-success-700'
                        : 'text-danger-700'
                      }`}>
                      {formatNumber(data.byBatch.reduce((s, b) => s + (b.net || 0), 0))}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}