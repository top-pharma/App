/**
 * @file dashboardAPI.js
 * @description
 * API client للوحة التحكم — #7 Dashboard الجديد.
 *
 * ✅ جديد (2026-11-18) — لم يكن موجوداً.
 *
 * - getDashboard(params): كل بيانات الداشبورد (10 بطاقات + رسوم + جداول)
 * - getDashboardSummary(params): KPIs فقط
 *
 * params:
 *   - period: 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom'
 *   - from, to: عند period=custom
 *   - trendDays: 7-365 (default 30)
 *   - lowStockLimit: 1-50 (default 5)
 *   - topMetric: 'value' | 'quantity' (default 'value')
 *   - topLimit: 1-50 (default 5)
 */

import axiosInstance from './axiosInstance.js';

// ═══════════════════════════════════════════════
// 1. القراءة
// ═══════════════════════════════════════════════

/**
 * جلب كل بيانات الداشبورد.
 * @param {Object} params
 * @returns {Promise<Object>} { period, kpis, charts, tables, meta }
 */
export async function getDashboard(params = {}) {
  const { data } = await axiosInstance.get('/dashboard', { params });
  return data.data;
}

/**
 * جلب KPIs فقط (للترويسة).
 * @param {Object} params
 * @returns {Promise<Object>} { period, kpis }
 */
export async function getDashboardSummary(params = {}) {
  const { data } = await axiosInstance.get('/dashboard/summary', { params });
  return data.data;
}

export default {
  getDashboard,
  getDashboardSummary,
};