/**
 * @file priceListRoutes.js
 * @description مسار تقرير قائمة الأسعار — #1.
 *
 * GET /api/reports/price-list?format=json|pdf|xlsx
 */

import express from 'express';

import { getPriceListReport } from '../controllers/priceListController.js';

import { requireAuth } from '../middlewares/authMiddleware.js';
import { requirePermissions } from '../middlewares/rbacMiddleware.js';

const router = express.Router();

router.use(requireAuth);

router.get(
  '/price-list',
  requirePermissions('reports.view'),
  getPriceListReport
);

export default router;