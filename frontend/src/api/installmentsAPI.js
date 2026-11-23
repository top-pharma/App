/**
 * @file installmentsAPI.js
 * @description
 * API client للأقساط — #3.
 *
 * ✅ جديد (2026-11-18).
 *
 * Endpoints:
 * - getInstallmentsDue(invoiceId) → { invoice, installments, summary }
 * - getAllDueInstallments(params) → list (لصفحة /installments/due)
 * - payInstallment(invoiceId, installmentIndex, payload) → registerPayment
 *
 * ملاحظة: payInstallment يستخدم invoicesAPI.registerPayment مباشرة
 *        (لأن endpoint الفعلي هو /invoices/:id/payments).
 */

import axiosInstance from './axiosInstance.js';

/**
 * الأقساط المستحقة لفاتورة محددة.
 * @param {string} invoiceId
 * @returns {Promise<{invoice, installments, summary}>}
 */
export async function getInstallmentsDue(invoiceId) {
  const { data } = await axiosInstance.get(`/invoices/${invoiceId}/installments-due`);
  return data.data;
}

/**
 * كل الأقساط المستحقة (عبر كل الفواتير) — للصفحة /installments/due.
 * ⚠️ يعمل عبر /invoices + فلتر + استخراج الأقساط client-side.
 *    هذا مقبول حالياً (data volume صغير). يمكن تحسينه بـ endpoint مخصص لاحقاً.
 *
 * @param {Object} params
 * @param {string} [params.status] — 'pending' | 'overdue' | 'dueSoon' | 'all'
 * @param {string} [params.salesRep] — فلتر مندوب
 * @param {string} [params.pharmacy] — فلتر صيدلية
 * @param {Date} [params.from]
 * @param {Date} [params.to]
 * @param {number} [params.page=1]
 * @param {number} [params.limit=50]
 * @returns {Promise<{items, pagination}>}
 */
export async function getAllDueInstallments(params = {}) {
  const {
    status = 'all',
    salesRep,
    pharmacy,
    from,
    to,
    page = 1,
    limit = 50,
  } = params;

  // جلب كل الفواتير بالأقساط
  const queryParams = {
    paymentType: 'installments',
    limit: 100,
    page,
  };
  if (salesRep) queryParams.salesRep = salesRep;
  if (pharmacy) queryParams.pharmacy = pharmacy;
  if (from) queryParams.dateFrom = from;
  if (to) queryParams.dateTo = to;

  const { data } = await axiosInstance.get('/invoices', { params: queryParams });
  const invoices = data.data || [];

  const now = new Date();
  const items = [];

  for (const inv of invoices) {
  if (inv.status === 'cancelled' || inv.status === 'draft') continue;
    if (!Array.isArray(inv.installments)) continue;

    for (const inst of inv.installments) {
      if (inst.status === 'paid') continue;

      const dueDate = new Date(inst.dueDate);
      const daysUntilDue = Math.ceil((dueDate.getTime() - now.getTime()) / 86400000);
      const isOverdue = daysUntilDue < 0;

      // فلترة حسب الحالة
      if (status === 'overdue' && !isOverdue) continue;
      if (status === 'dueSoon' && (isOverdue || daysUntilDue > 7)) continue;
      if (status === 'pending' && isOverdue) continue;

      items.push({
        invoiceId: inv._id,
        invoiceNumber: inv.invoiceNumber,
        invoiceStatus: inv.status,
        pharmacy: inv.pharmacy,
        salesRep: inv.salesRep,
        invoiceDate: inv.invoiceDate,
        invoiceTotal: inv.total,
        installment: {
          index: inst.index,
          dueDate: inst.dueDate,
          amount: inst.amount,
          paidAmount: inst.paidAmount,
          remainingAmount: Math.round((inst.amount - inst.paidAmount + Number.EPSILON) * 100) / 100,
          status: inst.status,
          daysUntilDue,
          isOverdue,
        },
      });
    }
  }

  // ترتيب: الأكثر تأخراً أولاً
  items.sort((a, b) => {
    if (a.installment.isOverdue !== b.installment.isOverdue) {
      return a.installment.isOverdue ? -1 : 1;
    }
    return a.installment.daysUntilDue - b.installment.daysUntilDue;
  });

  return {
    items,
    pagination: data.pagination || { page, limit, total: items.length, totalPages: 1 },
  };
}

/**
 * دفع قسط محدد — يُفوّض لـ invoicesAPI.registerPayment.
 * @param {string} invoiceId
 * @param {number} installmentIndex
 * @param {Object} payload — { amount, paymentMethod, cashFundId, notes }
 */
export async function payInstallment(invoiceId, installmentIndex, payload) {
  const { data } = await axiosInstance.post(`/invoices/${invoiceId}/payments`, {
    ...payload,
    installmentIndex,
  });
  return data.data;
}

export default {
  getInstallmentsDue,
  getAllDueInstallments,
  payInstallment,
};