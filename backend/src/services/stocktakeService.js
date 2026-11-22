/**
 * @file stocktakeService.js
 * @description
 * خدمة جلسات الجرد — #2.
 *
 * ✅ جديد (2026-11-19).
 *
 * Public API:
 * - generateStocktakeNumber() → STK-YYYYMM-000001
 * - createStocktake({ warehouse, scope, itemFilter, freezeWarehouse, user }) → draft (snapshot)
 * - startStocktake({ stocktakeId, user }) → in_progress
 * - updateItemCount({ stocktakeId, itemIndex, countedQuantity, notes, user })
 * - completeStocktake({ stocktakeId, user }) → creates StockAdjustment
 * - cancelStocktake({ stocktakeId, user, reason })
 */

import mongoose from 'mongoose';

import { Stocktake, STOCKTAKE_STATUSES, STOCKTAKE_SCOPES } from '../models/Stocktake.js';
import { Stock } from '../models/Stock.js';
import { Warehouse } from '../models/Warehouse.js';
import { Item } from '../models/Item.js';

import stockAdjustmentService from './stockAdjustmentService.js';

import { AppError } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../utils/constants.js';
import logger from '../utils/logger.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/* ─────────────────────────────────────────────────────────────
 * 1) توليد رقم جلسة
 * ───────────────────────────────────────────────────────────── */

export async function generateStocktakeNumber() {
  const now = new Date();
  const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `STK-${yyyymm}-`;

  const last = await Stocktake.findOne({
    stocktakeNumber: { $regex: `^${prefix}` },
  })
    .sort({ stocktakeNumber: -1 })
    .select('stocktakeNumber')
    .lean();

  let seq = 1;
  if (last?.stocktakeNumber) {
    const parts = last.stocktakeNumber.split('-');
    const lastSeq = parseInt(parts[2], 10);
    if (!Number.isNaN(lastSeq)) seq = lastSeq + 1;
  }

  return `${prefix}${String(seq).padStart(6, '0')}`;
}

/* ─────────────────────────────────────────────────────────────
 * 2) إنشاء جلسة جرد (snapshot فوري)
 * ───────────────────────────────────────────────────────────── */

/**
 * @param {Object} params
 * @param {string} params.warehouse
 * @param {'full'|'partial'} [params.scope='full']
 * @param {Object} [params.itemFilter] — { category, itemIds }
 * @param {boolean} [params.freezeWarehouse=false]
 * @param {string} [params.notes]
 * @param {Object} params.user
 */
export async function createStocktake({
  warehouse,
  scope = STOCKTAKE_SCOPES.FULL,
  itemFilter = {},
  freezeWarehouse = false,
  notes = '',
  user,
}) {
  if (!warehouse) throw new AppError('warehouse مطلوب', 400, 'MISSING_WAREHOUSE');

  const wh = await Warehouse.findById(warehouse).select('_id name isActive').lean();
  if (!wh) throw new AppError('المخزن غير موجود', 404, 'WAREHOUSE_NOT_FOUND');
  if (!wh.isActive) throw new AppError('المخزن معطّل', 400, 'WAREHOUSE_INACTIVE');

  // 1) بناء فلتر Stock
  const stockFilter = {
    warehouse,
    quantity: { $gt: 0 },
    isQuarantined: false,
  };

  // للجرد الجزئي: فلتر حسب الأصناف
  if (scope === STOCKTAKE_SCOPES.PARTIAL) {
    let itemIds = [];

    if (Array.isArray(itemFilter.itemIds) && itemFilter.itemIds.length > 0) {
      itemIds = itemFilter.itemIds;
    } else if (itemFilter.category) {
      const items = await Item.find({ category: itemFilter.category, isActive: true })
        .select('_id')
        .lean();
      itemIds = items.map((i) => i._id);
    }

    if (itemIds.length === 0) {
      throw new AppError(
        'الجرد الجزئي يتطلب تصنيفاً أو أصنافاً محددة',
        400,
        'PARTIAL_SCOPE_EMPTY'
      );
    }

    stockFilter.item = { $in: itemIds };
  }

  // 2) Snapshot من Stock
  const stocks = await Stock.find(stockFilter)
    .populate('item', 'tradeName scientificName category')
    .lean();

  if (stocks.length === 0) {
    throw new AppError(
      'لا توجد دفعات في هذا المخزن (أو مطابقة للفلتر)',
      400,
      'NO_STOCKS_FOUND'
    );
  }

  const items = stocks.map((s) => ({
    item: s.item?._id || s.item,
    batch: s.batch,
    expiry: s.expiry || null,
    location: s.location || '',
    systemQuantity: round2(s.quantity),
    countedQuantity: null,
    difference: null,
    status: 'pending',
  }));

  const stocktakeNumber = await generateStocktakeNumber();

  const stocktake = await Stocktake.create({
    stocktakeNumber,
    warehouse,
    scope,
    itemFilter,
    freezeWarehouse: Boolean(freezeWarehouse),
    status: STOCKTAKE_STATUSES.DRAFT,
    items,
    stats: {
      totalItems: items.length,
      countedItems: 0,
      itemsWithDifference: 0,
      totalIncrease: 0,
      totalDecrease: 0,
    },
    notes,
    createdBy: user?._id || null,
  });

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Stocktake',
    resourceId: stocktake._id,
    description: `إنشاء جلسة جرد ${stocktakeNumber} — ${items.length} بند`,
    success: true,
  });

  logger.info(`[stocktake] إنشاء ${stocktakeNumber} — ${items.length} بند`);

  return stocktake;
}

