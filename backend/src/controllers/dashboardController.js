/**
 * @file dashboardController.js
 * @description
 * Controller للداشبورد — رقيق جداً، يُفرّغ المنطق للـ Service.
 *
 * ✅ v10.20 (2026-11-21): تمرير topMetric/topLimit من الـ query إلى الـ service
 *    (كانا يُتجاهلان سابقاً — الـ URL يحملهما لكن الـ controller لا يمررهما).
 */

import { getDashboardData } from '../services/dashboardService.js';
import { logger } from '../utils/logger.js';

/**
 * GET /api/dashboard
 * كل بيانات الداشبورد في استدعاء واحد.
 *
 * Query:
 *   - period: today | week | month | quarter | year | custom
 *   - from, to: عند period=custom
 *   - trendDays: عدد أيام رسم المبيعات (7-365)
 *   - lowStockLimit: عدد الأصناف تحت الحد المعروضة (1-50)
 *   - topMetric: value | quantity
 *   - topLimit: 1-20
 */
export const getDashboard = async (req, res, next) => {
  try {
    const q = req.validatedQuery || req.query;
    const data = await getDashboardData({
      req,
      period: q.period,
      from: q.from,
      to: q.to,
      trendDays: q.trendDays,
      lowStockLimit: q.lowStockLimit,
      topMetric: q.topMetric,   // ✅ FIX
      topLimit: q.topLimit,     // ✅ FIX
    });

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    logger.error(`[dashboard] فشل: ${error.message}`);
    next(error);
  }
};

/**
 * GET /api/dashboard/summary
 * KPIs فقط (لا رسوم/جداول) — للترويسة.
 */
export const getDashboardSummary = async (req, res, next) => {
  try {
    const q = req.validatedQuery || req.query;
    const data = await getDashboardData({
      req,
      period: q.period,
      from: q.from,
      to: q.to,
      trendDays: 7,
      lowStockLimit: 1,
    });

    res.status(200).json({
      success: true,
      data: {
        period: data.period,
        kpis: data.kpis,
      },
    });
  } catch (error) {
    logger.error(`[dashboard] فشل summary: ${error.message}`);
    next(error);
  }
};

export default { getDashboard, getDashboardSummary };