/**
 * @file commissionController.js
 * @description
 * Controllers للمناديب والعمولات — v11.0 (2026-11-21).
 *
 * ✅ إعادة تصميم — تبسيط 20 → 9 endpoints:
 *
 * 1. GET    /api/sales-reps                                 — قائمة المناديب
 * 2. GET    /api/sales-reps/:id/full                        — كل بيانات مندوب واحد
 * 3. PATCH  /api/sales-reps/:id/commission                  — إنشاء/تحديث العمولة
 * 4. PATCH  /api/sales-reps/:id/target                      — إنشاء/تحديث الهدف الشهري
 * 5. POST   /api/sales-reps/:id/transactions                — إنشاء حركة
 * 6. POST   /api/sales-reps/:id/transactions/:txId/approve  — موافقة
 * 7. POST   /api/sales-reps/:id/transactions/:txId/pay      — دفع
 * 8. POST   /api/sales-reps/:id/transactions/:txId/cancel   — إلغاء
 * 9. GET    /api/sales-reps/:id/statement                   — كشف حساب (للطباعة)
 */

import Commission, { COMMISSION_BASED_ON } from '../models/Commission.js';
import SalesRepTarget from '../models/SalesRepTarget.js';
import SalesRepTransaction from '../models/SalesRepTransaction.js';
import Invoice from '../models/Invoice.js';
import Customer from '../models/Customer.js';
import User, { USER_ROLES } from '../models/User.js';

import commissionService from '../services/commissionService.js';
import * as txController from './salesRepTransactionController.js';

import { AppError, asyncHandler } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../utils/constants.js';
import logger from '../utils/logger.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/* ─────────────────────────────────────────────────────────────
 * Helpers
 * ───────────────────────────────────────────────────────────── */

function resolvePeriod(period, fromStr, toStr) {
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  switch (period) {
    case 'today': {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: endOfToday };
    }
    case 'week': {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: endOfToday };
    }
    case 'lastMonth': {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const to = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      return { from, to };
    }
    case 'quarter': {
      const q = Math.floor(now.getMonth() / 3);
      const from = new Date(now.getFullYear(), q * 3, 1);
      return { from, to: endOfToday };
    }
    case 'year': {
      const from = new Date(now.getFullYear(), 0, 1);
      return { from, to: endOfToday };
    }
    case 'custom': {
      if (!fromStr || !toStr) {
        throw new AppError('from و to مطلوبان.', 400, 'INVALID_PERIOD');
      }
      return { from: new Date(fromStr), to: new Date(toStr) };
    }
    case 'month':
    default: {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from, to: endOfToday };
    }
  }
}

