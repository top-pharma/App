/**
 * @file stocktakeController.js
 * @description Controllers لجلسات الجرد — #2.
 *
 * ✅ جديد (2026-11-19).
 *
 * Endpoints:
 * - GET    /api/stocktakes                — list
 * - GET    /api/stocktakes/:id            — single (with populated items)
 * - POST   /api/stocktakes                — create (snapshot)
 * - POST   /api/stocktakes/:id/start      — start (draft → in_progress)
 * - PATCH  /api/stocktakes/:id/items/:idx — update count
 * - POST   /api/stocktakes/:id/complete   — complete → generates StockAdjustment
 * - POST   /api/stocktakes/:id/cancel     — cancel
 */

import { Stocktake } from '../models/Stocktake.js';
import stocktakeService from '../services/stocktakeService.js';
import { AppError, asyncHandler } from '../middlewares/errorMiddleware.js';

const buildPayload = (st) => ({
  id: st._id,
  stocktakeNumber: st.stocktakeNumber,
  warehouse: st.warehouse,
  scope: st.scope,
  itemFilter: st.itemFilter || {},
  status: st.status,
  freezeWarehouse: st.freezeWarehouse,
  items: st.items || [],
  stats: st.stats || { totalItems: 0, countedItems: 0, itemsWithDifference: 0, totalIncrease: 0, totalDecrease: 0 },
  progressPercent: st.progressPercent,
  startedAt: st.startedAt,
  startedBy: st.startedBy,
  completedAt: st.completedAt,
  completedBy: st.completedBy,
  adjustment: st.adjustment,
  notes: st.notes || '',
  createdBy: st.createdBy,
  createdAt: st.createdAt,
  updatedAt: st.updatedAt,
});

/* ═══════════════════════════════════════════════════════════════
 * 1) القراءة
 * ═══════════════════════════════════════════════════════════════ */

export const listStocktakes = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, status, warehouse, search } = req.validatedQuery || req.query;

  const filter = {};
  if (status && status !== 'all') filter.status = status;
  if (warehouse) filter.warehouse = warehouse;
  if (search) {
    filter.stocktakeNumber = { $regex: search, $options: 'i' };
  }

  const skip = (Number(page) - 1) * Number(limit);

  const [items, total] = await Promise.all([
    Stocktake.find(filter)
      .populate('warehouse', 'name code')
      .populate('createdBy', 'name')
      .populate('completedBy', 'name')
      .select('-items')  // ← لا نُرسل كل البنود في القائمة
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    Stocktake.countDocuments(filter),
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

export const getStocktake = asyncHandler(async (req, res) => {
  const st = await Stocktake.findById(req.params.id)
    .populate('warehouse', 'name code')
    .populate('items.item', 'tradeName scientificName units barcode category')
    .populate('createdBy', 'name')
    .populate('startedBy', 'name')
    .populate('completedBy', 'name')
    .populate('adjustment', 'adjustmentNumber status');

  if (!st) throw new AppError('الجلسة غير موجودة', 404, 'STOCKTAKE_NOT_FOUND');

  res.status(200).json({ success: true, data: buildPayload(st) });
});

/* ═══════════════════════════════════════════════════════════════
 * 2) الإنشاء
 * ═══════════════════════════════════════════════════════════════ */

export const createStocktake = asyncHandler(async (req, res) => {
  const { warehouse, scope, itemFilter, freezeWarehouse, notes } = req.body;

  const st = await stocktakeService.createStocktake({
    warehouse,
    scope,
    itemFilter,
    freezeWarehouse,
    notes,
    user: req.user,
  });

  res.status(201).json({
    success: true,
    message: `تم إنشاء جلسة جرد — ${st.items.length} بند`,
    data: buildPayload(st),
  });
});

/* ═══════════════════════════════════════════════════════════════
 * 3) بدء الجلسة
 * ═══════════════════════════════════════════════════════════════ */

export const startStocktake = asyncHandler(async (req, res) => {
  const st = await stocktakeService.startStocktake({
    stocktakeId: req.params.id,
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: 'تم بدء الجلسة',
    data: buildPayload(st),
  });
});

/* ═══════════════════════════════════════════════════════════════
 * 4) تحديث عدّ بند
 * ═══════════════════════════════════════════════════════════════ */

export const updateItemCount = asyncHandler(async (req, res) => {
  const { idx } = req.params;
  const { countedQuantity, notes } = req.body;

  const st = await stocktakeService.updateItemCount({
    stocktakeId: req.params.id,
    itemIndex: Number(idx),
    countedQuantity,
    notes,
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: 'تم تحديث العدّ',
    data: buildPayload(st),
  });
});

/* ═══════════════════════════════════════════════════════════════
 * 5) إكمال الجلسة
 * ═══════════════════════════════════════════════════════════════ */

export const completeStocktake = asyncHandler(async (req, res) => {
  const { stocktake, adjustment } = await stocktakeService.completeStocktake({
    stocktakeId: req.params.id,
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: adjustment
      ? `تم إكمال الجلسة — تم إنشاء مستند ضبط ${adjustment.adjustmentNumber}`
      : 'تم إكمال الجلسة — لا توجد فروقات',
    data: {
      stocktake: buildPayload(stocktake),
      adjustment: adjustment ? { id: adjustment._id, adjustmentNumber: adjustment.adjustmentNumber } : null,
    },
  });
});

/* ═══════════════════════════════════════════════════════════════
 * 6) إلغاء الجلسة
 * ═══════════════════════════════════════════════════════════════ */

export const cancelStocktake = asyncHandler(async (req, res) => {
  const { cancelReason } = req.body;

  const st = await stocktakeService.cancelStocktake({
    stocktakeId: req.params.id,
    reason: cancelReason || '',
    user: req.user,
  });

  res.status(200).json({
    success: true,
    message: 'تم إلغاء الجلسة',
    data: buildPayload(st),
  });
});

export default {
  listStocktakes,
  getStocktake,
  createStocktake,
  startStocktake,
  updateItemCount,
  completeStocktake,
  cancelStocktake,
};