/**
 * @file customersAPI.js
 * @description دوال API للصيدليات.
 *
 * ✅ v10.25 (2026-12-05):
 * - إضافة getCustomerReturns (مرتجعات الصيدلية).
 * - إضافة deleteCustomerPermanent (حذف نهائي).
 */

import axiosInstance from './axiosInstance.js';
import { normalizeListWithId, withId } from './_helpers.js';

// ═══════════════════════════════════════════════
// 1. القراءة
// ═══════════════════════════════════════════════

export async function listCustomers(params = {}) {
  const { data } = await axiosInstance.get('/customers', { params });
  return normalizeListWithId(data);
}

export async function getCustomer(id) {
  const { data } = await axiosInstance.get(`/customers/${id}`);
  return withId(data.data);
}

export async function getCustomerInvoices(id, params = {}) {
  const { data } = await axiosInstance.get(`/customers/${id}/invoices`, { params });
  return data.data;
}

export async function getCustomerReturns(id, params = {}) {
  const { data } = await axiosInstance.get(`/customers/${id}/returns`, { params });
  return data.data;
}

export async function getCustomerBalance(id) {
  const { data } = await axiosInstance.get(`/customers/${id}/balance`);
  return data.data;
}

export async function getCustomerStatement(id) {
  const { data } = await axiosInstance.get(`/customers/${id}/statement`);
  return data.data;
}

// ═══════════════════════════════════════════════
// 2. الإنشاء
// ═══════════════════════════════════════════════

export async function createCustomer(payload) {
  const { data } = await axiosInstance.post('/customers', payload);
  return withId(data.data);
}

// ═══════════════════════════════════════════════
// 3. التعديل
// ═══════════════════════════════════════════════

export async function updateCustomer(id, payload) {
  const { data } = await axiosInstance.patch(`/customers/${id}`, payload);
  return withId(data.data);
}

export async function reactivateCustomer(id) {
  return updateCustomer(id, { isActive: true });
}

// ═══════════════════════════════════════════════
// 4. الحذف
// ═══════════════════════════════════════════════

export async function deleteCustomer(id) {
  const { data } = await axiosInstance.delete(`/customers/${id}`);
  return data.data;
}

export async function deleteCustomerPermanent(id) {
  const { data } = await axiosInstance.delete(`/customers/${id}/permanent`);
  return data.data;
}

export default {
  listCustomers,
  getCustomer,
  getCustomerInvoices,
  getCustomerReturns,
  getCustomerBalance,
  getCustomerStatement,
  createCustomer,
  updateCustomer,
  reactivateCustomer,
  deleteCustomer,
  deleteCustomerPermanent,
};