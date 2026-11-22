/**
 * @file Dashboard.jsx
 * @description لوحة التحكم — v3 (#7 — 2026-11-21).
 *
 * ✅ v3 (2026-11-21):
 * - تبديل مواقع: Top/Bottom Sellers → الصف الأول، Trend/Category → الصف الأخير.
 * - KPICard: فصل واضح بين القيمة الرئيسية والفرعية (border-t + spacing).
 * - إضافة `valueFormat`: 'number' | 'currency' | 'currencyShort'.
 * - توحيد: العملة في القيمة الكبيرة، العدد في الفرعية (والعكس حسب البطاقة).
 * - BarYAxis width = 120 (لتفادي قطع أسماء المناديب).
 */

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileText, Clock, AlertCircle, TrendingUp, TrendingDown, Package,
  AlertTriangle, Wallet, Users, BarChart3, Plus, MoreHorizontal,
  RefreshCw, CalendarClock, CircleDollarSign,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
  BarChart, Bar, XAxis as BarXAxis, YAxis as BarYAxis, Tooltip as BarTooltip,
} from 'recharts';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as dashboardAPI from '../api/dashboardAPI.js';
import * as settingsAPI from '../api/settingsAPI.js';
import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';

import { formatNumber, formatCurrency, formatCurrencyShort, formatDate } from '../utils/formatters.js';


// ═══════════════════════════════════════════════════════════════
// 1. Constants
// ═══════════════════════════════════════════════════════════════

const PERIOD_LABELS = {
  today: 'اليوم',
  week: 'آخر 7 أيام',
  month: 'هذا الشهر',
  quarter: 'هذا الربع',
  year: 'هذه السنة',
};

const CATEGORY_LABELS = {
  medicine: 'أدوية',
  cosmetics: 'مستحضرات تجميل',
  supplements: 'مكملات غذائية',
  medical_supplies: 'مستلزمات طبية',
  other: 'أخرى',
};

const CATEGORY_COLORS = {
  medicine: '#1E40AF',
  cosmetics: '#DC2626',
  supplements: '#16A34A',
  medical_supplies: '#EA580C',
  other: '#6B7280',
};

// ═══════════════════════════════════════════════════════════════
// 2. KPICard — محدَّث بفاصل واضح + valueFormat
// ═══════════════════════════════════════════════════════════════

