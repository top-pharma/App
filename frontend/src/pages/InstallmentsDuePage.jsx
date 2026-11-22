/**
 * @file InstallmentsDuePage.jsx
 * @description
 * صفحة الأقساط المستحقة (عبر كل الفواتير) — #3.
 *
 * ✅ جديد (2026-11-18).
 *
 * المسار: /installments/due
 * الميزات:
 * - قائمة كل الأقساط غير المدفوعة (من كل الفواتير)
 * - فلتر: الحالة (الكل/معلق/متأخر/قريب) + مندوب + صيدلية
 * - عرض: تاريخ الاستحقاق، المبلغ المتبقي، الأيام، الفاتورة، الصيدلية، المندوب
 * - زر "دفع" لكل قسط → modal الدفع السريع
 * - إحصائيات علوية
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock, AlertCircle, CheckCircle2, Clock, Wallet, Search,
  RefreshCw, Banknote, Filter, X,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as installmentsAPI from '../api/installmentsAPI.js';
import * as usersAPI from '../api/usersAPI.js';
import * as customersAPI from '../api/customersAPI.js';
import * as invoicesAPI from '../api/invoicesAPI.js';
import * as cashFundsAPI from '../api/cashFundsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Loading from '../components/UI/Loading.jsx';
import Modal from '../components/UI/Modal.jsx';
import Input from '../components/UI/Input.jsx';

import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';

const STATUS_OPTIONS = [
  { value: 'all', label: 'الكل' },
  { value: 'overdue', label: 'متأخرة' },
  { value: 'dueSoon', label: 'قريبة (7 أيام)' },
  { value: 'pending', label: 'معلقة' },
];

export default function InstallmentsDuePage() {
  const { isAdmin, isAccountant } = useAuth();
  const toast = useToast();

  // State
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [salesRepFilter, setSalesRepFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Dropdowns
  const [salesReps, setSalesReps] = useState([]);
  const [customers, setCustomers] = useState([]);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payTarget, setPayTarget] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payFundId, setPayFundId] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payProcessing, setPayProcessing] = useState(false);
  const [cashFunds, setCashFunds] = useState([]);

  // Load
  const load = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const data = await installmentsAPI.getAllDueInstallments({
        status: statusFilter,
        salesRep: salesRepFilter || undefined,
        pharmacy: customerFilter || undefined,
      });
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل الأقساط.';
      setError(msg);
      if (!silent) toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [statusFilter, salesRepFilter, customerFilter, toast]);

  useEffect(() => { load(); }, [load]);

  // Load dropdowns
  useEffect(() => {
    (async () => {
      try {
        const [reps, custs, funds] = await Promise.all([
          usersAPI.listSalesReps(),
          customersAPI.listCustomers({ limit: 200, isActive: true }),
          cashFundsAPI.getCashFunds({ limit: 50 }),
        ]);
        setSalesReps(Array.isArray(reps) ? reps : []);
        setCustomers(custs?.items || []);
        setCashFunds(funds?.items || []);
      } catch { /* ignore */ }
    })();
  }, []);

  // Filter client-side search
  const filteredItems = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.trim().toLowerCase();
    return items.filter((it) =>
      (it.invoiceNumber || '').toLowerCase().includes(q) ||
      (it.pharmacy?.name || '').toLowerCase().includes(q) ||
      (it.salesRep?.name || '').toLowerCase().includes(q)
    );
  }, [items, search]);

  // Stats
  const stats = useMemo(() => {
    const now = Date.now();
    return filteredItems.reduce((acc, it) => {
      acc.total += it.installment.remainingAmount;
      acc.count += 1;
      if (it.installment.isOverdue) {
        acc.overdue += it.installment.remainingAmount;
        acc.overdueCount += 1;
      }
      if (!it.installment.isOverdue && it.installment.daysUntilDue <= 7) {
        acc.dueSoon += it.installment.remainingAmount;
        acc.dueSoonCount += 1;
      }
      return acc;
    }, { total: 0, count: 0, overdue: 0, overdueCount: 0, dueSoon: 0, dueSoonCount: 0 });
  }, [filteredItems]);

  // Payment handler
  const openPayModal = (item) => {
    setPayTarget(item);
    setPayAmount(String(item.installment.remainingAmount));
    setPayMethod('cash');
    setPayFundId(cashFunds.find((f) => f.isDefault)?.id || '');
    setPayNotes('');
    setPayModalOpen(true);
  };

  const handlePay = async () => {
    const amount = Number(payAmount);
    if (!amount || amount <= 0) { toast.error('أدخل مبلغاً صحيحاً.'); return; }
    if (amount > payTarget.installment.remainingAmount + 0.01) {
      toast.error('المبلغ يتجاوز المتبقي.'); return;
    }
    if (payMethod === 'cash' && !payFundId) { toast.error('اختر الصندوق.'); return; }

    setPayProcessing(true);
    try {
      await installmentsAPI.payInstallment(payTarget.invoiceId, payTarget.installment.index, {
        amount,
        paymentMethod: payMethod,
        cashFundId: payMethod === 'cash' ? payFundId : null,
        notes: payNotes,
      });
      toast.success('تم تسجيل الدفعة.');
      setPayModalOpen(false);
      load({ silent: true });
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الدفع.');
    } finally {
      setPayProcessing(false);
    }
  };

  // Render
  if (loading && items.length === 0) {
    return <Loading text="جاري تحميل الأقساط..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <CalendarClock size={26} className="text-primary-700" />
            الأقساط المستحقة
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            كل الأقساط غير المدفوعة من كل الفواتير
          </p>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={() => load({ silent: true })} loading={refreshing}>
          تحديث
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white rounded-lg border border-neutral-200 p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary-50 text-primary-700 flex items-center justify-center">
              <Wallet size={20} />
            </div>
            <div>
              <p className="text-xs text-neutral-500">إجمالي المتبقي</p>
              <p className="text-xl font-bold numeric">{formatNumber(stats.count)} قسط</p>
              <p className="text-xs text-neutral-600 numeric">{formatCurrency(stats.total, false)}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-lg border border-danger-200 p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-danger-50 text-danger-700 flex items-center justify-center">
              <AlertCircle size={20} />
            </div>
            <div>
              <p className="text-xs text-neutral-500">متأخرة</p>
              <p className="text-xl font-bold numeric text-danger-700">{formatNumber(stats.overdueCount)}</p>
              <p className="text-xs text-danger-600 numeric">{formatCurrency(stats.overdue, false)}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-lg border border-warning-200 p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-warning-50 text-warning-700 flex items-center justify-center">
              <Clock size={20} />
            </div>
            <div>
              <p className="text-xs text-neutral-500">قريبة (7 أيام)</p>
              <p className="text-xl font-bold numeric text-warning-700">{formatNumber(stats.dueSoonCount)}</p>
              <p className="text-xs text-warning-600 numeric">{formatCurrency(stats.dueSoon, false)}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-lg border border-neutral-200 p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-info-50 text-info-700 flex items-center justify-center">
              <CheckCircle2 size={20} />
            </div>
            <div>
              <p className="text-xs text-neutral-500">إجمالي الأقساط</p>
              <p className="text-xl font-bold numeric">{formatNumber(filteredItems.length)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card noPadding>
        <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث برقم الفاتورة/الصيدلية/المندوب..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm"
          >
            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select
            value={salesRepFilter}
            onChange={(e) => setSalesRepFilter(e.target.value)}
            className="px-3 py-2 rounded-md border border-neutral-300 text-sm"
          >
            <option value="">كل المناديب</option>
            {salesReps.map((r) => <option key={r.id || r._id} value={r.id || r._id}>{r.name}</option>)}
          </select>
        </div>
      </Card>

      {/* Table */}
      <Card noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-3 py-3 text-right text-xs font-bold">الفاتورة</th>
                <th className="px-3 py-3 text-right text-xs font-bold">الصيدلية</th>
                <th className="px-3 py-3 text-right text-xs font-bold">المندوب</th>
                <th className="px-3 py-3 text-center text-xs font-bold">القسط</th>
                <th className="px-3 py-3 text-center text-xs font-bold">الاستحقاق</th>
                <th className="px-3 py-3 text-left text-xs font-bold">المتبقي</th>
                <th className="px-3 py-3 text-center text-xs font-bold">الأيام</th>
                <th className="px-3 py-3 text-center text-xs font-bold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-12 text-center text-neutral-500">
                    لا توجد أقساط مطابقة
                  </td>
                </tr>
              )}
              {filteredItems.map((it) => (
                <tr key={`${it.invoiceId}-${it.installment.index}`} className={it.installment.isOverdue ? 'bg-danger-50/30' : 'hover:bg-neutral-50'}>
                  <td className="px-3 py-2">
                    <Link to={`/sales/invoices/${it.invoiceId}`} className="font-mono text-xs text-primary-800 font-bold hover:underline">
                      {it.invoiceNumber}
                    </Link>
                    <p className="text-[10px] text-neutral-500 mt-0.5">
                      إجمالي: {formatCurrency(it.invoiceTotal, false)}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-xs">{it.pharmacy?.name || '—'}</td>
                  <td className="px-3 py-2 text-xs">{it.salesRep?.name || '—'}</td>
                  <td className="px-3 py-2 text-center text-xs font-bold">
                    {it.installment.index} / {it.installment.amount.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-center text-xs">{formatDate(it.installment.dueDate)}</td>
                  <td className="px-3 py-2 text-left numeric text-sm font-bold text-danger-700">
                    {formatCurrency(it.installment.remainingAmount, false)}
                  </td>
                  <td className="px-3 py-2 text-center text-xs">
                    {it.installment.isOverdue ? (
                      <span className="text-danger-700 font-bold">متأخر {Math.abs(it.installment.daysUntilDue)}</span>
                    ) : it.installment.daysUntilDue <= 7 ? (
                      <span className="text-warning-700 font-bold">{it.installment.daysUntilDue}</span>
                    ) : (
                      <span className="text-neutral-600">{it.installment.daysUntilDue}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {(isAdmin || isAccountant) && (
                      <Button variant="ghost" size="sm" icon={Banknote} onClick={() => openPayModal(it)}>
                        دفع
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Payment Modal */}
      <Modal
        isOpen={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={payTarget ? `دفع قسط ${payTarget.installment.index} — ${payTarget.invoiceNumber}` : 'دفع قسط'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPayModalOpen(false)} disabled={payProcessing}>إلغاء</Button>
            <Button variant="primary" onClick={handlePay} loading={payProcessing}>تسجيل الدفعة</Button>
          </>
        }
      >
        {payTarget && (
          <div className="space-y-4">
            <div className="bg-neutral-50 rounded p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-neutral-600">الصيدلية:</span>
                <span className="font-bold">{payTarget.pharmacy?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-600">تاريخ الاستحقاق:</span>
                <span>{formatDate(payTarget.installment.dueDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-600">المتبقي:</span>
                <span className="font-bold numeric text-danger-700">
                  {formatCurrency(payTarget.installment.remainingAmount)}
                </span>
              </div>
            </div>

            <Input
              label="المبلغ *"
              type="number"
              min="0"
              step="0.01"
              max={payTarget.installment.remainingAmount}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
            />

            <div>
              <label className="block mb-1 text-sm font-medium">طريقة الدفع</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
              >
                <option value="cash">نقدي (صندوق)</option>
                <option value="bank">تحويل بنكي</option>
              </select>
            </div>

            {payMethod === 'cash' && (
              <div>
                <label className="block mb-1 text-sm font-medium">الصندوق *</label>
                <select
                  value={payFundId}
                  onChange={(e) => setPayFundId(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
                >
                  <option value="">— اختر —</option>
                  {cashFunds.map((f) => (
                    <option key={f.id || f._id} value={f.id || f._id}>{f.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block mb-1 text-sm font-medium">ملاحظات (اختياري)</label>
              <textarea
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
                maxLength={500}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}