/* ─────────────────────────────────────────────────────────────
 * 3) بدء الجلسة
 * ───────────────────────────────────────────────────────────── */

export async function startStocktake({ stocktakeId, user }) {
  const st = await Stocktake.findById(stocktakeId);
  if (!st) throw new AppError('الجلسة غير موجودة', 404, 'STOCKTAKE_NOT_FOUND');
  if (st.status !== STOCKTAKE_STATUSES.DRAFT) {
    throw new AppError('يمكن بدء المسودات فقط', 409, 'INVALID_STATUS');
  }

  st.status = STOCKTAKE_STATUSES.IN_PROGRESS;
  st.startedAt = new Date();
  st.startedBy = user?._id || null;
  await st.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Stocktake',
    resourceId: st._id,
    description: `بدء جلسة ${st.stocktakeNumber}`,
    success: true,
  });

  return st;
}

/* ─────────────────────────────────────────────────────────────
 * 4) تحديث عدّ بند
 * ───────────────────────────────────────────────────────────── */

export async function updateItemCount({
  stocktakeId,
  itemIndex,
  countedQuantity,
  notes = '',
  user,
}) {
  const st = await Stocktake.findById(stocktakeId);
  if (!st) throw new AppError('الجلسة غير موجودة', 404, 'STOCKTAKE_NOT_FOUND');
  if (![STOCKTAKE_STATUSES.IN_PROGRESS, STOCKTAKE_STATUSES.DRAFT].includes(st.status)) {
    throw new AppError('الجلسة مكتملة أو ملغاة', 409, 'INVALID_STATUS');
  }
  if (itemIndex < 0 || itemIndex >= st.items.length) {
    throw new AppError('فهرس البند غير صالح', 400, 'INVALID_INDEX');
  }

  const item = st.items[itemIndex];
  const qty = countedQuantity === null || countedQuantity === undefined || countedQuantity === ''
    ? null
    : Number(countedQuantity);

  if (qty !== null && qty < 0) {
    throw new AppError('الكمية الفعلية لا يمكن أن تكون سالبة', 400, 'NEGATIVE_QUANTITY');
  }

  item.countedQuantity = qty;
  item.difference = qty !== null ? round2(qty - (item.systemQuantity || 0)) : null;
  item.status = qty !== null ? 'counted' : 'pending';
  item.countedAt = qty !== null ? new Date() : null;
  item.countedBy = qty !== null ? (user?._id || null) : null;
  if (notes !== undefined) item.notes = notes;

  st.recalculateStats();
  await st.save();

  return st;
}

/* ─────────────────────────────────────────────────────────────
 * 5) إكمال الجلسة → إنشاء StockAdjustment
 * ───────────────────────────────────────────────────────────── */

