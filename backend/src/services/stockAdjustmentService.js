/**
 * @file stockAdjustmentService.js
 * @description
 * خدمة مستندات ضبط المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 *
 * Public API:
 * - generateAdjustmentNumber() → ADJ-YYYYMM-000001
 * - createAdjustment({ warehouse, items, adjustmentType, reason, stocktakeSession, user }) → draft
 * - submitForApproval({ adjustmentId, user }) → pending_approval
 * - approveAdjustment({ adjustmentId, user }) → applies to Stock + accounting entry
 * - rejectAdjustment({ adjustmentId, user, reason })
 * - cancelAdjustment({ adjustmentId, user, reason })
 * - applyToStock({ adjustment, user }) — internal (used by approve)
 */

import mongoose from 'mongoose';

import { StockAdjustment, STOCK_ADJUSTMENT_STATUSES } from '../models/StockAdjustment.js';
import { Stock } from '../models/Stock.js';
import { Warehouse } from '../models/Warehouse.js';

import stockService from './stockService.js';
import accountingService from './accountingService.js';

import { AppError } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../utils/constants.js';
import logger from '../utils/logger.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/* ─────────────────────────────────────────────────────────────
 * 1) توليد رقم مستند الضبط
 * ───────────────────────────────────────────────────────────── */

export async function generateAdjustmentNumber() {
  const now = new Date();
  const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `ADJ-${yyyymm}-`;

  const last = await StockAdjustment.findOne({
    adjustmentNumber: { $regex: `^${prefix}` },
  })
    .sort({ adjustmentNumber: -1 })
    .select('adjustmentNumber')
    .lean();

  let seq = 1;
  if (last?.adjustmentNumber) {
    const parts = last.adjustmentNumber.split('-');
    const lastSeq = parseInt(parts[2], 10);
    if (!Number.isNaN(lastSeq)) seq = lastSeq + 1;
  }

  return `${prefix}${String(seq).padStart(6, '0')}`;
}

/* ─────────────────────────────────────────────────────────────
 * 2) إنشاء مستند ضبط (draft)
 * ───────────────────────────────────────────────────────────── */

/**
 * @param {Object} params
 * @param {string} params.warehouse
 * @param {Array<{item, batch, expiry, quantityBefore, quantityAfter, difference, unitCost, notes}>} params.items
 * @param {string} [params.adjustmentType]
 * @param {string} [params.reason]
 * @param {string} [params.stocktakeSession]
 * @param {string} [params.notes]
 * @param {Object} params.user
 * @returns {Promise<StockAdjustment>}
 */
export async function createAdjustment({
  warehouse,
  items,
  adjustmentType = 'stocktake',
  reason = '',
  stocktakeSession = null,
  notes = '',
  user,
}) {
  if (!warehouse) throw new AppError('warehouse مطلوب', 400, 'MISSING_WAREHOUSE');
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('items مطلوبة (بند واحد على الأقل)', 400, 'MISSING_ITEMS');
  }

  const wh = await Warehouse.findById(warehouse).select('_id name isActive').lean();
  if (!wh) throw new AppError('المخزن غير موجود', 404, 'WAREHOUSE_NOT_FOUND');
  if (!wh.isActive) throw new AppError('المخزن معطّل', 400, 'WAREHOUSE_INACTIVE');

  // التحقق من البنود وحساب الإجماليات
  let itemsCount = 0;
  let totalIncrease = 0;
  let totalDecrease = 0;
  let costImpact = 0;

  const normalizedItems = items.map((it) => {
    const diff = round2((Number(it.quantityAfter) || 0) - (Number(it.quantityBefore) || 0));
    if (Math.abs(diff) < 0.0001) {
      throw new AppError(
        `البند ${it.batch} - ${it.item}: الفرق صفر — لا حاجة لضبط`,
        400,
        'ZERO_DIFFERENCE'
      );
    }

    if (!it.item || !it.batch) {
      throw new AppError('item و batch مطلوبان لكل بند', 400, 'MISSING_ITEM_OR_BATCH');
    }

    itemsCount += 1;
    if (diff > 0) totalIncrease += diff;
    else totalDecrease += Math.abs(diff);
    costImpact += diff * (Number(it.unitCost) || 0);

    return {
      item: it.item,
      batch: String(it.batch).trim().toUpperCase(),
      expiry: it.expiry || null,
      quantityBefore: Number(it.quantityBefore) || 0,
      quantityAfter: Number(it.quantityAfter) || 0,
      difference: diff,
      unitCost: Number(it.unitCost) || 0,
      notes: it.notes || '',
    };
  });

  const adjustmentNumber = await generateAdjustmentNumber();

  const adjustment = await StockAdjustment.create({
    adjustmentNumber,
    warehouse,
    stocktakeSession,
    adjustmentType,
    reason,
    items: normalizedItems,
    itemsCount,
    totalIncrease: round2(totalIncrease),
    totalDecrease: round2(totalDecrease),
    costImpact: round2(costImpact),
    status: STOCK_ADJUSTMENT_STATUSES.DRAFT,
    notes,
    createdBy: user?._id || null,
  });

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.CREATE,
    resource: 'StockAdjustment',
    resourceId: adjustment._id,
    description: `إنشاء مستند ضبط ${adjustmentNumber} — ${itemsCount} بند`,
    success: true,
  });

  return adjustment;
}

