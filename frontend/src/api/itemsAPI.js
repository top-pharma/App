/**
 * @file itemsAPI.js
 * @description دوال API للأصناف — Phase A.8.
 */

import axiosInstance from './axiosInstance.js';
import { normalizeListWithId, withId } from './_helpers.js';

export async function listItems(params = {}) {
  const { data } = await axiosInstance.get('/items', { params });
  return normalizeListWithId(data);
}

export async function lookupItems(params = {}) {
  const { data } = await axiosInstance.get('/items/lookup', { params });
  return data.data; // { items: [...], total }
}

export async function getItem(id) {
  const { data } = await axiosInstance.get(`/items/${id}`);
  return withId(data.data);
}

export async function getItemByBarcode(barcode) {
  const { data } = await axiosInstance.get(
    `/items/barcode/${encodeURIComponent(barcode)}`
  );
  return withId(data.data);
}

export async function createItem(payload) {
  const { data } = await axiosInstance.post('/items', payload);
  return withId(data.data);
}

export async function updateItem(id, payload) {
  const { data } = await axiosInstance.patch(`/items/${id}`, payload);
  return withId(data.data);
}

export async function deleteItem(id) {
  const { data } = await axiosInstance.delete(`/items/${id}`);
  return data.data;
}

export async function addStockToItem(id, payload) {
  const { data } = await axiosInstance.post(`/items/${id}/add-stock`, payload);
  return data;
}

export async function deleteItemPermanent(id) {
  const { data } = await axiosInstance.delete(`/items/${id}/permanent`);
  return data;
}


export default {
  listItems,
  lookupItems, 
  getItem,
  getItemByBarcode,
  createItem,
  updateItem,
  deleteItem,
  deleteItemPermanent,
  addStockToItem,
};