export async function completeStocktake({ stocktakeId, user }) {
  const st = await Stocktake.findById(stocktakeId);
  if (!st) throw new AppError('الجلسة غير موجودة', 404, 'STOCKTAKE_NOT_FOUND');
  if (st.status !== STOCKTAKE_STATUSES.IN_PROGRESS) {
    throw new AppError('يمكن إكمال الجلسات الجارية فقط', 409, 'INVALID_STATUS');
  }

  // التحقق من أن كل البنود عُدّت
  const pending = st.items.filter((it) => it.status === 'pending');
  if (pending.length > 0) {
    throw new AppError(
      `لا يمكن الإكمال — ${pending.length} بند لم يُعدّ بعد`,
      400,
      'PENDING_ITEMS'
    );
  }

  // بناء بنود الضبط (فقط التي لها فرق)
  const adjustmentItems = [];
  for (const it of st.items) {
    const diff = round2((it.countedQuantity || 0) - (it.systemQuantity || 0));
    if (Math.abs(diff) < 0.0001) continue;

    // جلب تكلفة الوحدة من Stock (لحساب الأثر المالي)
    const stock = await Stock.findOne({
      item: it.item,
      warehouse: st.warehouse,
      batch: it.batch,
    })
      .select('unitCost unitPrice')
      .lean();

    adjustmentItems.push({
      item: it.item,
      batch: it.batch,
      expiry: it.expiry,
      quantityBefore: it.systemQuantity,
      quantityAfter: it.countedQuantity,
      difference: diff,
      unitCost: stock?.unitCost || 0,
      unitPrice: stock?.unitPrice || 0,
      notes: it.notes || '',
    });
  }

  let adjustment = null;

  if (adjustmentItems.length > 0) {
    // إنشاء مستند ضبط (draft — ينتظر الاعتماد)
    adjustment = await stockAdjustmentService.createAdjustment({
      warehouse: st.warehouse,
      items: adjustmentItems,
      adjustmentType: 'stocktake',
      reason: `جرد ${st.stocktakeNumber}`,
      stocktakeSession: st._id,
      notes: `توليد تلقائي من جلسة ${st.stocktakeNumber}`,
      user,
    });
  }

  st.status = STOCKTAKE_STATUSES.COMPLETED;
  st.completedAt = new Date();
  st.completedBy = user?._id || null;
  st.adjustment = adjustment?._id || null;
  await st.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Stocktake',
    resourceId: st._id,
    description: `إكمال جلسة ${st.stocktakeNumber} — ${adjustmentItems.length} فرق → ${adjustment?.adjustmentNumber || 'لا فروقات'}`,
    success: true,
  });

  logger.info(
    `[stocktake] ✅ إكمال ${st.stocktakeNumber} — ${adjustmentItems.length} فرق (Adjustment: ${adjustment?.adjustmentNumber || '—'})`
  );

  return { stocktake: st, adjustment };
}

/* ─────────────────────────────────────────────────────────────
 * 6) إلغاء الجلسة
 * ───────────────────────────────────────────────────────────── */

export async function cancelStocktake({ stocktakeId, reason, user }) {
  const st = await Stocktake.findById(stocktakeId);
  if (!st) throw new AppError('الجلسة غير موجودة', 404, 'STOCKTAKE_NOT_FOUND');
  if (st.status === STOCKTAKE_STATUSES.COMPLETED) {
    throw new AppError('لا يمكن إلغاء جلسة مكتملة', 409, 'ALREADY_COMPLETED');
  }
  if (st.status === STOCKTAKE_STATUSES.CANCELLED) {
    throw new AppError('الجلسة ملغاة مسبقاً', 409, 'ALREADY_CANCELLED');
  }

  st.status = STOCKTAKE_STATUSES.CANCELLED;
  st.notes = `${st.notes || ''}\nإلغاء: ${reason || ''}`.trim();
  await st.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Stocktake',
    resourceId: st._id,
    description: `إلغاء جلسة ${st.stocktakeNumber} — ${reason || ''}`,
    success: true,
  });

  return st;
}

export default {
  generateStocktakeNumber,
  createStocktake,
  startStocktake,
  updateItemCount,
  completeStocktake,
  cancelStocktake,
};