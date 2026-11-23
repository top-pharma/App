/**
 * @file PayInstallmentModal.jsx
 * @description Modal لتسجيل دفعة على قسط محدد — #3.
 *
 * ✅ جديد (2026-11-23):
 * - يستقبل installment + invoiceId + onSuccess.
 * - نموذج: amount (افتراضي = remainingAmount), paymentMethod, cashFundId, notes.
 * - يستخدم CashSelector (موجود) لاختيار الصندوق/البنك.
 * - Validation: amount > 0 && amount <= remainingAmount.
 */

import { useEffect, useState } from 'react';
import { Banknote, AlertCircle } from 'lucide-react';

import Modal from '../UI/Modal.jsx';
import Button from '../UI/Button.jsx';
import Input from '../UI/Input.jsx';
import Select from '../UI/Select.jsx';
import CashSelector from '../Finance/CashSelector.jsx';

import { formatCurrency, formatDate } from '../../utils/formatters.js';

/**
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {Function} props.onClose
 * @param {Object} props.installment — { invoiceId, invoiceNumber, pharmacy, installment }
 * @param {boolean} [props.paying]
 * @param {Function} props.onSubmit — async (payload) => { success, error }
 */
export default function PayInstallmentModal({ isOpen, onClose, installment, paying = false, onSubmit }) {
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [cashFundId, setCashFundId] = useState('');
  const [notes, setNotes] = useState('');
  const [localError, setLocalError] = useState('');

  // إعادة تعيين عند فتح Modal جديد
  useEffect(() => {
    if (isOpen && installment) {
      const remaining = installment.installment?.remainingAmount || 0;
      setAmount(String(remaining.toFixed(2)));
      setPaymentMethod('cash');
      setCashFundId('');
      setNotes('');
      setLocalError('');
    }
  }, [isOpen, installment]);

  if (!isOpen || !installment) return null;

  const inst = installment.installment;
  const remaining = inst?.remainingAmount || 0;

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    setLocalError('');

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setLocalError('أدخل مبلغاً صحيحاً أكبر من صفر.');
      return;
    }
    if (numAmount > remaining + 0.01) {
      setLocalError(`المبلغ يتجاوز المتبقي (${formatCurrency(remaining)}).`);
      return;
    }
    if (paymentMethod === 'cash' && !cashFundId) {
      setLocalError('اختر الصندوق النقدي.');
      return;
    }

    const result = await onSubmit({
      amount: numAmount,
      paymentMethod,
      cashFundId: paymentMethod === 'cash' ? cashFundId : null,
      bankAccountId: null,
      notes: notes.trim(),
    });

    if (result?.success) {
      onClose?.();
    } else if (result?.error) {
      setLocalError(result.error);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`تحصيل قسط — ${installment.invoiceNumber}`}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={paying}>إلغاء</Button>
          <Button variant="primary" onClick={handleSubmit} loading={paying} icon={Banknote}>
            تسجيل الدفعة
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* معلومات القسط */}
        <div className="bg-neutral-50 border border-neutral-200 rounded-md p-3 space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-neutral-600">الصيدلية:</span>
            <span className="font-medium">{installment.pharmacy?.name || '—'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-600">المندوب:</span>
            <span className="font-medium">{installment.salesRep?.name || '—'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-600">رقم القسط:</span>
            <span className="font-bold">{inst.index}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-600">تاريخ الاستحقاق:</span>
            <span className="font-medium">{formatDate(inst.dueDate)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-600">مبلغ القسط:</span>
            <span className="numeric">{formatCurrency(inst.amount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-600">المدفوع سابقاً:</span>
            <span className="numeric text-success-700">{formatCurrency(inst.paidAmount || 0)}</span>
          </div>
          <div className="flex justify-between border-t border-neutral-200 pt-1">
            <span className="text-neutral-700 font-bold">المتبقي:</span>
            <span className="numeric font-bold text-danger-700">{formatCurrency(remaining)}</span>
          </div>
          {inst.isOverdue && (
            <div className="text-xs text-danger-700 bg-danger-50 rounded p-1.5 mt-1 flex items-center gap-1">
              <AlertCircle size={12} /> متأخر {Math.abs(inst.daysUntilDue)} يوم
            </div>
          )}
        </div>

        {/* المبلغ */}
        <Input
          label="المبلغ *"
          type="number"
          min="0.01"
          step="0.01"
          max={remaining}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />

        {/* طريقة الدفع */}
        <Select
          label="طريقة الدفع *"
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value)}
          options={[
            { value: 'cash', label: 'نقدي (صندوق)' },
            { value: 'bank', label: 'تحويل بنكي' },
          ]}
          required
        />

        {/* الصندوق (إذا نقدي) */}
        {paymentMethod === 'cash' && (
          <CashSelector
            method="cash"
            value={cashFundId}
            onChange={setCashFundId}
            required
            showBalance
            label="الصندوق المستلم *"
          />
        )}

        {/* ملاحظات */}
        <div>
          <label className="block mb-1.5 text-sm font-medium text-neutral-700">ملاحظات (اختياري)</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200"
            rows={2}
            maxLength={500}
          />
        </div>

        {/* خطأ محلي */}
        {localError && (
          <div className="bg-danger-50 border border-danger-200 rounded-md p-2 text-sm text-danger-800 flex items-start gap-2">
            <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
            <span>{localError}</span>
          </div>
        )}
      </form>
    </Modal>
  );
}