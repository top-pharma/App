/**
 * @file reportsAPI.js
 * @description دوال API للتقارير المالية + قائمة الأسعار + حركة الأصناف.
 *
 * ✅ v10.14 — التقارير المالية.
 * ✅ #1 + #5 — price-list + item-movement.
 * ✅ v10.22 — توافق كامل مع priceListController v10.22 (params إضافية).
 */

import axiosInstance from './axiosInstance.js';

// ═══════════════════════════════════════════════════════════
// 1. Report Paths (المالية)
// ═══════════════════════════════════════════════════════════

export const REPORT_PATHS = Object.freeze({
  'trial-balance': '/reports/finance/trial-balance',
  'cash-transactions': '/reports/finance/cash-transactions',
  'fund-balances': '/reports/finance/fund-balances',
  expenses: '/reports/finance/expenses',
  'income-summary': '/reports/finance/income-summary',
});

// ═══════════════════════════════════════════════════════════
// 2. التقارير المالية (5)
// ═══════════════════════════════════════════════════════════

export async function getTrialBalance(params = {}) {
  const { data } = await axiosInstance.get(REPORT_PATHS['trial-balance'], { params });
  return data;
}

export async function getCashTransactions(params = {}) {
  const { data } = await axiosInstance.get(REPORT_PATHS['cash-transactions'], { params });
  return data;
}

export async function getFundBalances() {
  const { data } = await axiosInstance.get(REPORT_PATHS['fund-balances']);
  return data;
}

export async function getExpenses(params = {}) {
  const { data } = await axiosInstance.get(REPORT_PATHS.expenses, { params });
  return data;
}

export async function getIncomeSummary(params = {}) {
  const { data } = await axiosInstance.get(REPORT_PATHS['income-summary'], { params });
  return data;
}

export async function exportFinanceReport(reportName, format, params = {}) {
  const path = REPORT_PATHS[reportName];
  if (!path) throw new Error(`تقرير غير معروف: ${reportName}`);
  const { data } = await axiosInstance.get(path, {
    params: { ...params, format },
    responseType: 'blob',
  });
  return data;
}

// ═══════════════════════════════════════════════════════════
// 3. ✅ #1 — قائمة الأسعار
// ═══════════════════════════════════════════════════════════

/**
 * GET /api/reports/price-list
 * @param {Object} params
 * @param {string} [params.category]
 * @param {string} [params.manufacturer]
 * @param {string} [params.search]
 * @param {'true'|'false'} [params.isActive]
 * @param {boolean} [params.hideTest]
 * @param {boolean} [params.hideZeroPrice]
 * @param {boolean} [params.hideUnsold]
 * @param {boolean} [params.hideNoStock]
 * @param {boolean} [params.includeCost]
 * @param {boolean} [params.showPackaging]
 * @param {boolean} [params.showSmallest]
 * @returns {Promise<{ lines: Array, totals: Object, filters: Object, generatedAt: string }>}
 */
export async function getPriceListReport(params = {}) {
  const { data } = await axiosInstance.get('/reports/price-list', { params });
  return data; // { success, data: { lines, totals, ... } }
}

export async function exportPriceListReport(format, params = {}) {
  const { data } = await axiosInstance.get('/reports/price-list', {
    params: { ...params, format },
    responseType: 'blob',
  });
  return data;
}

// ═══════════════════════════════════════════════════════════
// 4. ✅ #5 — حركة الأصناف
// ═══════════════════════════════════════════════════════════

export async function getItemMovementReport(itemId, params = {}) {
  const { data } = await axiosInstance.get(`/reports/item-movement/${itemId}`, { params });
  return data;
}

export async function exportItemMovementReport(itemId, format, params = {}) {
  const { data } = await axiosInstance.get(`/reports/item-movement/${itemId}`, {
    params: { ...params, format },
    responseType: 'blob',
  });
  return data;
}

export default {
  REPORT_PATHS,
  getTrialBalance,
  getCashTransactions,
  getFundBalances,
  getExpenses,
  getIncomeSummary,
  exportFinanceReport,
  getPriceListReport,
  exportPriceListReport,
  getItemMovementReport,
  exportItemMovementReport,
};