/* ─────────────────────────────────────────────────────────────
 * 3) إرسال للاعتماد
 * ───────────────────────────────────────────────────────────── */

export async function submitForApproval({ adjustmentId, user }) {
  const adj = await StockAdjustment.findById(adjustmentId);
  if (!adj) throw new AppError('المستند غير موجود', 404, 'ADJUSTMENT_NOT_FOUND');
  if (adj.status !== STOCK_ADJUSTMENT_STATUSES.DRAFT) {
    throw new AppError('يمكن إرسال المسودات فقط', 409, 'INVALID_STATUS');
  }
  if (!adj.items || adj.items.length === 0) {
    throw new AppError('لا يمكن إرسال مستند بلا بنود', 400, 'EMPTY_ADJUSTMENT');
  }

  adj.status = STOCK_ADJUSTMENT_STATUSES.PENDING_APPROVAL;
  adj.requestedBy = user?._id || null;
  adj.requestedAt = new Date();
  await adj.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'StockAdjustment',
    resourceId: adj._id,
    description: `إرسال ${adj.adjustmentNumber} للاعتماد`,
    success: true,
  });

  return adj;
}

/* ─────────────────────────────────────────────────────────────
 * 4) اعتماد المستند — يطبّق على Stock
 * ───────────────────────────────────────────────────────────── */

export async function approveAdjustment({ adjustmentId, user }) {
  const adj = await StockAdjustment.findById(adjustmentId);
  if (!adj) throw new AppError('المستند غير موجود', 404, 'ADJUSTMENT_NOT_FOUND');
  if (adj.status !== STOCK_ADJUSTMENT_STATUSES.PENDING_APPROVAL) {
    throw new AppError('يمكن اعتماد المستندات المعلّقة فقط', 409, 'INVALID_STATUS');
  }

  // ─── 1) تطبيق على Stock ───
  const appliedItems = [];

  try {
    for (const it of adj.items) {
      const diff = Number(it.difference) || 0;
      if (diff === 0) continue;

      if (diff > 0) {
        // زيادة — استخدم returnStock (upsert)
        // eslint-disable-next-line no-await-in-loop
        await stockService.returnStock({
          itemId: it.item,
          warehouseId: adj.warehouse,
          batch: it.batch,
          quantity: diff,
          meta: {
            expiry: it.expiry,
            unitCost: it.unitCost,
            notes: `ضبط: ${adj.adjustmentNumber}`,
          },
        });
      } else {
        // نقصان — استخدم issueStock مع batch محدد
        // eslint-disable-next-line no-await-in-loop
        await stockService.issueStock({
          itemId: it.item,
          warehouseId: adj.warehouse,
          quantity: Math.abs(diff),
          batch: it.batch,
          allowExpired: true, // ← للسماح بضبط الدفعات المنتهية (مهم للجرد)
        });
      }

      appliedItems.push({
        itemId: it.item,
        batch: it.batch,
        diff,
        cost: diff * (Number(it.unitCost) || 0),
      });
    }
  } catch (err) {
    logger.error(`[stockAdjustment] فشل تطبيق ${adj.adjustmentNumber}: ${err.message}`);
    throw new AppError(
      `فشل تطبيق المستند على المخزون: ${err.message}`,
      500,
      'APPLY_FAILED'
    );
  }

  // ─── 2) قيد محاسبي ───
  const costImpact = round2(adj.costImpact || 0);

  try {
    if (Math.abs(costImpact) > 0.01) {
      if (costImpact > 0) {
        // زيادة في قيمة المخزون → مدين مخزون / دائن حقوق ملكية (أو إيراد تسوية)
        await accountingService.createEntry({
          entryType: 'ADJUSTMENT',
          entryDate: new Date(),
          description: `ضبط مخزون ${adj.adjustmentNumber} — زيادة`,
          lines: [
            {
              accountCode: accountingService.ACCOUNT_CODES.INVENTORY,
              accountName: 'المخزون',
              debit: costImpact,
              credit: 0,
              description: 'زيادة مخزون',
            },
            {
              accountCode: accountingService.ACCOUNT_CODES.OPENING_EQUITY,
              accountName: 'حقوق ملكية افتتاحية',
              debit: 0,
              credit: costImpact,
              description: 'زيادة حقوق ملكية',
            },
          ],
          sourceType: 'StockAdjustment',
          sourceId: adj._id,
          user,
        });
      } else {
        // نقصان → مدين مصروف / دائن مخزون
        const lossAmount = Math.abs(costImpact);
        await accountingService.createEntry({
          entryType: 'ADJUSTMENT',
          entryDate: new Date(),
          description: `ضبط مخزون ${adj.adjustmentNumber} — نقصان`,
          lines: [
            {
              accountCode: accountingService.ACCOUNT_CODES.GENERAL_EXPENSE,
              accountName: 'مصروفات عمومية',
              debit: lossAmount,
              credit: 0,
              description: 'خسارة مخزون',
            },
            {
              accountCode: accountingService.ACCOUNT_CODES.INVENTORY,
              accountName: 'المخزون',
              debit: 0,
              credit: lossAmount,
              description: 'نقصان مخزون',
            },
          ],
          sourceType: 'StockAdjustment',
          sourceId: adj._id,
          user,
        });
      }
    }
  } catch (accErr) {
    logger.warn(
      `[stockAdjustment] فشل القيد المحاسبي لـ ${adj.adjustmentNumber}: ${accErr.message}`
    );
    // لا نوقف العملية — القيد يمكن إصلاحه لاحقاً
  }

  // ─── 3) تحديث الحالة ───
  adj.status = STOCK_ADJUSTMENT_STATUSES.APPROVED;
  adj.approvedBy = user?._id || null;
  adj.approvedAt = new Date();
  adj.appliedAt = new Date();
  await adj.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'StockAdjustment',
    resourceId: adj._id,
    description: `اعتماد ${adj.adjustmentNumber} — ${adj.itemsCount} بند (أثر: ${adj.costImpact} SDG)`,
    success: true,
  });

  logger.info(
    `[stockAdjustment] ✅ اعتماد ${adj.adjustmentNumber} — ${adj.itemsCount} بند (أثر: ${adj.costImpact})`
  );

  return adj;
}

