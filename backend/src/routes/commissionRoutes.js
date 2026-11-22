/**
 * @file commissionRoutes.js
 * @description
 * مسارات المناديب والعمولات — v11.0 (2026-11-21).
 *
 * 9 routes فقط — كلها تحت /api/sales-reps/*
 */

import express from 'express';

import {
  listSalesReps,
  getRepFull,
  upsertCommission,
  upsertTarget,
  createRepTransaction,
  approveRepTransaction,
  payRepTransaction,
  cancelRepTransaction,
  getRepStatementFull,
} from '../controllers/commissionController.js';

import { requireAuth } from '../middlewares/authMiddleware.js';
import { requirePermissions } from '../middlewares/rbacMiddleware.js';

const router = express.Router();

router.use(requireAuth);

/* ─── قراءة ─── */
router.get(
  '/sales-reps',
  requirePermissions('reports.view'),
  listSalesReps
);

router.get(
  '/sales-reps/:id/full',
  requirePermissions('reports.view'),
  getRepFull
);

router.get(
  '/sales-reps/:id/statement',
  requirePermissions('reports.view'),
  getRepStatementFull
);

/* ─── إعدادات (admin) ─── */
router.patch(
  '/sales-reps/:id/commission',
  requirePermissions('settings.update'),
  upsertCommission
);

router.patch(
  '/sales-reps/:id/target',
  requirePermissions('settings.update'),
  upsertTarget
);

/* ─── الحركات ─── */
router.post(
  '/sales-reps/:id/transactions',
  requirePermissions('sales_rep_transactions.create'),
  createRepTransaction
);

router.post(
  '/sales-reps/:id/transactions/:txId/approve',
  requirePermissions('sales_rep_transactions.approve'),
  approveRepTransaction
);

router.post(
  '/sales-reps/:id/transactions/:txId/pay',
  requirePermissions('sales_rep_transactions.pay'),
  payRepTransaction
);

router.post(
  '/sales-reps/:id/transactions/:txId/cancel',
  requirePermissions('sales_rep_transactions.cancel'),
  cancelRepTransaction
);

export default router;