/**
 * @file stocktakeRoutes.js
 * @description مسارات جلسات الجرد — #2.
 *
 * GET    /api/stocktakes                — list
 * GET    /api/stocktakes/:id            — single
 * POST   /api/stocktakes                — create
 * POST   /api/stocktakes/:id/start      — start
 * PATCH  /api/stocktakes/:id/items/:idx — update count
 * POST   /api/stocktakes/:id/complete   — complete
 * POST   /api/stocktakes/:id/cancel     — cancel
 */

import express from 'express';

import {
  listStocktakes,
  getStocktake,
  createStocktake,
  startStocktake,
  updateItemCount,
  completeStocktake,
  cancelStocktake,
} from '../controllers/stocktakeController.js';

import { requireAuth } from '../middlewares/authMiddleware.js';
import { requirePermissions } from '../middlewares/rbacMiddleware.js';
import {
  validateBody,
  validateQuery,
  validateParams,
} from '../middlewares/validateMiddleware.js';
import {
  createStocktakeSchema,
  listStocktakesQuerySchema,
  stocktakeIdParamsSchema,
  stocktakeItemParamsSchema,
  updateItemCountSchema,
  cancelStocktakeSchema,
} from '../validators/stocktakeValidator.js';

const router = express.Router();

router.use(requireAuth);

// 1) القراءة
router.get(
  '/',
  requirePermissions('stocktakes.view'),
  validateQuery(listStocktakesQuerySchema),
  listStocktakes
);

router.get(
  '/:id',
  requirePermissions('stocktakes.view'),
  validateParams(stocktakeIdParamsSchema),
  getStocktake
);

// 2) الإنشاء
router.post(
  '/',
  requirePermissions('stocktakes.create'),
  validateBody(createStocktakeSchema),
  createStocktake
);

// 3) بدء
router.post(
  '/:id/start',
  requirePermissions('stocktakes.create'),
  validateParams(stocktakeIdParamsSchema),
  startStocktake
);

// 4) عدّ بند
router.patch(
  '/:id/items/:idx',
  requirePermissions('stocktakes.count'),
  validateParams(stocktakeItemParamsSchema),
  validateBody(updateItemCountSchema),
  updateItemCount
);

// 5) إكمال
router.post(
  '/:id/complete',
  requirePermissions('stocktakes.complete'),
  validateParams(stocktakeIdParamsSchema),
  completeStocktake
);

// 6) إلغاء
router.post(
  '/:id/cancel',
  requirePermissions('stocktakes.create'),
  validateParams(stocktakeIdParamsSchema),
  validateBody(cancelStocktakeSchema),
  cancelStocktake
);

export default router;