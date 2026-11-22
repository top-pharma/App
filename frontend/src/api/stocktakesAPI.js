/**
 * @file stocktakesAPI.js
 * @description API client لجلسات الجرد — #2.
 *
 * ✅ جديد (2026-11-19).
 */

import axiosInstance from './axiosInstance.js';
import { normalizeListWithId, withId } from './_helpers.js';

export async function listStocktakes(params = {}) {
  const { data } = await axiosInstance.get('/stocktakes', { params });
  return normalizeListWithId(data);
}

export async function getStocktake(id) {
  const { data } = await axiosInstance.get(`/stocktakes/${id}`);
  return withId(data.data);
}

export async function createStocktake(payload) {
  const { data } = await axiosInstance.post('/stocktakes', payload);
  return withId(data.data);
}

export async function startStocktake(id) {
  const { data } = await axiosInstance.post(`/stocktakes/${id}/start`);
  return withId(data.data);
}

export async function updateItemCount(stocktakeId, itemIndex, payload) {
  const { data } = await axiosInstance.patch(
    `/stocktakes/${stocktakeId}/items/${itemIndex}`,
    payload
  );
  return withId(data.data);
}

export async function completeStocktake(id) {
  const { data } = await axiosInstance.post(`/stocktakes/${id}/complete`);
  return data.data;
}

export async function cancelStocktake(id, payload) {
  const { data } = await axiosInstance.post(`/stocktakes/${id}/cancel`, payload);
  return withId(data.data);
}

export default {
  listStocktakes,
  getStocktake,
  createStocktake,
  startStocktake,
  updateItemCount,
  completeStocktake,
  cancelStocktake,
};