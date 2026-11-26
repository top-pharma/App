/**
 * @file PriceListReportPage.jsx
 * @description
 * صفحة تقرير قائمة أسعار الأصناف — #1.
 *
 * ✅ v10.22 (2026-11-22) — إعادة كتابة كاملة:
 * - فلاتر: بحث / تصنيف / شركة / حالة
 * - Checkboxes: إخفاء التجريبية / بلا مخزون / سعر صفر / لم تُبع / التكلفة
 * - عرض أسعار العلبة + أصغر وحدة (اختياري)
 * - تجميع حسب التصنيف (sections + subtotal)
 * - تصدير PDF / Excel بنفس الفلاتر
 * - طباعة سريعة (window.print) مع CSS
 * - حفظ التفضيلات في localStorage
 * - Tooltip على السعر (packaging + smallest)
 * - شارات: غير نشط / سعر صفر
 *
 * ✅ v22.0 (2026-11-26):
 * - إضافة "تجميع حسب الشركة" (manufacturer) كبديل لـ "تجميع حسب التصنيف"
 * - mutual exclusion: تفعيل أحدهما يُلغي الآخر
 * - إخفاء عمود المحور النشط (لا داعي لتكراره داخل كل صف)
 * - title ديناميكي (icon + label) لكل مجموعة
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, X, RefreshCw, FileText, FileSpreadsheet, Printer,
  Filter, Tag, Building2, Package, TrendingUp, AlertTriangle,
  Eye, EyeOff, Layers, Gift, ChevronDown, ChevronLeft, DollarSign,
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

import { formatCurrency, formatNumber } from '../utils/formatters.js';
import { ITEM_CATEGORY_LABELS_AR } from '../utils/constants.js';

// ═══════════════════════════════════════════════════════════
// 1. Helpers
// ═══════════════════════════════════════════════════════════

const LS_KEY = 'pharma.priceList.prefs.v1';

const DEFAULT_PREFS = {
  hideTest: false,
  hideZeroPrice: false,
  hideUnsold: false,
  hideNoStock: false,
  hideCost: true,            // افتراضي: التكلفة مخفية
  showPackaging: false,
  showSmallest: false,
  groupByCategory: true,     // ✅ افتراضي: تجميع حسب التصنيف
  groupByManufacturer: false, // ✅ جديد: تجميع حسب الشركة (mutually exclusive مع groupByCategory)
  pageSize: 50,
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

function MiniStat({ label, value, sub, color = 'primary', icon: Icon }) {
  const colors = {
    primary: 'text-primary-700 bg-primary-50 border-primary-200',
    success: 'text-success-700 bg-success-50 border-success-200',
    warning: 'text-warning-700 bg-warning-50 border-warning-200',
    danger: 'text-danger-700 bg-danger-50 border-danger-200',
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
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 w-4 h-4 rounded border-neutral-300 text-primary-700 focus:ring-primary-500"
      />
      <span className="flex-1">
        <span className="flex items-center gap-1.5 text-sm text-neutral-800 font-medium">
          {Icon && <Icon size={14} className="text-neutral-500" />}
          {label}
        </span>
        {hint && <span className="block text-xs text-neutral-500 mt-0.5">{hint}</span>}
      </span>
    </label>
  );
}

function Badge({ variant = 'neutral', children }) {
  const map = {
    neutral: 'bg-neutral-100 text-neutral-700',
    warning: 'bg-warning-100 text-warning-800',
    danger: 'bg-danger-100 text-danger-800',
    success: 'bg-success-100 text-success-800',
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${map[variant]}`}>
      {children}
    </span>
  );
}

function PriceCell({ line, showPackaging, showSmallest }) {
  const hasExtra =
    (showPackaging && line.packagingPrice != null) ||
    (showSmallest && line.smallestPrice != null);

  const tooltip = hasExtra
    ? [
      showPackaging && line.packagingPrice != null
        ? `العلبة: ${formatCurrency(line.packagingPrice, false)}`
        : null,
      showSmallest && line.smallestPrice != null
        ? `أصغر وحدة: ${formatCurrency(line.smallestPrice, false)}`
        : null,
    ]
      .filter(Boolean)
      .join(' • ')
    : '';

  return (
    <span
      className="font-bold numeric text-primary-800"
      title={tooltip || undefined}
    >
      {formatCurrency(line.basePrice, false)}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════
// 2. Main Component
// ═══════════════════════════════════════════════════════════

function PriceListReportPage() {
  const toast = useToast();

  const [prefs, setPrefs] = useState(() => loadPrefs());

  // بيانات
  const [lines, setLines] = useState([]);
  const [totals, setTotals] = useState({
    itemsCount: 0,
    categoriesCount: 0,
    manufacturersCount: 0,
    avgBasePrice: 0,
    itemsWithZeroPrice: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);

  // فلاتر
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [manufacturerFilter, setManufacturerFilter] = useState('');
  const [isActiveFilter, setIsActiveFilter] = useState('true'); // 'true' | 'false' | ''
  const [page, setPage] = useState(1);

  // قوائم dropdown
  const [manufacturers, setManufacturers] = useState([]);

  // مرجع للطباعة
  const printRef = useRef(null);

  // حفظ التفضيلات عند تغييرها
  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);

  // Debounce للبحث
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // تحميل قائمة الشركات المصنعة (مرة واحدة)
  useEffect(() => {
    (async () => {
      try {
        const res = await itemsAPI.listItems({ limit: 500, isActive: true });
        const items = res.items || [];
        const uniq = Array.from(
          new Set(items.map((i) => i.manufacturer).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b, 'ar'));
        setManufacturers(uniq);
      } catch {
        /* ignore — dropdown سيبقى فارغاً */
      }
    })();
  }, []);

  // بناء params للـ API
  const buildParams = useCallback(
    (override = {}) => {
      const p = {
        isActive: isActiveFilter || undefined,
        hideTest: prefs.hideTest,
        hideZeroPrice: prefs.hideZeroPrice,
        hideUnsold: prefs.hideUnsold,
        hideNoStock: prefs.hideNoStock,
        includeCost: !prefs.hideCost,
        showPackaging: prefs.showPackaging,
        showSmallest: prefs.showSmallest,
        ...override,
      };
      if (debouncedSearch) p.search = debouncedSearch;
      if (categoryFilter) p.category = categoryFilter;
      if (manufacturerFilter) p.manufacturer = manufacturerFilter;
      return p;
    },
    [
      isActiveFilter,
      prefs.hideTest,
      prefs.hideZeroPrice,
      prefs.hideUnsold,
      prefs.hideNoStock,
      prefs.hideCost,
      prefs.showPackaging,
      prefs.showSmallest,
      debouncedSearch,
      categoryFilter,
      manufacturerFilter,
    ]
  );

  // جلب البيانات
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = buildParams();
      const res = await reportsAPI.getPriceListReport(params);
      // reportsAPI.getPriceListReport → { lines, totals, generatedAt }
      const data = res?.data ?? res;
      setLines(Array.isArray(data?.lines) ? data.lines : []);
      setTotals(
        data?.totals || {
          itemsCount: 0,
          categoriesCount: 0,
          manufacturersCount: 0,
          avgBasePrice: 0,
          itemsWithZeroPrice: 0,
        }
      );
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل قائمة الأسعار.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [buildParams, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // تصدير
  const handleExport = async (format) => {
    setExporting(true);
    try {
      const params = buildParams({
        format,
        sortBy: prefs.groupByManufacturer ? 'manufacturer'
          : prefs.groupByCategory ? 'category'
            : 'tradeName',
      }); const blob = await reportsAPI.exportPriceListReport(format, params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `price-list-${new Date().toISOString().slice(0, 10)}.${format === 'xlsx' ? 'xlsx' : 'pdf'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`تم تصدير ${format.toUpperCase()}.`);
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل التصدير.');
    } finally {
      setExporting(false);
    }
  };

  // طباعة سريعة
  const handlePrint = () => {
    window.print();
  };

  // إعادة تعيين
  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setManufacturerFilter('');
    setIsActiveFilter('true');
    setPage(1);
    setPrefs({ ...DEFAULT_PREFS });
  };

  const updatePref = (key, value) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
  };

  /**
   * ✅ v22.0: تفعيل "تجميع حسب الشركة" يُلغي "تجميع حسب التصنيف" والعكس
   * (mutual exclusion — قرار معماري B)
   */
  const toggleGroupByCategory = (value) => {
    setPrefs((prev) => ({
      ...prev,
      groupByCategory: value,
      groupByManufacturer: value ? false : prev.groupByManufacturer,
    }));
    setPage(1);
  };

  const toggleGroupByManufacturer = (value) => {
    setPrefs((prev) => ({
      ...prev,
      groupByManufacturer: value,
      groupByCategory: value ? false : prev.groupByCategory,
    }));
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    search ||
    categoryFilter ||
    manufacturerFilter ||
    isActiveFilter !== 'true' ||
    prefs.hideTest ||
    prefs.hideZeroPrice ||
    prefs.hideUnsold ||
    prefs.hideNoStock ||
    prefs.groupByManufacturer // ✅ جديد: يعتبر تغييراً عن الافتراضي
  );

  // ── Pagination (client-side — لأن backend يُرجع كل النتائج) ──
  const totalCount = lines.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / prefs.pageSize));
  const safePage = Math.min(page, totalPages);
  const pageLines = useMemo(() => {
    const start = (safePage - 1) * prefs.pageSize;
    return lines.slice(start, start + prefs.pageSize);
  }, [lines, safePage, prefs.pageSize]);

  // ── تجميع حسب التصنيف أو الشركة (mutually exclusive) ──
  const grouped = useMemo(() => {
    if (!prefs.groupByCategory && !prefs.groupByManufacturer) return null;

    const map = new Map();
    for (const line of pageLines) {
      const key = prefs.groupByManufacturer
        ? (line.manufacturer || 'بدون شركة')
        : (line.category || 'other');
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(line);
    }

    return Array.from(map.entries()).sort(([a], [b]) => {
      const labelA = prefs.groupByManufacturer
        ? a
        : (ITEM_CATEGORY_LABELS_AR?.[a] || a);
      const labelB = prefs.groupByManufacturer
        ? b
        : (ITEM_CATEGORY_LABELS_AR?.[b] || b);
      return String(labelA).localeCompare(String(labelB), 'ar');
    });
  }, [pageLines, prefs.groupByCategory, prefs.groupByManufacturer]);

  // ── الأعمدة الديناميكية ──
  const baseColumns = useMemo(() => {
    const cols = [
      {
        key: 'tradeName',
        label: 'الصنف',
        render: (row) => (
          <div>
            <p className="font-bold text-neutral-900">{row.tradeName}</p>
            {row.tradeNameEn && (
              <p className="text-xs text-neutral-500">{row.tradeNameEn}</p>
            )}
            {!row.isActive && (
              <Badge variant="warning">
                <AlertTriangle size={10} /> غير نشط
              </Badge>
            )}
          </div>
        ),
      },
      {
        key: 'scientificName',
        label: 'الاسم العلمي',
        render: (row) => (
          <span className="text-sm text-neutral-700">{row.scientificName || '—'}</span>
        ),
      },
    ];

    // عمود التصنيف: يظهر إلا عندما يكون التجميع حسب التصنيف (لأنه محور التجميع)
    if (!prefs.groupByCategory) {
      cols.push({
        key: 'categoryLabel',
        label: 'التصنيف',
        render: (row) => (
          <span className="text-sm text-neutral-700">{row.categoryLabel || '—'}</span>
        ),
      });
    }

    // عمود الشركة: يظهر إلا عندما يكون التجميع حسب الشركة (لأنها محور التجميع)
    if (!prefs.groupByManufacturer) {
      cols.push({
        key: 'manufacturer',
        label: 'الشركة',
        render: (row) => (
          <span className="text-sm text-neutral-700">{row.manufacturer || '—'}</span>
        ),
      });
    }

    cols.push(
      {
        key: 'strength',
        label: 'التركيز',
        render: (row) => (
          <span className="text-sm text-neutral-700">{row.strength || '—'}</span>
        ),
      },
      {
        key: 'unit',
        label: 'الوحدة',
        render: (row) => (
          <span className="text-sm text-neutral-700">{row.units?.base?.name || '—'}</span>
        ),
      },
      {
        key: 'basePrice',
        label: 'السعر',
        align: 'end',
        render: (row) => (
          <div>
            <PriceCell
              line={row}
              showPackaging={prefs.showPackaging}
              showSmallest={prefs.showSmallest}
            />
            {(!row.basePrice || Number(row.basePrice) <= 0) && (
              <div className="mt-0.5">
                <Badge variant="danger">
                  <AlertTriangle size={10} /> سعر صفر
                </Badge>
              </div>
            )}
          </div>
        ),
      }
    );

    if (prefs.showPackaging) {
      cols.push({
        key: 'packagingPrice',
        label: 'سعر العلبة',
        align: 'end',
        render: (row) => (
          <span className="numeric text-sm text-neutral-700">
            {row.packagingPrice != null ? formatCurrency(row.packagingPrice, false) : '—'}
          </span>
        ),
      });
    }

    if (prefs.showSmallest) {
      cols.push({
        key: 'smallestPrice',
        label: 'أصغر وحدة',
        align: 'end',
        render: (row) => (
          <span className="numeric text-sm text-neutral-700">
            {row.smallestPrice != null ? formatCurrency(row.smallestPrice, false) : '—'}
          </span>
        ),
      });
    }

    if (!prefs.hideCost) {
      cols.push({
        key: 'baseCost',
        label: 'التكلفة',
        align: 'end',
        render: (row) => (
          <span className="numeric text-sm text-danger-700">
            {row.baseCost != null ? formatCurrency(row.baseCost, false) : '—'}
          </span>
        ),
      });
    }

    return cols;
  }, [
    prefs.groupByCategory,
    prefs.groupByManufacturer, // ✅ جديد
    prefs.showPackaging,
    prefs.showSmallest,
    prefs.hideCost,
  ]);

  // ═══════════════════════════════════════════════════════════
  // 3. Render
  // ═══════════════════════════════════════════════════════════

  return (
    <div className="space-y-6" ref={printRef}>
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <Tag size={24} className="text-primary-700" />
            قائمة أسعار الأصناف
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            تقرير أسعار البيع — التكلفة مخفية افتراضياً
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            icon={RefreshCw}
            onClick={loadData}
            disabled={loading}
          >
            تحديث
          </Button>
          <Button
            variant="outline"
            icon={Printer}
            onClick={handlePrint}
            disabled={loading || lines.length === 0}
          >
            طباعة
          </Button>
          {/* <Button
            variant="outline"
            icon={FileText}
            onClick={() => handleExport('pdf')}
            loading={exporting}
            disabled={loading || lines.length === 0}
          >
            PDF
          </Button>
          <Button
            variant="primary"
            icon={FileSpreadsheet}
            onClick={() => handleExport('xlsx')}
            loading={exporting}
            disabled={loading || lines.length === 0}
          >
            Excel
          </Button> */}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 print:hidden">
        <MiniStat
          label="عدد الأصناف"
          value={formatNumber(totals.itemsCount)}
          icon={Package}
          color="primary"
        />
        <MiniStat
          label="التصنيفات"
          value={formatNumber(totals.categoriesCount)}
          icon={Layers}
          color="success"
        />
        <MiniStat
          label="الشركات"
          value={formatNumber(totals.manufacturersCount)}
          icon={Building2}
          color="neutral"
        />
        <MiniStat
          label="متوسط السعر"
          value={formatCurrency(totals.avgBasePrice, false)}
          sub={
            totals.itemsWithZeroPrice > 0
              ? `${totals.itemsWithZeroPrice} بسعر صفر`
              : undefined
          }
          icon={TrendingUp}
          color={totals.itemsWithZeroPrice > 0 ? 'warning' : 'primary'}
        />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg border border-neutral-200 p-4 print:hidden">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-neutral-800 flex items-center gap-2">
            <Filter size={16} className="text-primary-700" />
            الفلاتر
          </h3>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-1 text-sm text-primary-700 hover:text-primary-900 font-medium"
            >
              <X size={14} /> مسح الكل
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
          <div className="md:col-span-2">
            <Input
              placeholder="بحث بالاسم التجاري / العلمي / الباركود..."
              icon={Search}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white"
          >
            <option value="">كل التصنيفات</option>
            {Object.entries(ITEM_CATEGORY_LABELS_AR || {}).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={manufacturerFilter}
            onChange={(e) => {
              setManufacturerFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white"
          >
            <option value="">كل الشركات</option>
            {manufacturers.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <select
            value={isActiveFilter}
            onChange={(e) => {
              setIsActiveFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white"
          >
            <option value="true">النشطة فقط</option>
            <option value="false">غير النشطة فقط</option>
            <option value="">الكل</option>
          </select>
        </div>

        {/* Checkboxes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 pt-3 border-t border-neutral-200">
          <CheckboxField
            label="إخفاء الأصناف التجريبية"
            hint="باركود يبدأ بـ ITM00 (بيانات seed)"
            checked={prefs.hideTest}
            onChange={(v) => updatePref('hideTest', v)}
          />
          <CheckboxField
            label="إخفاء بلا مخزون"
            hint="الأصناف التي لا يوجد لها دفعات صالحة"
            checked={prefs.hideNoStock}
            onChange={(v) => updatePref('hideNoStock', v)}
            icon={Package}
          />
          <CheckboxField
            label="إخفاء السعر الصفري"
            hint="الأصناف التي سعرها = 0"
            checked={prefs.hideZeroPrice}
            onChange={(v) => updatePref('hideZeroPrice', v)}
            icon={AlertTriangle}
          />
          <CheckboxField
            label="إخفاء لم تُبع"
            hint="لا توجد في أي فاتورة سابقة"
            checked={prefs.hideUnsold}
            onChange={(v) => updatePref('hideUnsold', v)}
          />
          <CheckboxField
            label="إخفاء التكلفة"
            hint="افتراضي: مخفية للمندوب/العميل"
            checked={prefs.hideCost}
            onChange={(v) => updatePref('hideCost', v)}
            icon={prefs.hideCost ? EyeOff : Eye}
          />
          <CheckboxField
            label="إظهار سعر العلبة"
            checked={prefs.showPackaging}
            onChange={(v) => updatePref('showPackaging', v)}
            icon={Gift}
          />
          <CheckboxField
            label="إظهار سعر أصغر وحدة"
            checked={prefs.showSmallest}
            onChange={(v) => updatePref('showSmallest', v)}
            icon={Gift}
          />

          {/* ✅ v22.0: خيارا التجميع (mutually exclusive) */}
          <CheckboxField
            label="تجميع حسب التصنيف"
            hint="عرض الأصناف مجمّعة حسب التصنيف"
            checked={prefs.groupByCategory}
            onChange={toggleGroupByCategory}
            icon={Layers}
          />
          <CheckboxField
            label="تجميع حسب الشركة"
            hint="عرض الأصناف مجمّعة حسب الشركة المصنعة"
            checked={prefs.groupByManufacturer}
            onChange={toggleGroupByManufacturer}
            icon={Building2}
          />
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded-lg p-4 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2 text-danger-800">
            <AlertTriangle size={18} />
            <span className="text-sm">{error}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={loadData}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      {/* Loading */}
      {loading && lines.length === 0 && (
        <Card>
          <div className="p-12 text-center">
            <Loading text="جاري تحميل قائمة الأسعار..." />
          </div>
        </Card>
      )}

      {/* Empty */}
      {!loading && lines.length === 0 && !error && (
        <Card>
          <div className="p-12 text-center">
            <Tag size={48} className="mx-auto text-neutral-300 mb-3" />
            <p className="text-neutral-700 font-bold">لا توجد أصناف مطابقة</p>
            <p className="text-sm text-neutral-500 mt-1">
              جرّب إلغاء بعض الفلاتر أو تغيير كلمة البحث.
            </p>
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={resetFilters}
                className="mt-4"
              >
                مسح كل الفلاتر
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Grouped (by category OR manufacturer) */}
      {!loading && lines.length > 0 && grouped && (
        <div className="space-y-6">
          {grouped.map(([groupKey, groupLines]) => {
            const label = prefs.groupByManufacturer
              ? groupKey
              : (ITEM_CATEGORY_LABELS_AR?.[groupKey] || groupKey);
            const GroupIcon = prefs.groupByManufacturer ? Building2 : Layers;
            const subtotal = groupLines.reduce(
              (acc, l) => acc + (Number(l.basePrice) || 0),
              0
            );
            const avg = groupLines.length > 0 ? subtotal / groupLines.length : 0;

            return (
              <div key={groupKey}>
                <div className="flex items-center justify-between mb-2 px-1">
                  <h3 className="text-lg font-bold text-neutral-900 flex items-center gap-2">
                    <GroupIcon size={18} className="text-primary-700" />
                    {label}
                    <span className="text-sm font-medium text-neutral-500">
                      ({formatNumber(groupLines.length)})
                    </span>
                  </h3>
                  <span className="text-xs text-neutral-600">
                    متوسط السعر: {formatCurrency(avg, false)}
                  </span>
                </div>
                <Table
                  columns={baseColumns}
                  data={groupLines}
                  rowKey="id"
                  loading={false}
                  emptyMessage="لا توجد أصناف"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Flat table (no grouping) */}
      {!loading && lines.length > 0 && !grouped && (
        <Table
          columns={baseColumns}
          data={pageLines}
          rowKey="id"
          loading={false}
          emptyMessage="لا توجد أصناف مطابقة"
        />
      )}

      {/* Pagination (client-side) */}
      {!loading && lines.length > 0 && (
        <div className="print:hidden">
          <Pagination
            page={safePage}
            limit={prefs.pageSize}
            total={totalCount}
            onPageChange={setPage}
            onLimitChange={(l) => {
              updatePref('pageSize', l);
              setPage(1);
            }}
          />
        </div>
      )}

      {/* Print-only footer */}
      <div className="hidden print:block text-center text-xs text-neutral-600 mt-6 pt-4 border-t border-neutral-300">
        <p>شركة توب فارما — قائمة الأسعار — {new Date().toLocaleDateString('ar-EG')}</p>
        <p>
          صفحة {safePage} من {totalPages} — {formatNumber(totalCount)} صنف
        </p>
      </div>
    </div>
  );
}

export default PriceListReportPage;