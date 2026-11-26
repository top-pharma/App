/**
 * @file SalesRepDetailPage.jsx
 * @description
 * صفحة مندوب واحد — v11.1 (2026-11-26).
 *
 * 3 تبويبات بمحتوى فعلي:
 * 1. المبيعات    — فواتير المندوب + فلتر فترة/حالة
 * 2. الحركات     — سجل الحركات + إنشاء جديدة + approve/pay/cancel
 * 3. العمولة     — إعدادات العمولة (inline form)
 *
 * ✅ v11.1:
 * - فلتر فترة (month/lastMonth/quarter/year) — يستخدم period المدعوم في API
 * - فلتر حالة (الكل/مدفوعة/جزئية/معلقة/متأخرة/ملغية) — client-side + isOverdue ديناميكي
 * - بطاقة "المتبقي غير المحصَّل" (من stats.remaining الجاهز)
 * - إعادة تصميم KPIBox (بدون تداخل الأرقام)
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowRight, Mail, Phone, Target, Wallet, TrendingUp, FileText,
  Plus, X, AlertCircle, RefreshCw, Printer, CheckCircle2, Send,
  Ban, Save, Calendar,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as salesRepsAPI from '../api/salesRepsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Loading from '../components/UI/Loading.jsx';
import { formatCurrency, formatNumber, formatDate } from '../utils/formatters.js';

/* ═══════════════════════════════════════════════
 * Constants
 * ═══════════════════════════════════════════════ */

const TABS = [
  { id: 'sales', label: 'المبيعات', icon: FileText },
  { id: 'transactions', label: 'الحركات', icon: Wallet },
  { id: 'commission', label: 'العمولة', icon: TrendingUp },
];

const TX_TYPES = [
  { value: 'commission', label: 'عمولة' },
  { value: 'bonus', label: 'مكافأة' },
  { value: 'advance', label: 'سلفة' },
  { value: 'expense', label: 'مصروف' },
  { value: 'settlement', label: 'تسوية' },
  { value: 'salary', label: 'راتب' },
];

const TX_STATUSES = {
  pending: { label: 'معلق', cls: 'bg-warning-100 text-warning-800' },
  approved: { label: 'معتمد', cls: 'bg-info-100 text-info-800' },
  paid: { label: 'مدفوع', cls: 'bg-success-100 text-success-800' },
  cancelled: { label: 'ملغى', cls: 'bg-neutral-200 text-neutral-700' },
};

const INVOICE_STATUSES = {
  draft: { label: 'مبدئية', cls: 'bg-neutral-200 text-neutral-700' },
  pending: { label: 'معلقة', cls: 'bg-warning-100 text-warning-800' },
  paid: { label: 'مدفوعة', cls: 'bg-success-100 text-success-800' },
  partial: { label: 'جزئية', cls: 'bg-info-100 text-info-800' },
  overdue: { label: 'متأخرة', cls: 'bg-danger-100 text-danger-800' },
  cancelled: { label: 'ملغاة', cls: 'bg-neutral-200 text-neutral-700' },
};

// ✅ v11.1 — فلتر الفترة (مطابق لـ PERIOD_OPTIONS في SalesRepsPage للاتساق)
const PERIOD_OPTIONS = [
  { value: 'month', label: 'هذا الشهر' },
  { value: 'lastMonth', label: 'الشهر الماضي' },
  { value: 'quarter', label: 'هذا الربع' },
  { value: 'year', label: 'هذه السنة' },
  { value: 'custom', label: 'فترة مخصصة' },
];

const PAYMENT_TYPE_FILTERS = [
  { value: 'all', label: 'كل الأنواع' },
  { value: 'cash', label: 'نقدي' },
  { value: 'credit', label: 'آجل' },
  { value: 'installments', label: 'أقساط' },
];

