/**
 * @file stockAdjustmentsAPI.js
 * @description API client لمستندات ضبط المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 */

import axiosInstance from './axiosInstance.js';
import { normalizeListWithId, withId } from './_helpers.js';

export async function listAdjustments(params = {}) {
  const { data } = await axiosInstance.get('/stock-adjustments', { params });
  return normalizeListWithId(data);
}

export async function getAdjustment(id) {
  const { data } = await axiosInstance.get(`/stock-adjustments/${id}`);
  return withId(data.data);
}

export async function createAdjustment(payload) {
  const { data } = await axiosInstance.post('/stock-adjustments', payload);
  return withId(data.data);
}

export async function submitAdjustment(id) {
  const { data } = await axiosInstance.post(`/stock-adjustments/${id}/submit`);
  return withId(data.data);
}

export async function approveAdjustment(id) {
  const { data } = await axiosInstance.post(`/stock-adjustments/${id}/approve`);
  return withId(data.data);
}

export async function rejectAdjustment(id, payload) {
  const { data } = await axiosInstance.post(`/stock-adjustments/${id}/reject`, payload);
  return withId(data.data);
}

export async function cancelAdjustment(id, payload) {
  const { data } = await axiosInstance.post(`/stock-adjustments/${id}/cancel`, payload);
  return withId(data.data);
}

export default {
  listAdjustments,
  getAdjustment,
  createAdjustment,
  submitAdjustment,
  approveAdjustment,
  rejectAdjustment,
  cancelAdjustment,
};