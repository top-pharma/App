/**
 * @file stockAdjustmentController.js
 * @description Controllers لمستندات ضبط المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 *
 * Endpoints:
 * - GET    /api/stock-adjustments              — list
 * - GET    /api/stock-adjustments/:id          — single (with populated items)
 * - POST   /api/stock-adjustments              — create (draft)
 * - POST   /api/stock-adjustments/:id/submit   — submit for approval
 * - POST   /api/stock-adjustments/:id/approve  — approve (applies to Stock)
 * - POST   /api/stock-adjustments/:id/reject   — reject
 * - POST   /api/stock-adjustments/:id/cancel   — cancel
 */

import { StockAdjustment } from '../models/StockAdjustment.js';
import stockAdjustmentService from '../services/stockAdjustmentService.js';
import { AppError, asyncHandler } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../utils/constants.js';

const buildPayload = (adj) => ({
  id: adj._id,
  adjustmentNumber: adj.adjustmentNumber,
  warehouse: adj.warehouse,
  stocktakeSession: adj.stocktakeSession,
  adjustmentType: adj.adjustmentType,
  reason: adj.reason || '',
  items: adj.items || [],
  itemsCount: adj.itemsCount || 0,
  totalIncrease: adj.totalIncrease || 0,
  totalDecrease: adj.totalDecrease || 0,
  costImpact: adj.costImpact || 0,
  status: adj.status,
  requestedBy: adj.requestedBy,
  requestedAt: adj.requestedAt,
  approvedBy: adj.approvedBy,
  approvedAt: adj.approvedAt,
  appliedAt: adj.appliedAt,
  rejectedBy: adj.rejectedBy,
  rejectedAt: adj.rejectedAt,
  rejectionReason: adj.rejectionReason || '',
  notes: adj.notes || '',
  isComplete: adj.isComplete,
  createdBy: adj.createdBy,
  createdAt: adj.createdAt,
  updatedAt: adj.updatedAt,
});

/* ═══════════════════════════════════════════════════════════════
 * 1) القراءة
 * ═══════════════════════════════════════════════════════════════ */

export const listAdjustments = asyncHandler(async (req, res) => {
  const {
    page = 1, limit = 20, status, adjustmentType, warehouse, search, from, to,
  } = req.validatedQuery || req.query;

  const filter = {};
  if (status && status !== 'all') filter.status = status;
  if (adjustmentType) filter.adjustmentType = adjustmentType;
  if (warehouse) filter.warehouse = warehouse;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }
  if (search) {
    filter.$or = [
      { adjustmentNumber: { $regex: search, $options: 'i' } },
      { reason: { $regex: search, $options: 'i' } },
    ];
  }

  const skip = (Number(page) - 1) * Number(limit);

  const [items, total] = await Promise.all([
    StockAdjustment.find(filter)
      .populate('warehouse', 'name code')
      .populate('createdBy', 'name')
      .populate('approvedBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    StockAdjustment.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      items: items.map(buildPayload),
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
        hasNext: skip + items.length < total,
        hasPrev: Number(page) > 1,
      },
    },
  });
});

export const getAdjustment = asyncHandler(async (req, res) => {
  const adj = await StockAdjustment.findById(req.params.id)
    .populate('warehouse', 'name code address')
    .populate('items.item', 'tradeName scientificName units barcode')
    .populate('createdBy', 'name')
    .populate('requestedBy', 'name')
    .populate('approvedBy', 'name')
    .populate('rejectedBy', 'name')
    .populate('stocktakeSession', 'stocktakeNumber');

  if (!adj) throw new AppError('المستند غير موجود', 404, 'ADJUSTMENT_NOT_FOUND');

  res.status(200).json({ success: true, data: buildPayload(adj) });
});

/* ═══════════════════════════════════════════════════════════════
 * 2) الإنشاء
 * ═══════════════════════════════════════════════════════════════ */

export const createAdjustment = asyncHandler(async (req, res) => {
  const { warehouse, items, adjustmentType, reason, notes } = req.body;

  const adj = await stockAdjustmentService.createAdjustment({
    warehouse,
    items,
    adjustmentType,
    reason,
    notes,
    user: req.user,
  });

  res.status(201).json({
    success: true,
    message: 'تم إنشاء مستند الضبط (مسودة)',
    data: buildPayload(adj),
  });
});

/* ═══════════════════════════════════════════════════════════════
 * 3) الإجراءات
 * ═══════════════════════════════════════════════════════════════ */

export const submitAdjustment = asyncHandler(async (req, res) => {
  const adj = await stockAdjustmentService.submitForApproval({
    adjustmentId: req.params.id,
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: 'تم إرسال المستند للاعتماد',
    data: buildPayload(adj),
  });
});

export const approveAdjustment = asyncHandler(async (req, res) => {
  const adj = await stockAdjustmentService.approveAdjustment({
    adjustmentId: req.params.id,
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: 'تم اعتماد المستند — تم تطبيقه على المخزون',
    data: buildPayload(adj),
  });
});

export const rejectAdjustment = asyncHandler(async (req, res) => {
  const { rejectionReason } = req.body;

  const adj = await stockAdjustmentService.rejectAdjustment({
    adjustmentId: req.params.id,
    reason: rejectionReason || '',
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: 'تم رفض المستند',
    data: buildPayload(adj),
  });
});

export const cancelAdjustment = asyncHandler(async (req, res) => {
  const { cancelReason } = req.body;

  const adj = await stockAdjustmentService.cancelAdjustment({
    adjustmentId: req.params.id,
    reason: cancelReason || '',
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: 'تم إلغاء المستند',
    data: buildPayload(adj),
  });
});

export default {
  listAdjustments,
  getAdjustment,
  createAdjustment,
  submitAdjustment,
  approveAdjustment,
  rejectAdjustment,
  cancelAdjustment,
};