// ✅ v11.1 — فلتر الحالة
const STATUS_FILTERS = [
  { value: 'all', label: 'الكل', color: 'neutral' },
  { value: 'paid', label: 'مدفوعة', color: 'success' },
  { value: 'partial', label: 'جزئية', color: 'info' },
  { value: 'pending', label: 'معلقة', color: 'warning' },
  { value: 'overdue', label: 'متأخرة', color: 'danger' },
  { value: 'cancelled', label: 'ملغية', color: 'neutral' },
];

/**
 * ✅ v11.1 — كشف المتأخرة ديناميكياً
 * يعمل مع status='overdue' (إذا ضبطه job) أو بسبب dueDate < now
 */
function isOverdue(inv, now = new Date()) {
  if (inv.status === 'overdue') return true;
  if (!['pending', 'partial'].includes(inv.status)) return false;
  if (!inv.dueDate) return false;
  const d = new Date(inv.dueDate);
  return !Number.isNaN(d.getTime()) && d < now;
}

/* ─── KPI Box (v11.1 — إصلاح التداخل) ─── */
function KPIBox({ icon: Icon, label, value, subValue, color = 'primary' }) {
  const colorMap = {
    primary: { border: 'border-primary-200', bg: 'bg-primary-50', text: 'text-primary-700' },
    success: { border: 'border-success-200', bg: 'bg-success-50', text: 'text-success-700' },
    warning: { border: 'border-warning-200', bg: 'bg-warning-50', text: 'text-warning-700' },
    danger: { border: 'border-danger-200', bg: 'bg-danger-50', text: 'text-danger-700' },
  };
  const c = colorMap[color] || colorMap.primary;

  return (
    <div className={`bg-white rounded-xl border ${c.border} border-l-4 p-4 flex flex-col gap-2.5 min-h-[130px] shadow-sm`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-neutral-600 leading-tight">{label}</p>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${c.bg} ${c.text}`}>
          <Icon size={16} />
        </div>
      </div>
      <p className="text-xl font-bold text-neutral-900 numeric leading-tight" dir="ltr" style={{ textAlign: 'right' }}>
        {value}
      </p>
      {subValue && (
        <p className="text-[11px] text-neutral-500 pt-2 border-t border-neutral-100 numeric leading-tight" dir="ltr" style={{ textAlign: 'right' }}>
          {subValue}
        </p>
      )}
    </div>
  );
}

/* ─── الحالة الرئيسية ─── */
export default function SalesRepDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin, isAccountant } = useAuth();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('sales');
  const [isEditingCommission, setIsEditingCommission] = useState(false);
  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [isAddingTransaction, setIsAddingTransaction] = useState(false);

  // ✅ v11.1 — فلاتر
  const [period, setPeriod] = useState('month');
  const [customFrom, setCustomFrom] = useState('');   // ⭐ v11.2
  const [customTo, setCustomTo] = useState('');       // ⭐ v11.2
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentTypeFilter, setPaymentTypeFilter] = useState('all');  // ⭐ v11.2

  const canEdit = isAdmin || isAccountant;

  const load = useCallback(async () => {
    // ⭐ v11.2 — فترة مخصصة: ننتظر التاريخين
    if (period === 'custom' && (!customFrom || !customTo)) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const params = { period };
      if (period === 'custom') {
        params.from = customFrom;
        params.to = customTo;
      }
      const result = await salesRepsAPI.getRepFull(id, params);
      setData(result);
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل بيانات المندوب.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [id, period, customFrom, customTo, toast]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading text="جاري التحميل..." />;

  if (error) {
    return (
      <div className="bg-danger-50 border border-danger-200 rounded-lg p-6 text-center">
        <AlertCircle size={48} className="text-danger-600 mx-auto mb-3" />
        <p className="text-lg font-bold text-danger-900 mb-2">تعذّر تحميل البيانات</p>
        <p className="text-sm text-danger-700 mb-4">{error}</p>
        <div className="flex gap-2 justify-center">
          <Button variant="outline" onClick={() => navigate('/sales-reps')} icon={ArrowRight}>
            العودة
          </Button>
          <Button variant="primary" onClick={load} icon={RefreshCw}>إعادة المحاولة</Button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { salesRep, stats, balance, commission, target, recentInvoices = [], recentTransactions = [] } = data;
  const collectPercent = stats?.collectPercent || 0;
  const pendingCommissions = balance?.pendingCommissions?.total || 0;
  const netBalance = balance?.net || 0;

  // ✅ v11.1 — المتبقي غير المحصَّل (stats.remaining جاهز من backend)
  const outstanding = stats?.remaining || 0;
  const outstandingPercent = stats?.totalSales > 0
    ? Math.round((outstanding / stats.totalSales) * 100)
    : 0;

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <div>
        <Link to="/sales-reps" className="inline-flex items-center gap-1 text-sm text-primary-700 hover:underline">
          <ArrowRight size={16} />
          العودة إلى المناديب
        </Link>
      </div>

      {/* الترويسة */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">{salesRep.name}</h1>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-neutral-600">
            {salesRep.email && (
              <span className="flex items-center gap-1"><Mail size={14} /> {salesRep.email}</span>
            )}
            {salesRep.phone && (
              <span className="flex items-center gap-1"><Phone size={14} /> {salesRep.phone}</span>
            )}
            {!salesRep.isActive && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-danger-100 text-danger-800 font-bold">موقوف</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-200"
            aria-label="الفترة"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          {/* ⭐ v11.2 — فترات مخصصة */}
          {period === 'custom' && (
            <>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                max={customTo || undefined}
                className="px-2 py-2 rounded-md border border-neutral-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-200"
                aria-label="من تاريخ"
                title="من تاريخ"
              />
              <span className="text-neutral-400 text-xs">→</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                min={customFrom || undefined}
                className="px-2 py-2 rounded-md border border-neutral-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-200"
                aria-label="إلى تاريخ"
                title="إلى تاريخ"
              />
              {(!customFrom || !customTo) && (
                <span className="text-xs text-warning-700 font-medium">← اختر التاريخين</span>
              )}
            </>
          )}

          <Button variant="outline" icon={RefreshCw} onClick={load} loading={loading}>تحديث</Button>
        </div>
      </div>

      {/* 5 KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <KPIBox
          icon={TrendingUp}
          label="مبيعات الشهر"
          value={formatCurrency(stats?.totalSales || 0, false)}
          subValue={`${formatNumber(stats?.invoicesCount || 0)} فاتورة`}
          color="primary"
        />
        <KPIBox
          icon={CheckCircle2}
          label="المُحصَّل"
          value={formatCurrency(stats?.collected || 0, false)}
          subValue={`${collectPercent}% تحصيل`}
          color="success"
        />
        {/* ✅ v11.1 — جديد */}
        <KPIBox
          icon={Wallet}
          label="المتبقي غير المحصَّل"
          value={formatCurrency(outstanding, false)}
          subValue={`${outstandingPercent}% من المبيعات`}
          color="danger"
        />
        <KPIBox
          icon={Wallet}
          label="عمولة معلقة"
          value={formatCurrency(pendingCommissions, false)}
          subValue={`إجمالي: ${formatCurrency(stats?.commissions || 0, false)}`}
          color="warning"
        />
        <KPIBox
          icon={Target}
          label="صافي الرصيد"
          value={formatCurrency(netBalance, false)}
          subValue={netBalance >= 0 ? 'له' : 'عليه'}
          color={netBalance >= 0 ? 'primary' : 'danger'}
        />
      </div>

      {/* بطاقة الهدف */}
      <Card title="الهدف الشهري" icon={Target}>
        {isEditingTarget ? (
          <TargetForm
            target={target}
            onSave={async (payload) => {
              await salesRepsAPI.upsertTarget(id, payload);
              toast.success('تم حفظ الهدف');
              setIsEditingTarget(false);
              load();
            }}
            onCancel={() => setIsEditingTarget(false)}
          />
        ) : target ? (
          <div>
            <div className="flex items-end justify-between mb-2 gap-3">
              <div>
                <p className="text-xs text-neutral-600 mb-0.5">الإنجاز</p>
                <p className="text-xl font-bold text-neutral-900 numeric">
                  {formatCurrency(target.achievedAmount || 0, false)}
                  <span className="text-sm text-neutral-500 font-normal mx-1">/</span>
                  <span className="text-sm text-neutral-600">{formatCurrency(target.targetAmount || 0, false)}</span>
                </p>
              </div>
              <div className="text-left">
                <p className="text-2xl font-bold text-primary-800 numeric">
                  {target.targetAmount > 0 ? Math.min(999, Math.round((target.achievedAmount / target.targetAmount) * 100)) : 0}%
                </p>
                {canEdit && (
                  <button type="button" onClick={() => setIsEditingTarget(true)} className="text-xs text-primary-700 hover:underline">
                    تعديل الهدف
                  </button>
                )}
              </div>
            </div>
            <div className="w-full h-3 bg-neutral-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${(target.achievedAmount / target.targetAmount) >= 1 ? 'bg-success-500' : 'bg-primary-600'}`}
                style={{ width: `${Math.min(100, (target.achievedAmount / target.targetAmount) * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="text-center py-4">
            <p className="text-sm text-neutral-500 mb-3">لا يوجد هدف لهذا الشهر</p>
            {canEdit && (
              <Button variant="primary" size="sm" icon={Plus} onClick={() => setIsEditingTarget(true)}>
                إضافة هدف
              </Button>
            )}
          </div>
        )}
      </Card>

      {/* Tabs */}
      <div className="border-b border-neutral-200">
        <nav className="flex gap-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${isActive
                  ? 'text-primary-800 border-primary-800 bg-primary-50'
                  : 'text-neutral-600 border-transparent hover:text-primary-700 hover:bg-neutral-50'
                  }`}
              >
                <Icon size={16} />
                {t.label}
                {t.id === 'transactions' && recentTransactions.length > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-200 text-neutral-700">
                    {recentTransactions.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab: Sales */}
      {tab === 'sales' && (() => {
        const now = new Date();

        // ⭐ v11.2 — ننتظر اختيار التاريخين
        if (period === 'custom' && (!customFrom || !customTo)) {
          return (
            <div className="bg-info-50 border border-info-200 rounded-lg p-8 text-center">
              <Calendar size={36} className="text-info-600 mx-auto mb-2" />
              <p className="text-sm text-info-800 font-medium">اختر تاريخ البداية والنهاية</p>
              <p className="text-xs text-info-600 mt-1">ثم اضغط "تحديث" لعرض الفواتير</p>
            </div>
          );
        }

        // ⭐ v11.2 — فلترة مركبة (status + paymentType)
        const filteredInvoices = recentInvoices
          .filter((inv) => {
            if (statusFilter === 'all') return true;
            if (statusFilter === 'overdue') return isOverdue(inv, now);
            return inv.status === statusFilter;
          })
          .filter((inv) => paymentTypeFilter === 'all' || inv.paymentType === paymentTypeFilter);

        const statusCounts = {
          all: recentInvoices.length,
          paid: recentInvoices.filter((i) => i.status === 'paid').length,
          partial: recentInvoices.filter((i) => i.status === 'partial').length,
          pending: recentInvoices.filter((i) => i.status === 'pending').length,
          cancelled: recentInvoices.filter((i) => i.status === 'cancelled').length,
          overdue: recentInvoices.filter((i) => isOverdue(i, now)).length,
        };

        return (
          <div className="space-y-3">
            {/* Status Filter Chips */}
            <div className="flex flex-wrap gap-2">
              {STATUS_FILTERS.map((f) => {
                const isActive = statusFilter === f.value;
                const count = statusCounts[f.value] || 0;
                const colorCls = {
                  success: isActive ? 'bg-success-100 text-success-800 border-success-300' : 'bg-white text-neutral-600 border-neutral-200 hover:border-success-300',
                  info: isActive ? 'bg-info-100 text-info-800 border-info-300' : 'bg-white text-neutral-600 border-neutral-200 hover:border-info-300',
                  warning: isActive ? 'bg-warning-100 text-warning-800 border-warning-300' : 'bg-white text-neutral-600 border-neutral-200 hover:border-warning-300',
                  danger: isActive ? 'bg-danger-100 text-danger-800 border-danger-300' : 'bg-white text-neutral-600 border-neutral-200 hover:border-danger-300',
                  neutral: isActive ? 'bg-neutral-200 text-neutral-900 border-neutral-400' : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400',
                }[f.color];
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setStatusFilter(f.value)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${colorCls}`}
                  >
                    <span>{f.label}</span>
                    <span className={`inline-block min-w-[18px] px-1.5 py-0.5 rounded-full text-[10px] text-center ${isActive ? 'bg-white/70' : 'bg-neutral-100'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* ⭐ v11.2 — شريط paymentType + العدّاد */}
            <div className="flex items-center justify-between gap-2 flex-wrap bg-white rounded-lg border border-neutral-200 px-3 py-2">
              <p className="text-xs text-neutral-500">
                <span className="font-bold text-neutral-800">{filteredInvoices.length}</span>
                {' '}من{' '}
                <span className="font-bold text-neutral-800">{recentInvoices.length}</span>
                {' '}فاتورة
              </p>
              <div className="flex items-center gap-2">
                <label htmlFor="paymentTypeFilter" className="text-xs text-neutral-600">نوع الدفع:</label>
                <select
                  id="paymentTypeFilter"
                  value={paymentTypeFilter}
                  onChange={(e) => setPaymentTypeFilter(e.target.value)}
                  className="px-2 py-1 rounded-md border border-neutral-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-primary-200"
                >
                  {PAYMENT_TYPE_FILTERS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <Card noPadding>
              {filteredInvoices.length === 0 ? (
                <p className="text-center py-10 text-neutral-500 text-sm">
                  {recentInvoices.length === 0 ? 'لا توجد فواتير في هذه الفترة' : 'لا توجد فواتير مطابقة للفلاتر'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-sm table-fixed">
                    <colgroup>
                      <col className="w-[22%]" />
                      <col className="w-[20%]" />
                      <col className="w-[15%]" />
                      <col className="w-[15%]" />
                      <col className="w-[15%]" />
                      <col className="w-[13%]" />
                    </colgroup>
                    <thead className="bg-neutral-50 border-b-2 border-neutral-200">
                      <tr>
                        <th className="px-4 py-3 text-right text-xs font-bold whitespace-nowrap border-l border-neutral-200">الفاتورة</th>
                        <th className="px-4 py-3 text-right text-xs font-bold whitespace-nowrap border-l border-neutral-200">الصيدلية</th>
                        <th className="px-4 py-3 text-center text-xs font-bold whitespace-nowrap border-l border-neutral-200">التاريخ</th>
                        <th className="px-4 py-3 text-center text-xs font-bold whitespace-nowrap border-l border-neutral-200">الإجمالي</th>
                        <th className="px-4 py-3 text-center text-xs font-bold whitespace-nowrap border-l border-neutral-200">المتبقي</th>
                        <th className="px-4 py-3 text-center text-xs font-bold whitespace-nowrap">الحالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {filteredInvoices.map((inv) => {
                        const overdue = isOverdue(inv, now);
                        const st = overdue
                          ? INVOICE_STATUSES.overdue
                          : (INVOICE_STATUSES[inv.status] || INVOICE_STATUSES.pending);
                        return (
                          <tr key={inv._id} className="hover:bg-primary-50 transition-colors">
                            <td className="px-4 py-2.5 text-right whitespace-nowrap border-l border-neutral-100">
                              <Link to={`/sales/invoices/${inv._id}`} className="font-mono text-xs text-primary-800 font-bold hover:underline">
                                {inv.invoiceNumber}
                              </Link>
                            </td>
                            <td className="px-4 py-2.5 text-right text-xs whitespace-nowrap border-l border-neutral-100" title={inv.pharmacyName}>
                              {inv.pharmacyName}
                            </td>
                            <td className="px-4 py-2.5 text-center text-xs whitespace-nowrap border-l border-neutral-100" dir="ltr">
                              {formatDate(inv.invoiceDate)}
                            </td>
                            <td className="px-4 py-2.5 text-center numeric text-xs font-bold whitespace-nowrap border-l border-neutral-100" dir="ltr">
                              {formatCurrency(inv.total, false)}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-center numeric text-xs whitespace-nowrap border-l border-neutral-100 ${inv.remainingAmount > 0 ? 'text-danger-700 font-bold' : 'text-neutral-400'
                                }`}
                              dir="ltr"
                            >
                              {formatCurrency(inv.remainingAmount, false)}
                            </td>
                            <td className="px-4 py-2.5 text-center whitespace-nowrap">
                              <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        );
      })()}

      {/* Tab: Transactions — بدون تغيير */}
      {tab === 'transactions' && (
        <div className="space-y-3">
          {canEdit && (
            <div className="flex justify-end">
              {!isAddingTransaction && (
                <Button variant="primary" icon={Plus} onClick={() => setIsAddingTransaction(true)}>
                  إضافة حركة
                </Button>
              )}
            </div>
          )}

          {isAddingTransaction && (
            <TransactionForm
              repId={id}
              onSubmit={async (payload) => {
                await salesRepsAPI.createRepTransaction(id, payload);
                toast.success('تم إنشاء الحركة');
                setIsAddingTransaction(false);
                load();
              }}
              onCancel={() => setIsAddingTransaction(false)}
            />
          )}

          <Card noPadding>
            {recentTransactions.length === 0 ? (
              <p className="text-center py-10 text-neutral-500 text-sm">لا توجد حركات بعد</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-neutral-50 border-b border-neutral-200">
                    <tr>
                      <th className="px-3 py-2 text-right text-xs font-bold">#</th>
                      <th className="px-3 py-2 text-right text-xs font-bold">التاريخ</th>
                      <th className="px-3 py-2 text-right text-xs font-bold">النوع</th>
                      <th className="px-3 py-2 text-right text-xs font-bold">الوصف</th>
                      <th className="px-3 py-2 text-center text-xs font-bold">المبلغ</th>
                      <th className="px-3 py-2 text-center text-xs font-bold">الحالة</th>
                      {canEdit && <th className="px-3 py-2 text-center text-xs font-bold">إجراءات</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {recentTransactions.map((tx) => {
                      const st = TX_STATUSES[tx.status] || TX_STATUSES.pending;
                      const typeLabel = TX_TYPES.find((t) => t.value === tx.type)?.label || tx.type;
                      const isCredit = tx.direction === 'credit';
                      return (
                        <tr key={tx._id} className="hover:bg-neutral-50">
                          <td className="px-3 py-2 text-xs font-mono text-neutral-500">{tx.transactionNumber}</td>
                          <td className="px-3 py-2 text-xs">{formatDate(tx.transactionDate)}</td>
                          <td className="px-3 py-2 text-xs">{typeLabel}</td>
                          <td className="px-3 py-2 text-xs truncate max-w-[200px]" title={tx.description}>{tx.description}</td>
                          <td className={`px-3 py-2 text-center numeric text-xs font-bold ${isCredit ? 'text-success-700' : 'text-danger-700'}`} dir="ltr">
                            {isCredit ? '+' : '−'}{formatCurrency(tx.amount, false)}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                          </td>
                          {canEdit && (
                            <td className="px-3 py-2 text-center">
                              <div className="flex items-center justify-center gap-1">
                                {tx.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!confirm('اعتماد الحركة؟')) return;
                                      try {
                                        await salesRepsAPI.approveRepTransaction(id, tx._id);
                                        toast.success('تم الاعتماد');
                                        load();
                                      } catch (e) { toast.error(e?.error?.message || 'فشل'); }
                                    }}
                                    className="p-1 text-success-700 hover:bg-success-50 rounded"
                                    title="اعتماد"
                                  >
                                    <CheckCircle2 size={14} />
                                  </button>
                                )}
                                {tx.status === 'approved' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!confirm('دفع الحركة؟')) return;
                                      try {
                                        await salesRepsAPI.payRepTransaction(id, tx._id, { paymentMethod: 'cash', cashFundId: null });
                                        toast.success('تم الدفع');
                                        load();
                                      } catch (e) { toast.error(e?.error?.message || 'فشل'); }
                                    }}
                                    className="p-1 text-info-700 hover:bg-info-50 rounded"
                                    title="دفع"
                                  >
                                    <Send size={14} />
                                  </button>
                                )}
                                {['pending', 'approved'].includes(tx.status) && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const reason = prompt('سبب الإلغاء:');
                                      if (!reason) return;
                                      try {
                                        await salesRepsAPI.cancelRepTransaction(id, tx._id, { cancelReason: reason });
                                        toast.success('تم الإلغاء');
                                        load();
                                      } catch (e) { toast.error(e?.error?.message || 'فشل'); }
                                    }}
                                    className="p-1 text-danger-700 hover:bg-danger-50 rounded"
                                    title="إلغاء"
                                  >
                                    <Ban size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Tab: Commission — بدون تغيير */}
      {tab === 'commission' && (
        <div className="space-y-3">
          {isEditingCommission ? (
            <CommissionForm
              commission={commission}
              onSave={async (payload) => {
                await salesRepsAPI.upsertCommission(id, payload);
                toast.success('تم حفظ إعدادات العمولة');
                setIsEditingCommission(false);
                load();
              }}
              onCancel={() => setIsEditingCommission(false)}
            />
          ) : (
            <Card
              title="إعدادات العمولة"
              actions={canEdit && (
                <Button variant="outline" size="sm" onClick={() => setIsEditingCommission(true)}>
                  تعديل
                </Button>
              )}
            >
              {commission ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field label="أساس الحساب" value={
                    commission.basedOn === 'subtotal' ? 'إجمالي الفاتورة' :
                      commission.basedOn === 'margin' ? 'هامش الربح' :
                        'المُحصَّل فعلياً'
                  } />
                  <Field label="نوع العمولة" value={commission.baseCommission === 'percentage' ? 'نسبة مئوية' : 'مبلغ ثابت'} />
                  <Field label="القيمة" value={`${commission.baseRate}${commission.baseCommission === 'percentage' ? '%' : ' SDG'}`} />
                  <Field label="حافز التحصيل المتأخر" value={commission.collectIncentivePercent != null ? `${commission.collectIncentivePercent}%` : '— (من الإعدادات العامة)'} />
                  {commission.tiers?.length > 0 && (
                    <div className="md:col-span-2">
                      <p className="text-xs text-neutral-600 mb-1">شرائح البونص</p>
                      <div className="flex flex-wrap gap-2">
                        {commission.tiers.map((t, i) => (
                          <span key={i} className="text-xs px-2 py-1 rounded bg-neutral-100 border border-neutral-200">
                            {formatNumber(t.minSales)}–{formatNumber(t.maxSales)} → {t.bonusRate}%
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-sm text-neutral-500 mb-3">لا توجد إعدادات عمولة</p>
                  {canEdit && (
                    <Button variant="primary" size="sm" icon={Plus} onClick={() => setIsEditingCommission(true)}>
                      إعداد العمولة
                    </Button>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Field helper ─── */
function Field({ label, value }) {
  return (
    <div>
      <p className="text-xs text-neutral-500 mb-0.5">{label}</p>
      <p className="text-sm font-medium text-neutral-900">{value}</p>
    </div>
  );
}

/* ─── TargetForm (inline) ─── */
function TargetForm({ target, onSave, onCancel }) {
  const [amount, setAmount] = useState(target?.targetAmount || 0);
  const [bonus, setBonus] = useState(target?.bonusPercent || 0);
  const [notes, setNotes] = useState(target?.notes || '');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        targetAmount: Number(amount) || 0,
        bonusPercent: Number(bonus) || 0,
        notes,
      });
    } catch (err) {
      alert(err?.error?.message || 'فشل');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="block">
          <span className="text-xs text-neutral-600 mb-1 block">الهدف (SDG)</span>
          <input
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm"
            required
          />
        </label>
        <label className="block">
          <span className="text-xs text-neutral-600 mb-1 block">بونص الإنجاز (%)</span>
          <input
            type="number"
            min="0"
            max="100"
            value={bonus}
            onChange={(e) => setBonus(e.target.value)}
            className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-xs text-neutral-600 mb-1 block">ملاحظات</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm"
          />
        </label>
      </div>
      <div className="flex gap-2 justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} icon={X}>إلغاء</Button>
        <Button type="submit" variant="primary" icon={Save} loading={saving}>حفظ</Button>
      </div>
    </form>
  );
}

/* ─── CommissionForm (inline) ─── */
function CommissionForm({ commission, onSave, onCancel }) {
  const [basedOn, setBasedOn] = useState(commission?.basedOn || 'collected');
  const [baseCommission, setBaseCommission] = useState(commission?.baseCommission || 'percentage');
  const [baseRate, setBaseRate] = useState(commission?.baseRate || 2);
  const [incentive, setIncentive] = useState(commission?.collectIncentivePercent ?? '');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        basedOn,
        baseCommission,
        baseRate: Number(baseRate) || 0,
        collectIncentivePercent: incentive === '' ? null : Number(incentive),
        tiers: commission?.tiers || [],
      });
    } catch (err) {
      alert(err?.error?.message || 'فشل');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="إعدادات العمولة (تعديل)">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">أساس الحساب</span>
            <select value={basedOn} onChange={(e) => setBasedOn(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
              <option value="collected">المُحصَّل فعلياً (موصى به)</option>
              <option value="subtotal">إجمالي الفاتورة</option>
              <option value="margin">هامش الربح</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">نوع العمولة</span>
            <select value={baseCommission} onChange={(e) => setBaseCommission(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
              <option value="percentage">نسبة مئوية</option>
              <option value="fixed">مبلغ ثابت لكل فاتورة</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">القيمة ({baseCommission === 'percentage' ? '%' : 'SDG'})</span>
            <input type="number" min="0" step="0.01" value={baseRate} onChange={(e) => setBaseRate(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">حافز التحصيل المتأخر (%)</span>
            <input type="number" min="0" max="100" step="0.1" value={incentive} onChange={(e) => setIncentive(e.target.value)} placeholder="اتركه فارغاً للافتراضي" className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm" />
          </label>
        </div>
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="ghost" onClick={onCancel} icon={X}>إلغاء</Button>
          <Button type="submit" variant="primary" icon={Save} loading={saving}>حفظ</Button>
        </div>
      </form>
    </Card>
  );
}

/* ─── TransactionForm (inline) ─── */
function TransactionForm({ repId, onSubmit, onCancel }) {
  const [type, setType] = useState('advance');
  const [direction, setDirection] = useState('debit');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      alert('أدخل مبلغاً صحيحاً');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        type,
        direction,
        amount: Number(amount),
        description,
        reason,
      });
    } catch (err) {
      alert(err?.error?.message || 'فشل');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="إضافة حركة جديدة">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">النوع</span>
            <select value={type} onChange={(e) => setType(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
              {TX_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">الاتجاه</span>
            <select value={direction} onChange={(e) => setDirection(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
              <option value="credit">له (يُزاد رصيده)</option>
              <option value="debit">عليه (يُخصم من رصيده)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">المبلغ (SDG)</span>
            <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm" required />
          </label>
          <label className="block">
            <span className="text-xs text-neutral-600 mb-1 block">الوصف</span>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm" required />
          </label>
          <label className="block md:col-span-2">
            <span className="text-xs text-neutral-600 mb-1 block">السبب (اختياري)</span>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm" />
          </label>
        </div>
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="ghost" onClick={onCancel} icon={X}>إلغاء</Button>
          <Button type="submit" variant="primary" icon={Save} loading={saving}>حفظ</Button>
        </div>
      </form>
    </Card>
  );
}