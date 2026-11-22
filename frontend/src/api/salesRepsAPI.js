/**
 * @file salesRepsAPI.js
 * @description
 * API client للمناديب — v11.0 (2026-11-21).
 *
 * 6 دوال فقط (بدل 14).
 */

import axiosInstance from './axiosInstance.js';
import { withId } from './_helpers.js';

/* ═══════════════════════════════════════════════════════════════
 * 1) القائمة
 * ═══════════════════════════════════════════════════════════════ */

/**
 * قائمة المناديب مع إحصائياتهم في فترة.
 * @param {{period?: string, from?: string, to?: string}} params
 * @returns {Promise<Array>}
 */
export async function listReps(params = {}) {
  const { data } = await axiosInstance.get('/sales-reps', { params });
  return Array.isArray(data.data) ? data.data : [];
}

/* ═══════════════════════════════════════════════════════════════
 * 2) صفحة مندوب واحد
 * ═══════════════════════════════════════════════════════════════ */

/**
 * كل بيانات مندوب: stats + balance + statement + commission + target
 * + recentInvoices + recentTransactions
 * @param {string} repId
 * @param {{period?: string}} params
 * @returns {Promise<object>}
 */
export async function getRepFull(repId, params = {}) {
  const { data } = await axiosInstance.get(`/sales-reps/${repId}/full`, { params });
  return data.data;
}

/* ═══════════════════════════════════════════════════════════════
 * 3) إعدادات
 * ═══════════════════════════════════════════════════════════════ */

/**
 * إنشاء/تحديث إعدادات العمولة.
 */
export async function upsertCommission(repId, payload) {
  const { data } = await axiosInstance.patch(`/sales-reps/${repId}/commission`, payload);
  return withId(data.data);
}

/**
 * إنشاء/تحديث الهدف الشهري.
 */
export async function upsertTarget(repId, payload) {
  const { data } = await axiosInstance.patch(`/sales-reps/${repId}/target`, payload);
  return withId(data.data);
}

/* ═══════════════════════════════════════════════════════════════
 * 4) الحركات
 * ═══════════════════════════════════════════════════════════════ */

export async function createRepTransaction(repId, payload) {
  const { data } = await axiosInstance.post(`/sales-reps/${repId}/transactions`, payload);
  return withId(data.data);
}

export async function approveRepTransaction(repId, txId, payload = {}) {
  const { data } = await axiosInstance.post(
    `/sales-reps/${repId}/transactions/${txId}/approve`,
    payload
  );
  return withId(data.data);
}

export async function payRepTransaction(repId, txId, payload = {}) {
  const { data } = await axiosInstance.post(
    `/sales-reps/${repId}/transactions/${txId}/pay`,
    payload
  );
  return withId(data.data);
}

export async function cancelRepTransaction(repId, txId, payload = {}) {
  const { data } = await axiosInstance.post(
    `/sales-reps/${repId}/transactions/${txId}/cancel`,
    payload
  );
  return withId(data.data);
}

/* ═══════════════════════════════════════════════════════════════
 * 5) كشف حساب (للطباعة)
 * ═══════════════════════════════════════════════════════════════ */

export async function getRepStatement(repId, params = {}) {
  const { data } = await axiosInstance.get(`/sales-reps/${repId}/statement`, { params });
  return data.data;
}

/* ═══════════════════════════════════════════════════════════════
 * تصدير
 * ═══════════════════════════════════════════════════════════════ */

export default {
  listReps,
  getRepFull,
  upsertCommission,
  upsertTarget,
  createRepTransaction,
  approveRepTransaction,
  payRepTransaction,
  cancelRepTransaction,
  getRepStatement,
};