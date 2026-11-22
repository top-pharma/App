/**
 * @file SalesRepDetailPage.jsx
 * @description
 * صفحة مندوب واحد — v11.0 (2026-11-21).
 *
 * 3 تبويبات بمحتوى فعلي:
 * 1. المبيعات    — فواتير المندوب (20 الأخيرة)
 * 2. الحركات     — سجل الحركات + إنشاء جديدة + approve/pay/cancel
 * 3. العمولة     — إعدادات العمولة (inline form)
 *
 * الهدف الشهري: بطاقة أعلى التبويبات (inline form).
 */

import { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowRight, Mail, Phone, Target, Wallet, TrendingUp, FileText,
  Plus, X, AlertCircle, RefreshCw, Printer, CheckCircle2, Send,
  Ban, Save,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as salesRepsAPI from '../api/salesRepsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Loading from '../components/UI/Loading.jsx';
import { formatCurrency, formatNumber, formatDate } from '../utils/formatters.js';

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

/* ─── KPI Box ─── */
function KPIBox({ icon: Icon, label, value, subValue, color = 'primary' }) {
  const colorMap = {
    primary: 'bg-primary-50 text-primary-700 border-primary-200',
    success: 'bg-success-50 text-success-700 border-success-200',
    warning: 'bg-warning-50 text-warning-700 border-warning-200',
    danger: 'bg-danger-50 text-danger-700 border-danger-200',
  };
  return (
    <div className={`bg-white rounded-lg border-l-4 ${colorMap[color]} border-r border-t border-b border-neutral-200 p-3`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-neutral-500 mb-1 truncate">{label}</p>
          <p className="text-lg font-bold text-neutral-900 numeric truncate">{value}</p>
          {subValue && (
            <p className="text-[10px] text-neutral-500 mt-1.5 pt-1.5 border-t border-neutral-100 truncate numeric">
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

  const canEdit = isAdmin || isAccountant;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await salesRepsAPI.getRepFull(id, { period: 'month' });
      setData(result);
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل بيانات المندوب.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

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
        <div className="flex items-center gap-2">
          <Button variant="outline" icon={RefreshCw} onClick={load} loading={loading}>تحديث</Button>
        </div>
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPIBox icon={TrendingUp} label="مبيعات الشهر" value={formatCurrency(stats?.totalSales || 0, false)} subValue={`${formatNumber(stats?.invoicesCount || 0)} فاتورة`} color="primary" />
        <KPIBox icon={CheckCircle2} label="المُحصَّل" value={formatCurrency(stats?.collected || 0, false)} subValue={`${collectPercent}% تحصيل`} color="success" />
        <KPIBox icon={Wallet} label="عمولة معلقة" value={formatCurrency(pendingCommissions, false)} subValue={`إجمالي: ${formatCurrency(stats?.commissions || 0, false)}`} color="warning" />
        <KPIBox icon={Target} label="صافي الرصيد" value={formatCurrency(netBalance, false)} subValue={netBalance >= 0 ? 'له' : 'عليه'} color={netBalance >= 0 ? 'primary' : 'danger'} />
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
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  isActive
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
      {tab === 'sales' && (
        <Card noPadding>
          {recentInvoices.length === 0 ? (
            <p className="text-center py-10 text-neutral-500 text-sm">لا توجد فواتير في هذه الفترة</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-neutral-50 border-b border-neutral-200">
                  <tr>
                    <th className="px-3 py-2 text-right text-xs font-bold">الفاتورة</th>
                    <th className="px-3 py-2 text-right text-xs font-bold">الصيدلية</th>
                    <th className="px-3 py-2 text-center text-xs font-bold">التاريخ</th>
                    <th className="px-3 py-2 text-left text-xs font-bold">الإجمالي</th>
                    <th className="px-3 py-2 text-left text-xs font-bold">المتبقي</th>
                    <th className="px-3 py-2 text-center text-xs font-bold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {recentInvoices.map((inv) => {
                    const st = INVOICE_STATUSES[inv.status] || INVOICE_STATUSES.pending;
                    return (
                      <tr key={inv._id} className="hover:bg-neutral-50">
                        <td className="px-3 py-2">
                          <Link to={`/sales/invoices/${inv._id}`} className="font-mono text-xs text-primary-800 font-bold hover:underline">
                            {inv.invoiceNumber}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-xs">{inv.pharmacyName}</td>
                        <td className="px-3 py-2 text-center text-xs">{formatDate(inv.invoiceDate)}</td>
                        <td className="px-3 py-2 text-left numeric text-xs font-bold">{formatCurrency(inv.total, false)}</td>
                        <td className={`px-3 py-2 text-left numeric text-xs ${inv.remainingAmount > 0 ? 'text-danger-700 font-bold' : 'text-neutral-400'}`}>
                          {formatCurrency(inv.remainingAmount, false)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Tab: Transactions */}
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
                      <th className="px-3 py-2 text-left text-xs font-bold">المبلغ</th>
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
                          <td className={`px-3 py-2 text-left numeric text-xs font-bold ${isCredit ? 'text-success-700' : 'text-danger-700'}`}>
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

      {/* Tab: Commission */}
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