/**
 * @file PriceListReportPage.jsx
 * @description تقرير قائمة أسعار الأصناف — v27.0 (2026-12-06)
 * - LTR + Compact + تجميع (عرض + طباعة).
 * - خط أكبر (10px)، عنوان أكبر (20px)، بيانات شركة Bold.
 * - فوتر محسّن (لا يُقتص).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search, X, RefreshCw, Printer, Filter, Tag, Building2, Package,
  TrendingUp, AlertTriangle, Eye, EyeOff, Layers, Gift,
} from 'lucide-react';

import * as reportsAPI from '../api/reportsAPI.js';
import * as itemsAPI from '../api/itemsAPI.js';

import Button from '../components/UI/Button.jsx';
import Input from '../components/UI/Input.jsx';
import Table from '../components/UI/Table.jsx';
import Pagination from '../components/UI/Pagination.jsx';
import Card from '../components/UI/Card.jsx';
import Loading from '../components/UI/Loading.jsx';
import { useToast } from '../hooks/useToast.js';
import { useSettings } from '../hooks/useSettings.js';

import { formatCurrency, formatNumber } from '../utils/formatters.js';
import { ITEM_CATEGORY_LABELS_AR } from '../utils/constants.js';

// ═══════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════
const LS_KEY = 'pharma.priceList.prefs.v1';
const DEFAULT_PREFS = {
  hideTest: false, hideZeroPrice: false, hideUnsold: false, hideNoStock: false,
  hideCost: true, showPackaging: false, showSmallest: false,
  groupByCategory: false,       // ✅ إلغاء التجميع حسب التصنيف افتراضياً
  groupByManufacturer: true,    // ✅ تفعيل التجميع حسب الشركة افتراضياً
  pageSize: 50,
};
function loadPrefs() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : { ...DEFAULT_PREFS };
  } catch { return { ...DEFAULT_PREFS }; }
}
function savePrefs(p) { try { localStorage.setItem(LS_KEY, JSON.stringify(p)); } catch { } }

function MiniStat({ label, value, sub, color = 'primary', icon: Icon }) {
  const colors = {
    primary: 'text-primary-700 bg-primary-50 border-primary-200',
    success: 'text-success-700 bg-success-50 border-success-200',
    warning: 'text-warning-700 bg-warning-50 border-warning-200',
    neutral: 'text-neutral-700 bg-neutral-50 border-neutral-200',
  };
  return (
    <div className={`rounded-lg border px-4 py-3 ${colors[color]}`}>
      <div className="flex items-center justify-between">
        <p className="text-xs opacity-80">{label}</p>
        {Icon && <Icon size={16} className="opacity-60" />}
      </div>
      <p className="text-xl font-bold numeric mt-1">{value}</p>
      {sub && <p className="text-xs opacity-70 mt-0.5">{sub}</p>}
    </div>
  );
}

function CheckboxField({ label, checked, onChange, icon: Icon, hint }) {
  return (
    <label className="flex items-start gap-2 cursor-pointer select-none py-1">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="mt-1 w-4 h-4 rounded border-neutral-300 text-primary-700 focus:ring-primary-500" />
      <span className="flex-1">
        <span className="flex items-center gap-1.5 text-sm text-neutral-800 font-medium">
          {Icon && <Icon size={14} className="text-neutral-500" />}{label}
        </span>
        {hint && <span className="block text-xs text-neutral-500 mt-0.5">{hint}</span>}
      </span>
    </label>
  );
}

// ═══════════════════════════════════════════════════════════
// Main
// ═══════════════════════════════════════════════════════════
function PriceListReportPage() {
  const toast = useToast();
  const { settings } = useSettings();
  const company = settings?.company || {};

  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [lines, setLines] = useState([]);
  const [totals, setTotals] = useState({ itemsCount: 0, categoriesCount: 0, manufacturersCount: 0, avgBasePrice: 0, itemsWithZeroPrice: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [manufacturerFilter, setManufacturerFilter] = useState('');
  const [isActiveFilter, setIsActiveFilter] = useState('true');
  const [page, setPage] = useState(1);
  const [manufacturers, setManufacturers] = useState([]);

  useEffect(() => { savePrefs(prefs); }, [prefs]);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    (async () => {
      try {
        const res = await itemsAPI.listItems({ limit: 500, isActive: true });
        const uniq = Array.from(new Set((res.items || []).map((i) => i.manufacturer).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ar'));
        setManufacturers(uniq);
      } catch { }
    })();
  }, []);

  const buildParams = useCallback((override = {}) => {
    const p = {
      isActive: isActiveFilter || undefined,
      hideTest: prefs.hideTest, hideZeroPrice: prefs.hideZeroPrice,
      hideUnsold: prefs.hideUnsold, hideNoStock: prefs.hideNoStock,
      includeCost: !prefs.hideCost,
      showPackaging: prefs.showPackaging, showSmallest: prefs.showSmallest,
      ...override,
    };
    if (debouncedSearch) p.search = debouncedSearch;
    if (categoryFilter) p.category = categoryFilter;
    if (manufacturerFilter) p.manufacturer = manufacturerFilter;
    return p;
  }, [isActiveFilter, prefs, debouncedSearch, categoryFilter, manufacturerFilter]);

  const loadData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await reportsAPI.getPriceListReport(buildParams());
      const data = res?.data ?? res;
      setLines(Array.isArray(data?.lines) ? data.lines : []);
      setTotals(data?.totals || {});
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل قائمة الأسعار.';
      setError(msg); toast.error(msg);
    } finally { setLoading(false); }
  }, [buildParams, toast]);

  useEffect(() => { loadData(); }, [loadData]);

  const updatePref = (k, v) => setPrefs((p) => ({ ...p, [k]: v }));
  const toggleGroupByCategory = (v) => setPrefs((p) => ({ ...p, groupByCategory: v, groupByManufacturer: v ? false : p.groupByManufacturer }));
  const toggleGroupByManufacturer = (v) => setPrefs((p) => ({ ...p, groupByManufacturer: v, groupByCategory: v ? false : p.groupByCategory }));

  const resetFilters = () => {
    setSearch(''); setCategoryFilter(''); setManufacturerFilter('');
    setIsActiveFilter('true'); setPage(1); setPrefs({ ...DEFAULT_PREFS });
  };

  const totalCount = lines.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / prefs.pageSize));
  const safePage = Math.min(page, totalPages);
  const pageLines = useMemo(() => {
    const start = (safePage - 1) * prefs.pageSize;
    return lines.slice(start, start + prefs.pageSize);
  }, [lines, safePage, prefs.pageSize]);

  const grouped = useMemo(() => {
    if (!prefs.groupByCategory && !prefs.groupByManufacturer) return null;
    const map = new Map();
    for (const line of pageLines) {
      const key = prefs.groupByManufacturer ? (line.manufacturer || 'بدون شركة') : (line.category || 'other');
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(line);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const la = prefs.groupByManufacturer ? a : (ITEM_CATEGORY_LABELS_AR?.[a] || a);
      const lb = prefs.groupByManufacturer ? b : (ITEM_CATEGORY_LABELS_AR?.[b] || b);
      return String(la).localeCompare(String(lb), 'ar');
    });
  }, [pageLines, prefs.groupByCategory, prefs.groupByManufacturer]);

  const dataWithIndex = useMemo(() => {
    return pageLines.map((row, idx) => ({
      ...row,
      _displayIndex: (safePage - 1) * prefs.pageSize + idx + 1,
    }));
  }, [pageLines, safePage, prefs.pageSize]);

  const columns = useMemo(() => {
    const cols = [
      {
        key: '_displayIndex',
        label: '#',
        align: 'center',
        width: '24px',
        render: (row) => <span className="numeric text-[11px] text-neutral-500">{row._displayIndex}</span>,
      },
      {
        key: 'tradeName',
        label: 'الصنف',
        render: (row) => <div className="font-bold text-neutral-900 whitespace-nowrap">{row.tradeName}</div>,
      },
      {
        key: 'scientificName',
        label: 'الاسم العلمي',
        render: (row) => <div className="text-sm text-neutral-700 whitespace-nowrap">{row.scientificName || '—'}</div>,
      },
      {
        key: 'unit',
        label: 'الوحدة',
        align: 'center',
        render: (row) => <span className="text-xs text-neutral-600 whitespace-nowrap">{row.units?.base?.name || '—'}</span>,
      },
      {
        key: 'basePrice',
        label: 'السعر',
        align: 'end',
        render: (row) => (
          <div className="whitespace-nowrap">
            <span className="font-bold numeric text-primary-800">{formatCurrency(row.basePrice, false)}</span>
            {(!row.basePrice || Number(row.basePrice) <= 0) && (
              <AlertTriangle size={12} className="inline ms-1 text-danger-600" />
            )}
          </div>
        ),
      },
    ];

    if (prefs.showPackaging) {
      cols.push({
        key: 'packagingPrice',
        label: 'سعر العلبة',
        align: 'end',
        render: (row) => <span className="numeric text-sm text-neutral-700 whitespace-nowrap">{row.packagingPrice != null ? formatCurrency(row.packagingPrice, false) : '—'}</span>,
      });
    }
    if (prefs.showSmallest) {
      cols.push({
        key: 'smallestPrice',
        label: 'أصغر وحدة',
        align: 'end',
        render: (row) => <span className="numeric text-sm text-neutral-700 whitespace-nowrap">{row.smallestPrice != null ? formatCurrency(row.smallestPrice, false) : '—'}</span>,
      });
    }
    if (!prefs.hideCost) {
      cols.push({
        key: 'baseCost',
        label: 'التكلفة',
        align: 'end',
        render: (row) => <span className="numeric text-sm text-danger-700 whitespace-nowrap">{row.baseCost != null ? formatCurrency(row.baseCost, false) : '—'}</span>,
      });
    }
    return cols;
  }, [prefs.showPackaging, prefs.showSmallest, prefs.hideCost]);

  // ═══════════════════════════════════════════════════════════
  // 🖨️ طباعة (LTR + Compact + تجميع + فوتر محسّن)
  // ═══════════════════════════════════════════════════════════
  const handlePrint = () => {
    if (lines.length === 0) return;

    const logoUrl = company.logoUrl || '/logo.png';
    const absLogo = logoUrl.startsWith('http') ? logoUrl : `${window.location.origin}${logoUrl}`;

    const buildRow = (l, index) => {
      const cells = [
        `<td class="c">${index}</td>`,
        `<td class="b">${l.tradeName || ''}</td>`,
        `<td>${l.scientificName || '—'}</td>`,
        `<td class="c">${l.units?.base?.name || '—'}</td>`,
        `<td class="c b">${formatCurrency(l.basePrice, false)}</td>`,
      ];
      if (prefs.showPackaging) cells.push(`<td class="c">${l.packagingPrice != null ? formatCurrency(l.packagingPrice, false) : '—'}</td>`);
      if (prefs.showSmallest) cells.push(`<td class="c">${l.smallestPrice != null ? formatCurrency(l.smallestPrice, false) : '—'}</td>`);
      if (!prefs.hideCost) cells.push(`<td class="c" style="color:#b91c1c;">${l.baseCost != null ? formatCurrency(l.baseCost, false) : '—'}</td>`);
      return `<tr>${cells.join('')}</tr>`;
    };

    const headerCells = [
      '<th style="width:24px;">#</th>',
      '<th>الصنف</th>',
      '<th>الاسم العلمي</th>',
      '<th style="width:55px;">الوحدة</th>',
      '<th style="width:80px;">السعر</th>',
    ];
    if (prefs.showPackaging) headerCells.push('<th style="width:80px;">سعر العلبة</th>');
    if (prefs.showSmallest) headerCells.push('<th style="width:80px;">أصغر وحدة</th>');
    if (!prefs.hideCost) headerCells.push('<th style="width:80px;">التكلفة</th>');

    const headerRow = `<tr>${headerCells.join('')}</tr>`;

    let tableHtml = '';
    if (prefs.groupByManufacturer || prefs.groupByCategory) {
      const map = new Map();
      for (const line of lines) {
        const key = prefs.groupByManufacturer ? (line.manufacturer || 'بدون شركة') : (line.category || 'other');
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(line);
      }
      const sorted = Array.from(map.entries()).sort(([a], [b]) => {
        const la = prefs.groupByManufacturer ? a : (ITEM_CATEGORY_LABELS_AR?.[a] || a);
        const lb = prefs.groupByManufacturer ? b : (ITEM_CATEGORY_LABELS_AR?.[b] || b);
        return String(la).localeCompare(String(lb), 'ar');
      });

      let globalIndex = 0;
      tableHtml = sorted.map(([key, items]) => {
        const label = prefs.groupByManufacturer ? key : (ITEM_CATEGORY_LABELS_AR?.[key] || key);
        const rowsHtml = items.map((l) => { globalIndex++; return buildRow(l, globalIndex); }).join('');
        return `
          <div class="group">
            <div class="group-header">${label} (${items.length})</div>
            <table>
              <thead>${headerRow}</thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `;
      }).join('');
    } else {
      const rowsHtml = lines.map((l, i) => buildRow(l, i + 1)).join('');
      tableHtml = `<table><thead>${headerRow}</thead><tbody>${rowsHtml}</tbody></table>`;
    }

    const html = `
      <!DOCTYPE html>
      <html dir="ltr" lang="ar">
      <head>
        <meta charset="UTF-8" />
        <title>قائمة الأسعار</title>
        <style>
  @page { size: A4 portrait; margin: 8mm 5mm 20mm 5mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Tajawal', Arial, sans-serif; font-size: 13px; color: #000; line-height: 1.2; direction: ltr; }

  /* 🏷️ الترويسة */
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #000; padding-bottom: 6px; margin-bottom: 8px; }
  .header-logo { width: 75px; height: 55px; display: flex; align-items: center; justify-content: center; }
  .header-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .header-center { text-align: center; flex: 1; }
  .header-center h1 { font-size: 24px; font-weight: 900; margin: 0; line-height: 1.2; letter-spacing: 0.5px; }
  .header-center p { font-size: 12px; font-weight: 700; color: #222; margin: 2px 0; line-height: 1.2; }
  .header-center .contact { font-size: 11px; font-weight: 700; color: #333; line-height: 1.3; margin-top: 2px; }

  /* 📋 الجدول (حدود واضحة) */
  table { width: 100%; border-collapse: collapse; table-layout: fixed; border: 1px solid #000; }
  th { background: #f3f4f6; padding: 3px 5px; font-size: 11px; font-weight: 800; text-align: center; border: 1px solid #000; line-height: 1.2; }
  td { border: 1px solid #000; padding: 2px 5px; font-size: 11px; text-align: left; vertical-align: middle; line-height: 1.2; }
  td.c { text-align: center; }
  td.b { font-weight: 700; }
  tbody tr:nth-child(even) { background: #fafafa; }
  tbody tr { page-break-inside: avoid; }

  /* 📑 مجموعات (لا تنقسم بين صفحتين) */
.group { 
  margin-bottom: 10px; 
  page-break-inside: auto;      /* ✅ السماح بتقسيم المجموعة */
  break-inside: auto;
}
  
  .group-header { 
    background: #dbeafe; 
    padding: 4px 8px; 
    font-weight: 800; 
    font-size: 13px; 
    border: 1px solid #000; 
    border-bottom: 2px solid #000;
    margin-bottom: 3px;
    page-break-after: avoid;
    break-after: avoid;
  }

  /* 📄 طباعة متعددة الصفحات (تكرار الترويسة/الفوتر) */
  thead { display: table-header-group; }
  tbody { display: table-row-group; }

  /* 🦶 الفوتر (ثابت في الأسفل، لا يُقتص) */
  .footer {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: 14mm;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    font-weight: 700;
    color: #333;
    padding: 4px 2mm 0 2mm;
    border-top: 2px solid #000;
    background: #fff;
    page-break-inside: avoid;
    z-index: 10;
  }
  .footer img { height: 30px; opacity: 0.85; }
  .footer .page-number { font-size: 12px; font-weight: 800; }
</style>
</head>
      <body>
        <div class="header">
          <div class="header-logo"><img src="${absLogo}" onerror="this.style.display='none'" /></div>
          <div class="header-center">
            <h1>${company.name || 'شركة توب فارما'}</h1>
            <p>${company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك'}</p>
            <div class="contact">
              هاتف: ${company.phone || '—'} | بريد: ${company.email || '—'}
              ${company.bankName ? ` | البنك: ${company.bankName} - ${company.bankAccountNumber || '—'}` : ''}
              ${company.address ? ` | ${company.address}` : ''}
            </div>
          </div>
          <div class="header-logo"><img src="${absLogo}" onerror="this.style.display='none'" /></div>
        </div>

        ${tableHtml}

        <div class="footer">
          <div><img src="${absLogo}" onerror="this.style.display='none'" /></div>
          <div>${company.name || ''}</div>
          <div class="page-number">صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></div>
        </div>
      </body>
      </html>
    `;

    const win = window.open('', '_blank');
    if (!win) { alert('يرجى السماح بالنوافذ المنبثقة.'); return; }
    win.document.write(html);
    win.document.close();
    win.onload = () => setTimeout(() => win.print(), 300);
  };

  const hasActiveFilters = Boolean(search || categoryFilter || manufacturerFilter || isActiveFilter !== 'true' || prefs.hideTest || prefs.hideZeroPrice || prefs.hideUnsold || prefs.hideNoStock);

  // ═══════════════════════════════════════════════════════════
  // Render
  // ═══════════════════════════════════════════════════════════
  return (
    <div className="space-y-6" dir="ltr">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <Tag size={24} className="text-primary-700" />قائمة أسعار الأصناف
          </h1>
          <p className="text-sm text-neutral-600 mt-1">تقرير أسعار البيع — التكلفة مخفية افتراضياً</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" icon={RefreshCw} onClick={loadData} disabled={loading}>تحديث</Button>
          <Button variant="outline" icon={Printer} onClick={handlePrint} disabled={loading || lines.length === 0}>طباعة</Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 print:hidden">
        <MiniStat label="عدد الأصناف" value={formatNumber(totals.itemsCount)} icon={Package} color="primary" />
        <MiniStat label="التصنيفات" value={formatNumber(totals.categoriesCount)} icon={Layers} color="success" />
        <MiniStat label="الشركات" value={formatNumber(totals.manufacturersCount)} icon={Building2} color="neutral" />
        <MiniStat label="متوسط السعر" value={formatCurrency(totals.avgBasePrice, false)} icon={TrendingUp} color={totals.itemsWithZeroPrice > 0 ? 'warning' : 'primary'} sub={totals.itemsWithZeroPrice > 0 ? `${totals.itemsWithZeroPrice} بسعر صفر` : undefined} />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg border border-neutral-200 p-4 print:hidden">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-neutral-800 flex items-center gap-2"><Filter size={16} className="text-primary-700" />الفلاتر</h3>
          {hasActiveFilters && <button type="button" onClick={resetFilters} className="flex items-center gap-1 text-sm text-primary-700 hover:text-primary-900 font-medium"><X size={14} /> مسح الكل</button>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
          <div className="md:col-span-2"><Input placeholder="بحث..." icon={Search} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white">
            <option value="">كل التصنيفات</option>
            {Object.entries(ITEM_CATEGORY_LABELS_AR || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={manufacturerFilter} onChange={(e) => { setManufacturerFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white">
            <option value="">كل الشركات</option>
            {manufacturers.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 pt-3 border-t border-neutral-200">
          <CheckboxField label="إخفاء التجريبية" checked={prefs.hideTest} onChange={(v) => updatePref('hideTest', v)} />
          <CheckboxField label="إخفاء بلا مخزون" checked={prefs.hideNoStock} onChange={(v) => updatePref('hideNoStock', v)} icon={Package} />
          <CheckboxField label="إخفاء السعر الصفري" checked={prefs.hideZeroPrice} onChange={(v) => updatePref('hideZeroPrice', v)} icon={AlertTriangle} />
          <CheckboxField label="إخفاء لم تُبع" checked={prefs.hideUnsold} onChange={(v) => updatePref('hideUnsold', v)} />
          <CheckboxField label="إخفاء التكلفة" checked={prefs.hideCost} onChange={(v) => updatePref('hideCost', v)} icon={prefs.hideCost ? EyeOff : Eye} />
          <CheckboxField label="إظهار سعر العلبة" checked={prefs.showPackaging} onChange={(v) => updatePref('showPackaging', v)} icon={Gift} />
          <CheckboxField label="إظهار سعر أصغر وحدة" checked={prefs.showSmallest} onChange={(v) => updatePref('showSmallest', v)} icon={Gift} />
          <CheckboxField label="تجميع حسب التصنيف" checked={prefs.groupByCategory} onChange={toggleGroupByCategory} icon={Layers} />
          <CheckboxField label="تجميع حسب الشركة" checked={prefs.groupByManufacturer} onChange={toggleGroupByManufacturer} icon={Building2} />
        </div>
      </div>

      {error && <div className="bg-danger-50 border border-danger-200 rounded-lg p-4 flex items-center justify-between print:hidden"><div className="flex items-center gap-2 text-danger-800"><AlertTriangle size={18} /><span className="text-sm">{error}</span></div><Button variant="ghost" size="sm" onClick={loadData}>إعادة المحاولة</Button></div>}
      {loading && lines.length === 0 && <Card><div className="p-12 text-center"><Loading text="جاري التحميل..." /></div></Card>}
      {!loading && lines.length === 0 && !error && <Card><div className="p-12 text-center"><Tag size={48} className="mx-auto text-neutral-300 mb-3" /><p className="text-neutral-700 font-bold">لا توجد أصناف مطابقة</p></div></Card>}

      {/* ✅ الجدول: compact */}
      {!loading && lines.length > 0 && (
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          {grouped ? (
            <div className="divide-y divide-neutral-200">
              {grouped.map(([groupKey, groupLines]) => {
                const label = prefs.groupByManufacturer ? groupKey : (ITEM_CATEGORY_LABELS_AR?.[groupKey] || groupKey);
                const GroupIcon = prefs.groupByManufacturer ? Building2 : Layers;
                const startIndex = (safePage - 1) * prefs.pageSize;
                const groupData = groupLines.map((row, i) => ({ ...row, _displayIndex: startIndex + i + 1 }));
                return (
                  <div key={groupKey} className="p-3">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-1.5">
                        <GroupIcon size={14} className="text-primary-700" />{label}
                        <span className="text-xs font-medium text-neutral-500">({formatNumber(groupLines.length)})</span>
                      </h3>
                      {!prefs.groupByManufacturer && (
                        <span className="text-[11px] text-neutral-600">متوسط السعر: {formatCurrency(groupLines.reduce((a, l) => a + (Number(l.basePrice) || 0), 0) / groupLines.length, false)}</span>
                      )}
                    </div>
                    <Table columns={columns} data={groupData} rowKey="id" loading={false} emptyMessage="لا توجد أصناف" compact />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-2">
              <Table columns={columns} data={dataWithIndex} rowKey="id" loading={false} emptyMessage="لا توجد أصناف" compact />
            </div>
          )}
        </div>
      )}

      {!loading && lines.length > 0 && (
        <div className="print:hidden">
          <Pagination page={safePage} limit={prefs.pageSize} total={totalCount} onPageChange={setPage} onLimitChange={(l) => { updatePref('pageSize', l); setPage(1); }} />
        </div>
      )}
    </div>
  );
}

export default PriceListReportPage;