/* ─────────────────────────────────────────────────────────────
 * 5) رفض المستند
 * ───────────────────────────────────────────────────────────── */

export async function rejectAdjustment({ adjustmentId, reason, user }) {
  const adj = await StockAdjustment.findById(adjustmentId);
  if (!adj) throw new AppError('المستند غير موجود', 404, 'ADJUSTMENT_NOT_FOUND');
  if (adj.status !== STOCK_ADJUSTMENT_STATUSES.PENDING_APPROVAL) {
    throw new AppError('يمكن رفض المستندات المعلّقة فقط', 409, 'INVALID_STATUS');
  }

  adj.status = STOCK_ADJUSTMENT_STATUSES.REJECTED;
  adj.rejectedBy = user?._id || null;
  adj.rejectedAt = new Date();
  adj.rejectionReason = reason || '';
  await adj.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'StockAdjustment',
    resourceId: adj._id,
    description: `رفض ${adj.adjustmentNumber} — ${reason || ''}`,
    success: true,
  });

  return adj;
}

/* ─────────────────────────────────────────────────────────────
 * 6) إلغاء المستند
 * ───────────────────────────────────────────────────────────── */

export async function cancelAdjustment({ adjustmentId, reason, user }) {
  const adj = await StockAdjustment.findById(adjustmentId);
  if (!adj) throw new AppError('المستند غير موجود', 404, 'ADJUSTMENT_NOT_FOUND');
  if (adj.status === STOCK_ADJUSTMENT_STATUSES.APPROVED) {
    throw new AppError('لا يمكن إلغاء مستند معتمد — استخدم ضبط عكسي', 409, 'ALREADY_APPROVED');
  }
  if (adj.status === STOCK_ADJUSTMENT_STATUSES.CANCELLED) {
    throw new AppError('المستند ملغى مسبقاً', 409, 'ALREADY_CANCELLED');
  }

  adj.status = STOCK_ADJUSTMENT_STATUSES.CANCELLED;
  adj.notes = `${adj.notes || ''}\nإلغاء: ${reason || ''}`.trim();
  await adj.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'StockAdjustment',
    resourceId: adj._id,
    description: `إلغاء ${adj.adjustmentNumber} — ${reason || ''}`,
    success: true,
  });

  return adj;
}

export default {
  generateAdjustmentNumber,
  createAdjustment,
  submitForApproval,
  approveAdjustment,
  rejectAdjustment,
  cancelAdjustment,
};