function buildCommissionPayload(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: obj._id,
    salesRep: obj.salesRep,
    basedOn: obj.basedOn || 'collected',
    baseCommission: obj.baseCommission || 'percentage',
    baseRate: round2(obj.baseRate || 0),
    collectIncentivePercent: obj.collectIncentivePercent,
    tiers: obj.tiers || [],
    isActive: obj.isActive,
    effectiveFrom: obj.effectiveFrom,
    effectiveTo: obj.effectiveTo,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

function buildTxPayload(tx) {
  if (!tx) return null;
  const obj = typeof tx.toObject === 'function' ? tx.toObject() : tx;
  return {
    _id: obj._id,
    transactionNumber: obj.transactionNumber,
    salesRep: obj.salesRep,
    type: obj.type,
    direction: obj.direction,
    amount: round2(obj.amount),
    description: obj.description,
    reason: obj.reason || '',
    referenceType: obj.referenceType || '',
    referenceId: obj.referenceId || null,
    transactionDate: obj.transactionDate,
    status: obj.status,
    notes: obj.notes || '',
    createdAt: obj.createdAt,
  };
}

/* ═══════════════════════════════════════════════════════════════
 * 1) listSalesReps — GET /api/sales-reps
 * ═══════════════════════════════════════════════════════════════ */

export const listSalesReps = asyncHandler(async (req, res) => {
  const { period, from, to } = req.validatedQuery || req.query;
  const range = resolvePeriod(period, from, to);

  const data = await commissionService.getRepsOverview({ from: range.from, to: range.to });

  // إثراء: عدد الصيدليات لكل مندوب
  const repIds = data.map((r) => r.salesRep._id);
  const pharmacyCounts = await Customer.aggregate([
    { $match: { assignedSalesRep: { $in: repIds }, isActive: true } },
    { $group: { _id: '$assignedSalesRep', count: { $sum: 1 } } },
  ]);
  const pharmacyMap = new Map(pharmacyCounts.map((p) => [String(p._id), p.count]));

  const enriched = data.map((r) => ({
    ...r,
    pharmaciesCount: pharmacyMap.get(String(r.salesRep._id)) || 0,
  }));

  res.status(200).json({
    success: true,
    data: enriched,
    meta: { period: period || 'month', from: range.from, to: range.to },
  });
});

/* ═══════════════════════════════════════════════════════════════
 * 2) getRepFull — GET /api/sales-reps/:id/full
 * ═══════════════════════════════════════════════════════════════ */

export const getRepFull = asyncHandler(async (req, res) => {
  const { id } = req.params;

  // scope: sales_rep يرى نفسه فقط
  if (req.user.role === 'sales_rep' && String(id) !== String(req.user._id)) {
    throw new AppError('غير مصرح.', 403, 'FORBIDDEN');
  }

  const { period, from, to } = req.validatedQuery || req.query;
  const range = resolvePeriod(period, from, to);

  const rep = await User.findOne({ _id: id, role: USER_ROLES.SALES_REP })
    .select('name email phone isActive')
    .lean();
  if (!rep) throw new AppError('المندوب غير موجود.', 404, 'SALES_REP_NOT_FOUND');

  // بيانات متوازية
  const [
    overviewList,
    balance,
    statement,
    commissionDoc,
    target,
    recentInvoices,
    recentTransactions,
    pharmaciesCount,
  ] = await Promise.all([
    commissionService.getRepsOverview({ from: range.from, to: range.to }),
    commissionService.getRepBalance(id),
    commissionService.getRepStatement(id, { from: range.from, to: range.to }),
    Commission.findOne({ salesRep: id, isActive: true }).lean(),
    commissionService.getActiveTarget(id),
    Invoice.find({
      salesRep: id,
      status: { $nin: ['draft', 'cancelled'] },
      invoiceDate: { $gte: range.from, $lte: range.to },
    })
      .select('invoiceNumber invoiceDate dueDate paymentType total paidAmount remainingAmount status pharmacy')
      .populate('pharmacy', 'name')
      .sort({ invoiceDate: -1 })
      .limit(200)
      .lean(),
    SalesRepTransaction.find({ salesRep: id })
      .sort({ transactionDate: -1, createdAt: -1 })
      .limit(30)
      .lean(),
    Customer.countDocuments({ assignedSalesRep: id, isActive: true }),
  ]);

  const stats = overviewList.find((o) => String(o.salesRep._id) === String(id)) || null;

  res.status(200).json({
    success: true,
    data: {
      salesRep: {
        _id: rep._id,
        name: rep.name,
        email: rep.email,
        phone: rep.phone || '',
        isActive: rep.isActive,
      },
      stats,
      balance,
      statement,
      commission: buildCommissionPayload(commissionDoc),
      target,
      recentInvoices: recentInvoices.map((inv) => ({
        _id: inv._id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        paymentType: inv.paymentType,
        total: round2(inv.total),
        paidAmount: round2(inv.paidAmount),
        remainingAmount: round2(inv.remainingAmount),
        status: inv.status,
        pharmacyName: inv.pharmacy?.name || '—',
      })),
      recentTransactions: recentTransactions.map(buildTxPayload),
      pharmaciesCount,
      period: { from: range.from, to: range.to },
    },
  });
});

/* ═══════════════════════════════════════════════════════════════
 * 3) upsertCommission — PATCH /api/sales-reps/:id/commission
 * ═══════════════════════════════════════════════════════════════ */

export const upsertCommission = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const data = req.body;

  const rep = await User.findOne({ _id: id, role: USER_ROLES.SALES_REP, isActive: true }).lean();
  if (!rep) throw new AppError('المندوب غير موجود أو غير نشط.', 404, 'SALES_REP_NOT_FOUND');

  let commissionDoc = await Commission.findOne({ salesRep: id, isActive: true });
  const action = commissionDoc ? 'تحديث' : 'إنشاء';

  if (commissionDoc) {
    const allowed = ['basedOn', 'baseCommission', 'baseRate', 'collectIncentivePercent', 'tiers', 'effectiveFrom', 'effectiveTo'];
    for (const key of allowed) {
      if (data[key] !== undefined) commissionDoc[key] = data[key];
    }
    await commissionDoc.save();
  } else {
    commissionDoc = await Commission.create({
      salesRep: id,
      basedOn: data.basedOn || COMMISSION_BASED_ON.COLLECTED,
      baseCommission: data.baseCommission || 'percentage',
      baseRate: Number(data.baseRate) || 0,
      collectIncentivePercent: data.collectIncentivePercent !== undefined
        ? data.collectIncentivePercent
        : null,
      tiers: Array.isArray(data.tiers) ? data.tiers : [],
      effectiveFrom: data.effectiveFrom ? new Date(data.effectiveFrom) : new Date(),
      effectiveTo: data.effectiveTo ? new Date(data.effectiveTo) : null,
      isActive: true,
      createdBy: req.user._id,
    });
  }

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Commission',
    resourceId: commissionDoc._id,
    description: `${action} إعدادات عمولة المندوب ${rep.name}`,
    success: true,
    meta: { after: buildCommissionPayload(commissionDoc) },
  });

  res.status(200).json({ success: true, data: buildCommissionPayload(commissionDoc) });
});