function KPICard({ icon: Icon, label, value, valueFormat = 'number', subValue, color = 'primary', to }) {
  const colorMap = {
    primary: 'bg-primary-50 text-primary-700 border-primary-200',
    warning: 'bg-warning-50 text-warning-700 border-warning-200',
    danger: 'bg-danger-50 text-danger-700 border-danger-200',
    success: 'bg-success-50 text-success-700 border-success-200',
    info: 'bg-info-50 text-info-700 border-info-200',
    neutral: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  };

  let displayValue;
  if (typeof value === 'number') {
    if (valueFormat === 'currency') displayValue = formatCurrency(value);
    else if (valueFormat === 'currencyShort') displayValue = formatCurrencyShort(value);
    else displayValue = formatNumber(value);
  } else {
    displayValue = value;
  }

  const content = (
    <div className={`bg-white rounded-lg border-l-4 ${colorMap[color]} border-r border-t border-b border-neutral-200 p-3 hover:shadow-md transition-shadow h-full flex flex-col`}>
      <div className="flex items-start justify-between gap-2 flex-1">
        <div className="min-w-0 flex-1 flex flex-col">
          <p className="text-[11px] text-neutral-500 mb-1 truncate">{label}</p>
          <p className="text-xl font-bold text-neutral-900 numeric leading-tight truncate">
            {displayValue}
          </p>
          {subValue && (
            <p className="text-[10px] text-neutral-500 mt-2 pt-2 border-t border-neutral-100 numeric truncate">
              {subValue}
            </p>
          )}
        </div>
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${colorMap[color].split(' ').slice(0, 2).join(' ')}`}>
          <Icon size={18} />
        </div>
      </div>
    </div>
  );

  return to ? <Link to={to}>{content}</Link> : content;
}

// ═══════════════════════════════════════════════════════════════
// 3. Sparkline
// ═══════════════════════════════════════════════════════════════

function Sparkline({ data, color = '#1E40AF', width = 80, height = 24 }) {
  if (!data || data.length < 2) {
    return <div style={{ width, height }} className="bg-neutral-100 rounded" />;
  }

  const values = data.map((d) => Number(d.value || d.quantity || 0));
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - ((v - min) / range) * height;
    return `${x},${y}`;
  }).join(' ');

  const lastX = width;
  const lastY = height - ((values[values.length - 1] - min) / range) * height;
  const color_sign = values[values.length - 1] >= values[0] ? color : '#DC2626';

  return (
    <svg width={width} height={height} className="flex-shrink-0">
      <polyline
        points={points}
        fill="none"
        stroke={color_sign}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastX} cy={lastY} r="2" fill={color_sign} />
    </svg>
  );
}

// ═══════════════════════════════════════════════════════════════
// 4. InvoiceStatusBadge
// ═══════════════════════════════════════════════════════════════

function InvoiceStatusBadge({ status }) {
  const map = {
    draft: { label: 'مبدئية', class: 'bg-neutral-200 text-neutral-700' },
    pending: { label: 'معلقة', class: 'bg-warning-100 text-warning-800' },
    paid: { label: 'مدفوعة', class: 'bg-success-100 text-success-800' },
    partial: { label: 'جزئية', class: 'bg-info-100 text-info-800' },
    overdue: { label: 'متأخرة', class: 'bg-danger-100 text-danger-800' },
    cancelled: { label: 'ملغاة', class: 'bg-neutral-200 text-neutral-700' },
  };
  const c = map[status] || map.pending;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${c.class}`}>
      {c.label}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════
// 5. DashboardSkeleton
// ═══════════════════════════════════════════════════════════════

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-20 bg-neutral-200 rounded-lg" />
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-24 bg-neutral-200 rounded-lg" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="h-80 bg-neutral-200 rounded-lg" />
        <div className="h-80 bg-neutral-200 rounded-lg" />
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// 6. Main Component
// ═══════════════════════════════════════════════════════════════

function Dashboard() {
  const { user, userName, isAdmin, isAccountant, isSalesRep } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
    // ✅ جديد: اسم الشركة الديناميكي
  const [companyName, setCompanyName] = useState('شركة توب فارما التجارية لتوزيع الأدوية');

  // ✅ جديد: جلب Settings مرة واحدة
  useEffect(() => {
    (async () => {
      try {
        const s = await settingsAPI.getSettings();
        if (s?.company?.name) setCompanyName(s.company.name);
      } catch { /* keep default */ }
    })();
  }, []);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [period, setPeriod] = useState('month');
  const [topMetric, setTopMetric] = useState('value');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (silent) setIsRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const result = await dashboardAPI.getDashboard({
        period,
        topMetric,
        topLimit: 5,
        trendDays: 30,
      });
      setData(result);
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل لوحة التحكم.';
      setError(msg);
      if (!silent) toast.error(msg);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [period, topMetric, toast]);

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, topMetric]);

  // Derived
  const cards = data?.kpis?.cards || {};
  const sales = data?.kpis?.sales || {};
  const paid = data?.kpis?.paid || {};
  const financial = data?.kpis?.financial || {};
  const tables = data?.tables || {};
  const charts = data?.charts || {};

  const topSellers = tables.topSellers || [];
  const bottomSellers = tables.bottomSellers || [];
  const pendingInvoices = tables.pendingInvoices || [];
  const salesTrend = charts.salesTrend || [];
  const categoryDist = charts.categoryDistribution || [];
  const salesByRep = charts.salesByRep || [];

  const canSeeFinance = isAdmin || isAccountant;

  const handleGoToCreateInvoice = () => {
    navigate('/sales/invoices', { state: { openCreateForm: true } });
  };

  // ─── Loading ───
  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">
            مرحباً {userName?.split(' ')[0] || 'بك'}
          </h1>
          <p className="text-sm text-neutral-600 mt-1">نظرة سريعة على حالة النظام</p>
        </div>
        <DashboardSkeleton />
      </div>
    );
  }

  // ─── Error ───
  if (error) {
    return (
      <div className="bg-danger-50 border border-danger-200 rounded-lg p-6 text-center">
        <AlertCircle size={48} className="text-danger-600 mx-auto mb-3" />
        <p className="text-lg font-bold text-danger-900 mb-2">تعذّر تحميل لوحة التحكم</p>
        <p className="text-sm text-danger-700 mb-4">{error}</p>
        <Button variant="primary" onClick={() => loadDashboard()} icon={RefreshCw}>
          إعادة المحاولة
        </Button>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // Render
  // ═══════════════════════════════════════════════════════════════

  return (
    <div className="space-y-6">

      {/* ═══ الترويسة ═══ */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">
            مرحباً {userName?.split(' ')[0] || 'بك'}
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            نظرة سريعة على حالة النظام — {formatDate(new Date())}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex bg-white border border-neutral-300 rounded-lg p-1">
            {Object.entries(PERIOD_LABELS).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  period === key
                    ? 'bg-primary-800 text-white'
                    : 'text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            onClick={() => loadDashboard({ silent: true })}
            loading={isRefreshing}
          >
            تحديث
          </Button>

          {(isAdmin || isAccountant) && (
            <Button variant="primary" icon={Plus} onClick={handleGoToCreateInvoice}>
              إنشاء فاتورة
            </Button>
          )}
        </div>
      </div>

      {/* ═══ بطاقات KPI — 10 بطاقات ═══ */}
      <div>
        <h2 className="text-lg font-bold text-neutral-900 mb-3">المؤشرات الرئيسية</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* 1. إجمالي المبيعات — عملة + عدد الفواتير */}
          <KPICard
            icon={FileText}
            label="إجمالي المبيعات"
            value={sales.total || 0}
            valueFormat="currencyShort"
            subValue={`${formatNumber(sales.count || 0)} فاتورة`}
            color="primary"
            to="/sales/invoices"
          />

          {/* 2. غير مدفوعة — العدد + العملة */}
          <KPICard
            icon={Clock}
            label="غير مدفوعة"
            value={cards.unpaid?.count || 0}
            subValue={formatCurrencyShort(cards.unpaid?.totalRemaining || 0)}
            color="warning"
            to={cards.unpaid?.link}
          />

          {/* 3. متأخرة */}
          <KPICard
            icon={AlertCircle}
            label="متأخرة"
            value={cards.overdue?.count || 0}
            subValue={formatCurrencyShort(cards.overdue?.totalRemaining || 0)}
            color="danger"
            to={cards.overdue?.link}
          />

          {/* 4. قاربت السداد */}
          <KPICard
            icon={CalendarClock}
            label="قاربت السداد"
            value={cards.dueSoon?.count || 0}
            subValue={formatCurrencyShort(cards.dueSoon?.totalRemaining || 0)}
            color="info"
            to={cards.dueSoon?.link}
          />

          {/* 5. أقساط مستحقة */}
          <KPICard
            icon={CircleDollarSign}
            label="أقساط مستحقة"
            value={cards.installmentsDue?.count || 0}
            subValue={formatCurrencyShort(cards.installmentsDue?.totalAmount || 0)}
            color="neutral"
            to={cards.installmentsDue?.link}
          />

          {/* 6. تحت الحد الأدنى */}
          <KPICard
            icon={TrendingDown}
            label="تحت الحد الأدنى"
            value={cards.belowReorder?.count || 0}
            subValue="صنف"
            color="danger"
            to={cards.belowReorder?.link}
          />

          {/* 7. قاربت الانتهاء */}
          <KPICard
            icon={AlertTriangle}
            label="قاربت الانتهاء"
            value={cards.expiringSoon?.count || 0}
            subValue={`خلال ${cards.expiringSoon?.thresholdDays || 90} يوم`}
            color="warning"
            to={cards.expiringSoon?.link}
          />

          {/* 8. دفعات منتهية */}
          <KPICard
            icon={Package}
            label="دفعات منتهية"
            value={cards.expired?.count || 0}
            subValue={`${formatNumber(cards.expired?.totalQty || 0)} وحدة`}
            color="danger"
            to={cards.expired?.link}
          />

          {/* 9. المُحصَّل — عملة + نسبة التغيير */}
          <KPICard
            icon={TrendingUp}
            label="المُحصَّل"
            value={paid.total || 0}
            valueFormat="currencyShort"
            subValue={
              paid.changePercent != null
                ? `${paid.changePercent >= 0 ? '+' : ''}${paid.changePercent}% تغيير`
                : '—'
            }
            color="success"
          />

          {/* 10. السيولة — عملة + تفصيل النقد */}
          {canSeeFinance && (
            <KPICard
              icon={Wallet}
              label="السيولة الإجمالية"
              value={financial.totalLiquid || 0}
              valueFormat="currencyShort"
              subValue={`نقد ${formatCurrencyShort(financial.totalCash || 0)}`}
              color="primary"
            />
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════
          الصف الأول: Top Sellers + Bottom Sellers (كان الصف الثالث)
          ═══════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Sellers */}
        <Card
          title="الأصناف الأكثر مبيعاً"
          icon={TrendingUp}
          actions={
            <div className="flex items-center gap-2">
              <div className="flex bg-neutral-100 rounded p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setTopMetric('value')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${topMetric === 'value' ? 'bg-white shadow text-primary-800' : 'text-neutral-600'}`}
                >
                  قيمة
                </button>
                <button
                  type="button"
                  onClick={() => setTopMetric('quantity')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${topMetric === 'quantity' ? 'bg-white shadow text-primary-800' : 'text-neutral-600'}`}
                >
                  كمية
                </button>
              </div>
              <Link to="/reports/sales/by-item">
                <Button variant="ghost" size="sm" icon={MoreHorizontal}>المزيد</Button>
              </Link>
            </div>
          }
        >
          {topSellers.length === 0 ? (
            <div className="text-center py-8 text-neutral-500 text-sm">لا توجد بيانات</div>
          ) : (
            <div className="space-y-2">
              {topSellers.map((item, idx) => (
                <div key={item.itemId} className="flex items-center gap-3 p-2 rounded hover:bg-neutral-50">
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${idx === 0 ? 'bg-success-600 text-white' : idx === 1 ? 'bg-success-500 text-white' : 'bg-neutral-200 text-neutral-700'}`}>
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-neutral-900 truncate">{item.tradeName}</p>
                    <p className="text-xs text-neutral-500 truncate">
                      {item.invoicesCount} فاتورة · {formatNumber(item.totalQuantity)} وحدة
                    </p>
                  </div>
                  <Sparkline data={item.sparkline} color="#16A34A" />
                  <div className="text-left flex-shrink-0">
                    <p className="text-sm font-bold numeric text-neutral-900">
                      {topMetric === 'value' ? formatCurrencyShort(item.totalValue) : formatNumber(item.totalQuantity)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Bottom Sellers */}
        <Card
          title="الأصناف الأقل مبيعاً"
          icon={TrendingDown}
          actions={
            <Link to="/reports/sales/by-item?sort=asc">
              <Button variant="ghost" size="sm" icon={MoreHorizontal}>المزيد</Button>
            </Link>
          }
        >
          {bottomSellers.length === 0 ? (
            <div className="text-center py-8 text-neutral-500 text-sm">لا توجد بيانات</div>
          ) : (
            <div className="space-y-2">
              {bottomSellers.map((item, idx) => (
                <div key={item.itemId} className="flex items-center gap-3 p-2 rounded hover:bg-neutral-50">
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 bg-neutral-200 text-neutral-700">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-neutral-900 truncate">{item.tradeName}</p>
                    <p className="text-xs text-neutral-500 truncate">
                      {item.invoicesCount} فاتورة · {formatNumber(item.totalQuantity)} وحدة
                    </p>
                  </div>
                  <Sparkline data={item.sparkline} color="#DC2626" />
                  <div className="text-left flex-shrink-0">
                    <p className="text-sm font-bold numeric text-neutral-900">
                      {topMetric === 'value' ? formatCurrencyShort(item.totalValue) : formatNumber(item.totalQuantity)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* ═══════════════════════════════════════════════════════════
          الصف الثاني: Sales by Rep + Pending Invoices (لم يتغير)
          ═══════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {!isSalesRep && salesByRep.length > 0 && (
          <Card title="المبيعات حسب المندوب" subtitle="أعلى 10 مناديب" icon={Users}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={salesByRep}
                layout="vertical"
                margin={{ top: 5, right: 10, left: 10, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <BarXAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v) => formatNumber(v, 0)} />
                <BarYAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={120} />
                <BarTooltip
                  formatter={(value) => formatCurrency(value)}
                  contentStyle={{ direction: 'rtl', fontFamily: 'inherit', fontSize: 12 }}
                />
                <Bar dataKey="total" fill="#1E40AF" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        )}

        <Card
          title="فواتير معلقة"
          subtitle="الأقرب استحقاقاً"
          icon={Clock}
          actions={
            <Link to="/sales/invoices?unpaid=true">
              <Button variant="ghost" size="sm" icon={MoreHorizontal}>المزيد</Button>
            </Link>
          }
          className={isSalesRep ? 'lg:col-span-2' : ''}
        >
          {pendingInvoices.length === 0 ? (
            <div className="text-center py-12 text-neutral-500 text-sm">لا توجد فواتير معلقة</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-neutral-50 border-b border-neutral-200">
                  <tr>
                    <th className="px-2 py-2 text-right text-xs font-bold">الفاتورة</th>
                    <th className="px-2 py-2 text-right text-xs font-bold">الصيدلية</th>
                    <th className="px-2 py-2 text-center text-xs font-bold">الاستحقاق</th>
                    <th className="px-2 py-2 text-left text-xs font-bold">المتبقي</th>
                    <th className="px-2 py-2 text-center text-xs font-bold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {pendingInvoices.map((inv) => (
                    <tr key={inv._id} className="hover:bg-neutral-50">
                      <td className="px-2 py-2">
                        <Link to={`/sales/invoices/${inv._id}`} className="font-mono text-xs text-primary-800 font-bold hover:underline">
                          {inv.invoiceNumber}
                        </Link>
                      </td>
                      <td className="px-2 py-2 text-xs">{inv.pharmacyName}</td>
                      <td className="px-2 py-2 text-center text-xs">
                        {inv.dueDate ? formatDate(inv.dueDate) : '—'}
                        {inv.daysUntilDue != null && (
                          <span className={`block text-[10px] ${inv.daysUntilDue < 0 ? 'text-danger-700' : inv.daysUntilDue <= 3 ? 'text-warning-700' : 'text-neutral-500'}`}>
                            {inv.daysUntilDue < 0 ? `متأخرة ${Math.abs(inv.daysUntilDue)} يوم` : inv.daysUntilDue === 0 ? 'اليوم' : `بعد ${inv.daysUntilDue} يوم`}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-left numeric text-xs font-bold text-danger-700">
                        {formatCurrencyShort(inv.remainingAmount)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <InvoiceStatusBadge status={inv.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* ═══════════════════════════════════════════════════════════
          الصف الثالث: Trend + Category (كان الصف الأول)
          ═══════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Line: المبيعات اليومية */}
        <Card title="اتجاه المبيعات" subtitle="آخر 30 يوماً" icon={TrendingUp} className="lg:col-span-2">
          {salesTrend.length === 0 ? (
            <div className="text-center py-12 text-neutral-500 text-sm">لا توجد بيانات</div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={salesTrend} margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: '#6B7280' }}
                  tickFormatter={(v) => v.slice(5)}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#6B7280' }}
                  tickFormatter={(v) => formatNumber(v, 0)}
                />
                <ReTooltip
                  formatter={(value) => [formatCurrency(value), 'المبيعات']}
                  labelFormatter={(label) => `التاريخ: ${label}`}
                  contentStyle={{ direction: 'rtl', fontFamily: 'inherit', fontSize: 12 }}
                />
                <Line type="monotone" dataKey="total" stroke="#1E40AF" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* Donut: توزيع الفئات */}
        <Card title="توزيع المبيعات حسب الفئة" icon={BarChart3}>
          {categoryDist.length === 0 ? (
            <div className="text-center py-12 text-neutral-500 text-sm">لا توجد بيانات</div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={categoryDist}
                  dataKey="total"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {categoryDist.map((entry) => (
                    <Cell key={entry.category} fill={CATEGORY_COLORS[entry.category] || '#6B7280'} />
                  ))}
                </Pie>
                <ReTooltip
                  formatter={(value) => formatCurrency(value)}
                  contentStyle={{ direction: 'rtl', fontFamily: 'inherit', fontSize: 12 }}
                />
                <Legend
                  formatter={(v) => CATEGORY_LABELS[v] || v}
                  wrapperStyle={{ fontSize: 11 }}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* ═══ Footer ═══ */}
      <div className="text-center text-xs text-neutral-500 pt-4">
  <p>مرحباً بك في — {companyName}</p>
  <p className="mt-1">
    دورك: <strong>{user?.role || '—'}</strong> — آخر تحديث: ...
  </p>
</div>
    </div>
  );
}

export default Dashboard;