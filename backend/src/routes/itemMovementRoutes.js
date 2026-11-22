/**
 * @file itemMovementRoutes.js
 * @description مسار تقرير حركة صنف — #5.
 *
 * GET /api/reports/item-movement/:itemId?format=json|pdf|xlsx
 */

import express from 'express';

import { getItemMovementReport } from '../controllers/itemMovementController.js';

import { requireAuth } from '../middlewares/authMiddleware.js';
import { requirePermissions } from '../middlewares/rbacMiddleware.js';

const router = express.Router();

router.use(requireAuth);

router.get(
  '/item-movement/:itemId',
  requirePermissions('reports.view'),
  getItemMovementReport
);

export default router;