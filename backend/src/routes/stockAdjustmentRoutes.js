/**
 * @file stockAdjustmentRoutes.js
 * @description مسارات مستندات ضبط المخزون — #2.
 *
 * GET    /api/stock-adjustments              — list
 * GET    /api/stock-adjustments/:id          — single
 * POST   /api/stock-adjustments              — create
 * POST   /api/stock-adjustments/:id/submit   — submit
 * POST   /api/stock-adjustments/:id/approve  — approve
 * POST   /api/stock-adjustments/:id/reject   — reject
 * POST   /api/stock-adjustments/:id/cancel   — cancel
 */

import express from 'express';

import {
  listAdjustments,
  getAdjustment,
  createAdjustment,
  submitAdjustment,
  approveAdjustment,
  rejectAdjustment,
  cancelAdjustment,
} from '../controllers/stockAdjustmentController.js';

import { requireAuth } from '../middlewares/authMiddleware.js';
import { requirePermissions } from '../middlewares/rbacMiddleware.js';
import {
  validateBody,
  validateQuery,
  validateParams,
} from '../middlewares/validateMiddleware.js';
import {
  createAdjustmentSchema,
  listAdjustmentsQuerySchema,
  adjustmentIdParamsSchema,
  rejectAdjustmentSchema,
  cancelAdjustmentSchema,
} from '../validators/stockAdjustmentValidator.js';

const router = express.Router();

router.use(requireAuth);

// 1) القراءة
router.get(
  '/',
  requirePermissions('stock_adjustments.view'),
  validateQuery(listAdjustmentsQuerySchema),
  listAdjustments
);

router.get(
  '/:id',
  requirePermissions('stock_adjustments.view'),
  validateParams(adjustmentIdParamsSchema),
  getAdjustment
);

// 2) الإنشاء
router.post(
  '/',
  requirePermissions('stock_adjustments.create'),
  validateBody(createAdjustmentSchema),
  createAdjustment
);

// 3) الإجراءات
router.post(
  '/:id/submit',
  requirePermissions('stock_adjustments.create'),
  validateParams(adjustmentIdParamsSchema),
  submitAdjustment
);

router.post(
  '/:id/approve',
  requirePermissions('stock_adjustments.approve'),
  validateParams(adjustmentIdParamsSchema),
  approveAdjustment
);

router.post(
  '/:id/reject',
  requirePermissions('stock_adjustments.reject'),
  validateParams(adjustmentIdParamsSchema),
  validateBody(rejectAdjustmentSchema),
  rejectAdjustment
);

router.post(
  '/:id/cancel',
  requirePermissions('stock_adjustments.create'),
  validateParams(adjustmentIdParamsSchema),
  validateBody(cancelAdjustmentSchema),
  cancelAdjustment
);

export default router;