/* ═══════════════════════════════════════════════════════════════
 * 4) upsertTarget — PATCH /api/sales-reps/:id/target
 * ═══════════════════════════════════════════════════════════════ */

export const upsertTarget = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { targetAmount, targetQuantity, bonusPercent, notes, periodType = 'monthly' } = req.body;

  const rep = await User.findOne({ _id: id, role: USER_ROLES.SALES_REP, isActive: true }).lean();
  if (!rep) throw new AppError('المندوب غير موجود أو غير نشط.', 404, 'SALES_REP_NOT_FOUND');

  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  let target = await SalesRepTarget.findOne({
    salesRep: id,
    periodType,
    periodStart: { $lte: now },
    periodEnd: { $gte: now },
    status: { $ne: 'cancelled' },
  });

  const action = target ? 'تحديث' : 'إنشاء';

  if (target) {
    if (targetAmount !== undefined) target.targetAmount = round2(targetAmount);
    if (targetQuantity !== undefined) target.targetQuantity = Number(targetQuantity) || 0;
    if (bonusPercent !== undefined) target.bonusPercent = Number(bonusPercent) || 0;
    if (notes !== undefined) target.notes = notes || '';
    await target.save();
  } else {
    target = await SalesRepTarget.create({
      salesRep: id,
      periodType,
      periodStart,
      periodEnd,
      targetAmount: round2(targetAmount || 0),
      targetQuantity: Number(targetQuantity) || 0,
      bonusPercent: Number(bonusPercent) || 0,
      notes: notes || '',
      status: 'active',
      createdBy: req.user._id,
    });
  }

  // مزامنة فورية للإنجاز
  try {
    await commissionService.syncTargetAchievement({ targetId: target._id });
    target = await SalesRepTarget.findById(target._id).lean();
  } catch (err) {
    logger.warn(`[commissionController] فشل مزامنة الهدف: ${err.message}`);
  }

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'SalesRepTarget',
    resourceId: target._id,
    description: `${action} هدف ${periodType} للمندوب ${rep.name}`,
    success: true,
  });

  res.status(200).json({ success: true, data: target });
});

/* ═══════════════════════════════════════════════════════════════
 * 5-8) Transaction actions — delegate إلى salesRepTransactionController
 * ═══════════════════════════════════════════════════════════════ */

/**
 * إنشاء حركة: POST /api/sales-reps/:id/transactions
 * يحقن req.params.id (المندوب) في req.body.salesRep ثم يستدعي الموجود.
 */
export const createRepTransaction = asyncHandler(async (req, res) => {
  // حقن salesRep في body
  req.body.salesRep = req.params.id;
  return txController.createTransaction(req, res);
});

/**
 * موافقة: POST /api/sales-reps/:id/transactions/:txId/approve
 */
export const approveRepTransaction = asyncHandler(async (req, res) => {
  const originalParams = { ...req.params };
  req.params.id = req.params.txId;
  try {
    return await txController.approveTransaction(req, res);
  } finally {
    req.params = originalParams;
  }
});

/**
 * دفع: POST /api/sales-reps/:id/transactions/:txId/pay
 */
export const payRepTransaction = asyncHandler(async (req, res) => {
  const originalParams = { ...req.params };
  req.params.id = req.params.txId;
  try {
    return await txController.payTransaction(req, res);
  } finally {
    req.params = originalParams;
  }
});

/**
 * إلغاء: POST /api/sales-reps/:id/transactions/:txId/cancel
 */
export const cancelRepTransaction = asyncHandler(async (req, res) => {
  const originalParams = { ...req.params };
  req.params.id = req.params.txId;
  try {
    return await txController.cancelTransaction(req, res);
  } finally {
    req.params = originalParams;
  }
});

/* ═══════════════════════════════════════════════════════════════
 * 9) getRepStatementFull — GET /api/sales-reps/:id/statement
 * ═══════════════════════════════════════════════════════════════ */

export const getRepStatementFull = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (req.user.role === 'sales_rep' && String(id) !== String(req.user._id)) {
    throw new AppError('غير مصرح.', 403, 'FORBIDDEN');
  }

  const { from, to } = req.validatedQuery || req.query;
  const data = await commissionService.getRepStatement(id, { from, to });
  res.status(200).json({ success: true, data });
});

/* ═══════════════════════════════════════════════════════════════
 * تصدير
 * ═══════════════════════════════════════════════════════════════ */

export default {
  listSalesReps,
  getRepFull,
  upsertCommission,
  upsertTarget,
  createRepTransaction,
  approveRepTransaction,
  payRepTransaction,
  cancelRepTransaction,
  getRepStatementFull,
};