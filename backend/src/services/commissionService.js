/**
 * @file commissionService.js
 * @description
 * خدمة العمولات والمناديب — قلب #9.
 *
 * ✅ جديد (2026-11-18) — لم يكن موجوداً.
 *
 * المبادئ:
 * - كل عملية تُنشئ SalesRepTransaction (immutable — لا تعديل).
 * - basedOn يحدد أساس الاحتساب:
 *   - subtotal: عند اعتماد الفاتورة (السلوك القديم)
 *   - collected: عند كل دفعة/قسط (default — #9)
 *   - margin: عند اعتماد الفاتورة (subtotal - COGS)
 * - حافز التحصيل: إضافي عند تحصيل مبالغ كانت متأخرة سابقاً.
 * - الأهداف: تُدار عبر SalesRepTarget + job يومي (salesRepPayrollJob).
 *
 * Public API:
 * - calculateForInvoice(invoice, user) — يُستدعى من invoiceService.createInvoice/finalizeInvoice
 * - calculateForCollection({ invoice, amount, user }) — يُستدعى من invoiceService.registerPayment
 * - getRepStatement(salesRepId, { from, to }) — كشف حساب
 * - getRepBalance(salesRepId) — الرصيد الحالي
 * - getRepCommissionSummary(salesRepId, { from, to }) — ملخص شهري
 * - createTarget, updateTarget, getActiveTarget, syncTargetAchievement
 * - getRepsOverview({ from, to }) — جدول كل المناديب (للـ Dashboard)
 */

import mongoose from 'mongoose';

import { User, USER_ROLES } from '../models/User.js';
import { Commission, COMMISSION_BASED_ON } from '../models/Commission.js';
import { SalesRepTransaction, SALES_REP_TRANSACTION_STATUSES } from '../models/SalesRepTransaction.js';
import { SalesRepTarget, TARGET_STATUSES } from '../models/SalesRepTarget.js';
import Invoice from '../models/Invoice.js';
import Customer from '../models/Customer.js';
import Settings from '../models/Settings.js';

import { AppError } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../utils/constants.js';
import logger from '../utils/logger.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/* ─────────────────────────────────────────────────────────────
 * Helpers
 * ───────────────────────────────────────────────────────────── */

/**
 * توليد رقم حركة مندوب فريد: SRT-YYYYMMDD-0001
 */
async function generateSalesRepTransactionNumber() {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `SRT-${dateStr}-`;

  const lastTx = await SalesRepTransaction.findOne({
    transactionNumber: { $regex: `^${prefix}` },
  })
    .sort({ transactionNumber: -1 })
    .select('transactionNumber')
    .lean();

  let seq = 1;
  if (lastTx?.transactionNumber) {
    const parts = lastTx.transactionNumber.split('-');
    const lastSeq = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(lastSeq)) seq = lastSeq + 1;
  }

  return `${prefix}${String(seq).padStart(4, '0')}`;
}

/**
 * حساب الرصيد الحالي للمندوب (sum(credit) - sum(debit) للحركات المعتمدة/المدفوعة فقط).
 */
async function computeBalance(salesRepId) {
  const result = await SalesRepTransaction.aggregate([
    {
      $match: {
        salesRep: new mongoose.Types.ObjectId(salesRepId),
        status: { $in: [SALES_REP_TRANSACTION_STATUSES.APPROVED, SALES_REP_TRANSACTION_STATUSES.PAID] },
      },
    },
    {
      $group: {
        _id: null,
        credit: { $sum: { $cond: [{ $eq: ['$direction', 'credit'] }, '$amount', 0] } },
        debit: { $sum: { $cond: [{ $eq: ['$direction', 'debit'] }, '$amount', 0] } },
      },
    },
  ]);

  const credit = round2(result[0]?.credit || 0);
  const debit = round2(result[0]?.debit || 0);
  return { credit, debit, net: round2(credit - debit) };
}

/**
 * حساب COGS لفاتورة (من items[].unitCost × quantity).
 */
function calculateInvoiceCOGS(invoice) {
  if (!Array.isArray(invoice.items)) return 0;
  return round2(
    invoice.items.reduce(
      (sum, it) => sum + Number(it.unitCost || 0) * Number(it.quantity || 0),
      0
    )
  );
}

/**
 * بناء وصف الحركة (يُخزَّن في السجل).
 */
function buildTransactionDescription(invoice, baseAmount, basedOn) {
  const baseLabel =
    basedOn === 'subtotal' ? 'الإجمالي' :
    basedOn === 'margin' ? 'الهامش' :
    'المُحصَّل';
  return `عمولة فاتورة ${invoice.invoiceNumber} (${baseLabel}: ${baseAmount} SDG)`;
}

/* ─────────────────────────────────────────────────────────────
 * 1) calculateForInvoice — عند اعتماد فاتورة
 * ───────────────────────────────────────────────────────────── */

/**
 * يحسب العمولة عند اعتماد فاتورة.
 * - basedOn = 'subtotal' → على invoice.subtotal
 * - basedOn = 'margin' → على invoice.subtotal - COGS
 * - basedOn = 'collected' → لا يُنشئ عمولة الآن (تُنشأ عند التحصيل)
 *                          إلا إذا كانت الفاتورة نقدية (paidAmount = total) → تُنشأ فوراً
 *
 * @returns {Promise<SalesRepTransaction|null>}
 */
export async function calculateForInvoice(invoice, user) {
  if (!invoice.salesRep) return null;

  const commissionDoc = await Commission.findOne({
    salesRep: invoice.salesRep,
    isActive: true,
  }).lean();

  if (!commissionDoc) {
    logger.debug(`[commissionService] لا commission للمندوب ${invoice.salesRep} — تخطي.`);
    return null;
  }

  const basedOn = commissionDoc.basedOn || COMMISSION_BASED_ON.COLLECTED;

  // collected → لا تُحسب الآن (إلا إذا كانت الفاتورة نقدية بالكامل)
  if (basedOn === COMMISSION_BASED_ON.COLLECTED) {
    const isPaid = invoice.paidAmount >= invoice.total - 0.01;
    if (!isPaid) {
      logger.debug(`[commissionService] فاتورة ${invoice.invoiceNumber} آجلة — العمولة عند التحصيل.`);
      return null;
    }
    // فاتورة نقدية → احسبها فوراً (collected = paidAmount)
    return createCommissionTransaction({
      invoice,
      baseAmount: invoice.paidAmount,
      basedOn: 'collected',
      commissionDoc,
      user,
    });
  }

  // subtotal or margin
  const cogs = basedOn === COMMISSION_BASED_ON.MARGIN ? calculateInvoiceCOGS(invoice) : 0;
  const baseAmount = basedOn === COMMISSION_BASED_ON.MARGIN
    ? round2(invoice.subtotal - cogs)
    : invoice.subtotal;

  if (baseAmount <= 0) {
    logger.debug(`[commissionService] baseAmount <= 0 لفاتورة ${invoice.invoiceNumber} — تخطي.`);
    return null;
  }

  return createCommissionTransaction({
    invoice,
    baseAmount,
    basedOn,
    commissionDoc,
    user,
  });
}

/* ─────────────────────────────────────────────────────────────
 * 2) createCommissionTransaction — يُنشئ SalesRepTransaction
 * ───────────────────────────────────────────────────────────── */

/**
 * ينشئ SalesRepTransaction + يحدّث invoice.commission.
 * @private
 */
async function createCommissionTransaction({ invoice, baseAmount, basedOn, commissionDoc, user }) {
  // 1) base commission
  let totalCommission = commissionDoc.calculateBaseCommission
    ? commissionDoc.calculateBaseCommission(baseAmount, 1)
    : calculateBaseCommissionLegacy(commissionDoc, baseAmount);

  // 2) tier bonus
  const tierBonus = commissionDoc.findTierBonus
    ? commissionDoc.findTierBonus(baseAmount)
    : findTierBonusLegacy(commissionDoc, baseAmount);
  if (tierBonus > 0) {
    totalCommission += round2((baseAmount * tierBonus) / 100);
  }

  if (totalCommission <= 0) {
    logger.debug(`[commissionService] عمولة = 0 لفاتورة ${invoice.invoiceNumber} — تخطي.`);
    return null;
  }

  // 3) حافز التحصيل (إذا كانت الفاتورة آجلة ودفعها متأخر)
  //    يُحسب في calculateForCollection بدلاً

  // 4) إنشاء الحركة
  const transactionNumber = await generateSalesRepTransactionNumber();

  const transaction = await SalesRepTransaction.create({
    transactionNumber,
    salesRep: invoice.salesRep,
    type: 'commission',
    direction: 'credit',
    amount: round2(totalCommission),
    description: buildTransactionDescription(invoice, baseAmount, basedOn),
    referenceType: 'Invoice',
    referenceId: invoice._id,
    transactionDate: new Date(),
    status: 'approved',
    approvedBy: user?._id || null,
    approvedAt: new Date(),
    createdBy: user?._id || null,
  });

  // 5) تحديث invoice.commission
  try {
    invoice.commission = {
      rate: commissionDoc.baseCommission === 'percentage' ? commissionDoc.baseRate : 0,
      amount: round2(totalCommission),
      transactionId: transaction._id,
      calculatedAt: new Date(),
      isPaid: false,
    };
    await invoice.save();
  } catch (err) {
    logger.warn(`[commissionService] فشل تحديث invoice.commission: ${err.message}`);
  }

  logger.info(
    `[commissionService] عمولة ${invoice.invoiceNumber}: ${totalCommission} SDG (base: ${baseAmount} — ${basedOn}) → ${transaction.transactionNumber}`
  );

  return transaction;
}

/* ─────────────────────────────────────────────────────────────
 * 3) calculateForCollection — عند تحصيل دفعة على فاتورة آجلة
 * ───────────────────────────────────────────────────────────── */

/**
 * عند تسجيل دفعة على فاتورة:
 * - إذا basedOn = 'collected' → يحسب عمولة على المبلغ المُحصَّل (جزئياً)
 * - حافز التحصيل: إذا كانت الفاتورة متأخرة (dueDate < paymentDate) → نسبة إضافية
 *
 * @param {Object} params
 * @param {Invoice} params.invoice — الفاتورة (بعد تحديثها)
 * @param {number} params.amount — المبلغ المُحصَّل
 * @param {Object} params.user
 * @returns {Promise<{commission: SalesRepTransaction|null, incentive: SalesRepTransaction|null}>}
 */
export async function calculateForCollection({ invoice, amount, user }) {
  if (!invoice.salesRep) return { commission: null, incentive: null };
  if (!Number.isFinite(amount) || amount <= 0) return { commission: null, incentive: null };

  const commissionDoc = await Commission.findOne({
    salesRep: invoice.salesRep,
    isActive: true,
  }).lean();

  if (!commissionDoc) return { commission: null, incentive: null };

  const basedOn = commissionDoc.basedOn || COMMISSION_BASED_ON.COLLECTED;
  if (basedOn !== COMMISSION_BASED_ON.COLLECTED) {
    // subtotal/margin → العمولة محسوبة عند الاعتماد — لا شيء هنا
    return { commission: null, incentive: null };
  }

  // 1) عمولة على المبلغ المُحصَّل
  const baseCommission = commissionDoc.calculateBaseCommission
    ? commissionDoc.calculateBaseCommission(amount, 0)
    : calculateBaseCommissionLegacy(commissionDoc, amount);

  let commissionTx = null;
  if (baseCommission > 0) {
    const transactionNumber = await generateSalesRepTransactionNumber();
    commissionTx = await SalesRepTransaction.create({
      transactionNumber,
      salesRep: invoice.salesRep,
      type: 'commission',
      direction: 'credit',
      amount: round2(baseCommission),
      description: `عمولة تحصيل فاتورة ${invoice.invoiceNumber} (مبلغ: ${amount} SDG)`,
      referenceType: 'Invoice',
      referenceId: invoice._id,
      transactionDate: new Date(),
      status: 'approved',
      approvedBy: user?._id || null,
      approvedAt: new Date(),
      createdBy: user?._id || null,
    });

    logger.info(
      `[commissionService] عمولة تحصيل ${invoice.invoiceNumber}: ${baseCommission} SDG → ${commissionTx.transactionNumber}`
    );
  }

  // 2) حافز التحصيل (إذا كانت متأخرة)
  const incentive = await calculateCollectIncentive({ invoice, amount, commissionDoc, user });

  return { commission: commissionTx, incentive };
}

/* ─────────────────────────────────────────────────────────────
 * 4) calculateCollectIncentive — حافز التحصيل
 * ───────────────────────────────────────────────────────────── */

/**
 * يحسب حافز التحصيل إذا كانت الدفعة على فاتورة متأخرة.
 * - النسبة: commissionDoc.collectIncentivePercent
 *            أو Settings.sales.salesRepCollectIncentivePercent
 * - يُنشئ SalesRepTransaction منفصلة (type: 'bonus')
 *
 * @private
 */
async function calculateCollectIncentive({ invoice, amount, commissionDoc, user }) {
  if (!invoice.dueDate) return null;

  const paymentDate = new Date();
  const dueDate = new Date(invoice.dueDate);
  if (paymentDate <= dueDate) return null; // لم تتأخر — لا حافز

  const settings = await Settings.getSettings();
  const incentivePercent = Number.isFinite(commissionDoc.collectIncentivePercent)
    ? commissionDoc.collectIncentivePercent
    : Number(settings.sales?.salesRepCollectIncentivePercent || 0);

  if (incentivePercent <= 0) return null;

  const incentiveAmount = round2((amount * incentivePercent) / 100);
  if (incentiveAmount <= 0) return null;

  const transactionNumber = await generateSalesRepTransactionNumber();
  const daysLate = Math.ceil((paymentDate.getTime() - dueDate.getTime()) / 86400000);

  const tx = await SalesRepTransaction.create({
    transactionNumber,
    salesRep: invoice.salesRep,
    type: 'bonus',
    direction: 'credit',
    amount: incentiveAmount,
    description: `حافز تحصيل فاتورة ${invoice.invoiceNumber} — متأخرة ${daysLate} يوم (${incentivePercent}% من ${amount} SDG)`,
    referenceType: 'Invoice',
    referenceId: invoice._id,
    transactionDate: new Date(),
    status: 'approved',
    approvedBy: user?._id || null,
    approvedAt: new Date(),
    createdBy: user?._id || null,
  });

  logger.info(
    `[commissionService] حافز تحصيل ${invoice.invoiceNumber}: ${incentiveAmount} SDG (${daysLate} يوم تأخير) → ${tx.transactionNumber}`
  );

  return tx;
}

/* ─────────────────────────────────────────────────────────────
 * 5) Legacy helpers — للتوافق مع Commission documents القديمة
 * ─────────────────────────────────────────────────────────────
 * ⚠️ Commission documents التي أُنشئت قبل #9 قد لا تحتوي methods (لأنها .lean()).
 *    هذه الدوال تُعيد الحساب يدوياً في هذه الحالة.
 * ───────────────────────────────────────────────────────────── */

function calculateBaseCommissionLegacy(commissionDoc, baseAmount, invoiceCount = 1) {
  const baseType = commissionDoc.baseCommission || 'percentage';
  const baseRate = Number(commissionDoc.baseRate) || 0;
  if (baseType === 'percentage') {
    return round2((baseAmount * baseRate) / 100);
  }
  return round2(baseRate * Math.max(1, invoiceCount));
}

function findTierBonusLegacy(commissionDoc, baseAmount) {
  if (!Array.isArray(commissionDoc.tiers)) return 0;
  for (const tier of commissionDoc.tiers) {
    if (baseAmount >= (tier.minSales || 0) && baseAmount <= (tier.maxSales || Infinity)) {
      return Number(tier.bonusRate) || 0;
    }
  }
  return 0;
}

/* ─────────────────────────────────────────────────────────────
 * 6) getRepBalance — الرصيد الحالي
 * ───────────────────────────────────────────────────────────── */

/**
 * @param {string} salesRepId
 * @returns {Promise<{credit, debit, net, pendingCommissions, pendingAdvances}>}
 */
export async function getRepBalance(salesRepId) {
  if (!salesRepId) throw new AppError('salesRepId مطلوب', 400, 'MISSING_SALES_REP_ID');

  const balance = await computeBalance(salesRepId);

  const [pending] = await SalesRepTransaction.aggregate([
    {
      $match: {
        salesRep: new mongoose.Types.ObjectId(salesRepId),
        status: SALES_REP_TRANSACTION_STATUSES.PENDING,
      },
    },
    {
      $group: {
        _id: '$type',
        total: { $sum: '$amount' },
        count: { $sum: 1 },
      },
    },
  ]).then((rows) => {
    const byType = {};
    for (const r of rows) byType[r._id] = { total: round2(r.total), count: r.count };
    return [byType];
  });

  return {
    credit: balance.credit,
    debit: balance.debit,
    net: balance.net,
    pendingCommissions: pending.commission || { total: 0, count: 0 },
    pendingAdvances: pending.advance || { total: 0, count: 0 },
    pendingSettlements: pending.settlement || { total: 0, count: 0 },
  };
}

/* ─────────────────────────────────────────────────────────────
 * 7) getRepStatement — كشف حساب شامل
 * ───────────────────────────────────────────────────────────── */

/**
 * كشف حساب مندوب (حركات + رصيد افتتاحي + رصيد ختامي).
 * @param {string} salesRepId
 * @param {{from: Date, to: Date}} params
 */
export async function getRepStatement(salesRepId, { from, to } = {}) {
  if (!salesRepId) throw new AppError('salesRepId مطلوب', 400, 'MISSING_SALES_REP_ID');

  const rep = await User.findOne({ _id: salesRepId, role: USER_ROLES.SALES_REP })
    .select('name email phone isActive')
    .lean();
  if (!rep) throw new AppError('المندوب غير موجود أو ليس مندوباً.', 404, 'SALES_REP_NOT_FOUND');

  const fromDate = from ? new Date(from) : new Date(0);
  const toDate = to ? new Date(to) : new Date();

  // الرصيد الافتتاحي (قبل from)
  const openingResult = await SalesRepTransaction.aggregate([
    {
      $match: {
        salesRep: new mongoose.Types.ObjectId(salesRepId),
        transactionDate: { $lt: fromDate },
        status: { $ne: 'cancelled' },
      },
    },
    {
      $group: {
        _id: null,
        credit: { $sum: { $cond: [{ $eq: ['$direction', 'credit'] }, '$amount', 0] } },
        debit: { $sum: { $cond: [{ $eq: ['$direction', 'debit'] }, '$amount', 0] } },
      },
    },
  ]);
  const openingBalance = round2(
    (openingResult[0]?.credit || 0) - (openingResult[0]?.debit || 0)
  );

  // الحركات في الفترة
  const txs = await SalesRepTransaction.find({
    salesRep: salesRepId,
    transactionDate: { $gte: fromDate, $lte: toDate },
    status: { $ne: 'cancelled' },
  })
    .sort({ transactionDate: 1, createdAt: 1 })
    .lean();

  let running = openingBalance;
  const lines = txs.map((t) => {
    const credit = t.direction === 'credit' ? round2(t.amount) : 0;
    const debit = t.direction === 'debit' ? round2(t.amount) : 0;
    running = round2(running + credit - debit);
    return {
      _id: t._id,
      transactionNumber: t.transactionNumber,
      date: t.transactionDate,
      type: t.type,
      direction: t.direction,
      amount: round2(t.amount),
      credit,
      debit,
      balance: running,
      description: t.description,
      status: t.status,
      referenceType: t.referenceType,
      referenceId: t.referenceId,
    };
  });

  const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
  const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));

  return {
    salesRep: {
      _id: rep._id,
      name: rep.name,
      email: rep.email,
      phone: rep.phone || '',
      isActive: rep.isActive,
    },
    period: { from: fromDate, to: toDate },
    openingBalance,
    closingBalance: running,
    totalCredit,
    totalDebit,
    lines,
    linesCount: lines.length,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 8) getRepCommissionSummary — ملخص شهري
 * ───────────────────────────────────────────────────────────── */

/**
 * ملخص العمولات لمندوب في فترة (مجمّع حسب النوع).
 */
export async function getRepCommissionSummary(salesRepId, { from, to } = {}) {
  if (!salesRepId) throw new AppError('salesRepId مطلوب', 400, 'MISSING_SALES_REP_ID');

  const fromDate = from ? new Date(from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const toDate = to ? new Date(to) : new Date();

  const byType = await SalesRepTransaction.aggregate([
    {
      $match: {
        salesRep: new mongoose.Types.ObjectId(salesRepId),
        transactionDate: { $gte: fromDate, $lte: toDate },
        status: { $ne: 'cancelled' },
      },
    },
    {
      $group: {
        _id: { type: '$type', direction: '$direction' },
        total: { $sum: '$amount' },
        count: { $sum: 1 },
      },
    },
  ]);

  const summary = {
    commission: { credit: 0, debit: 0, count: 0 },
    bonus: { credit: 0, debit: 0, count: 0 },
    advance: { credit: 0, debit: 0, count: 0 },
    expense: { credit: 0, debit: 0, count: 0 },
    settlement: { credit: 0, debit: 0, count: 0 },
    salary: { credit: 0, debit: 0, count: 0 },
  };

  for (const r of byType) {
    const type = r._id.type;
    if (!summary[type]) continue;
    summary[type][r._id.direction] = round2(r.total);
    summary[type].count += r.count;
  }

  const totalNet = Object.values(summary).reduce(
    (s, v) => s + (v.credit - v.debit),
    0
  );

  return {
    period: { from: fromDate, to: toDate },
    byType: summary,
    totalNet: round2(totalNet),
  };
}

/* ─────────────────────────────────────────────────────────────
 * 9) getRepsOverview — جدول كل المناديب (للـ Dashboard / صفحة المناديب)
 * ───────────────────────────────────────────────────────────── */

/**
 * جدول شامل لكل المناديب النشطين مع إحصائياتهم في فترة.
 * @returns {Promise<Array<{salesRep, invoicesCount, totalSales, collected, commissions, balance, target}>>}
 */
export async function getRepsOverview({ from, to } = {}) {
  const fromDate = from ? new Date(from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const toDate = to ? new Date(to) : new Date();

  const reps = await User.find({ role: USER_ROLES.SALES_REP, isActive: true })
    .select('name email phone')
    .lean();

  if (reps.length === 0) return [];

  const repIds = reps.map((r) => r._id);

  // إحصائيات الفواتير
  const invoiceStats = await Invoice.aggregate([
    {
      $match: {
        salesRep: { $in: repIds },
        invoiceDate: { $gte: fromDate, $lte: toDate },
        status: { $nin: ['draft', 'cancelled'] },
      },
    },
    {
      $group: {
        _id: '$salesRep',
        invoicesCount: { $sum: 1 },
        totalSales: { $sum: '$total' },
        collected: { $sum: '$paidAmount' },
        remaining: { $sum: '$remainingAmount' },
      },
    },
  ]);

  const salesMap = new Map(invoiceStats.map((s) => [String(s._id), s]));

  // العمولات
  const commissionStats = await SalesRepTransaction.aggregate([
    {
      $match: {
        salesRep: { $in: repIds },
        type: { $in: ['commission', 'bonus'] },
        direction: 'credit',
        transactionDate: { $gte: fromDate, $lte: toDate },
        status: { $ne: 'cancelled' },
      },
    },
    {
      $group: {
        _id: '$salesRep',
        totalCommissions: { $sum: '$amount' },
      },
    },
  ]);
  const commMap = new Map(commissionStats.map((c) => [String(c._id), c]));

  // الرصيد الحالي (كل الفترات)
  const balances = await SalesRepTransaction.aggregate([
    {
      $match: {
        salesRep: { $in: repIds },
        status: { $in: ['approved', 'paid'] },
      },
    },
    {
      $group: {
        _id: '$salesRep',
        credit: { $sum: { $cond: [{ $eq: ['$direction', 'credit'] }, '$amount', 0] } },
        debit: { $sum: { $cond: [{ $eq: ['$direction', 'debit'] }, '$amount', 0] } },
      },
    },
  ]);
  const balanceMap = new Map(
    balances.map((b) => [String(b._id), round2((b.credit || 0) - (b.debit || 0))])
  );

  // الأهداف النشطة
  const targets = await SalesRepTarget.find({
    salesRep: { $in: repIds },
    status: 'active',
    periodStart: { $lte: toDate },
    periodEnd: { $gte: fromDate },
  })
    .select('salesRep targetAmount achievedAmount periodType')
    .lean();
  const targetMap = new Map(targets.map((t) => [String(t.salesRep), t]));

  return reps.map((rep) => {
    const sales = salesMap.get(String(rep._id)) || {
      invoicesCount: 0,
      totalSales: 0,
      collected: 0,
      remaining: 0,
    };
    const comm = commMap.get(String(rep._id)) || { totalCommissions: 0 };
    const target = targetMap.get(String(rep._id)) || null;

    return {
      salesRep: {
        _id: rep._id,
        name: rep.name,
        email: rep.email,
        phone: rep.phone || '',
      },
      invoicesCount: sales.invoicesCount,
      totalSales: round2(sales.totalSales),
      collected: round2(sales.collected),
      remaining: round2(sales.remaining),
      collectPercent: sales.totalSales > 0
        ? round2((sales.collected / sales.totalSales) * 100)
        : 0,
      commissions: round2(comm.totalCommissions),
      balance: balanceMap.get(String(rep._id)) || 0,
      target: target
        ? {
            amount: round2(target.targetAmount),
            achieved: round2(target.achievedAmount),
            percent: target.targetAmount > 0
              ? round2((target.achievedAmount / target.targetAmount) * 100)
              : 0,
            periodType: target.periodType,
          }
        : null,
    };
  });
}

/* ─────────────────────────────────────────────────────────────
 * 10) SalesRepTarget — إدارة الأهداف
 * ───────────────────────────────────────────────────────────── */

/**
 * إنشاء هدف جديد.
 */
export async function createTarget({ salesRepId, periodType, periodStart, periodEnd, targetAmount, targetQuantity = 0, bonusPercent = 0, notes = '', user }) {
  if (!salesRepId || !periodType || !periodStart || !periodEnd || !targetAmount) {
    throw new AppError('بيانات الهدف ناقصة', 400, 'MISSING_TARGET_FIELDS');
  }

  const rep = await User.findOne({ _id: salesRepId, role: USER_ROLES.SALES_REP, isActive: true }).lean();
  if (!rep) throw new AppError('المندوب غير موجود أو غير نشط.', 404, 'SALES_REP_NOT_FOUND');

  // التحقق من عدم وجود هدف متداخل
  const overlapping = await SalesRepTarget.findOne({
    salesRep: salesRepId,
    periodType,
    status: { $ne: 'cancelled' },
    $or: [
      { periodStart: { $lte: new Date(periodEnd) }, periodEnd: { $gte: new Date(periodStart) } },
    ],
  }).lean();

  if (overlapping) {
    throw new AppError('يوجد هدف متداخل لنفس المندوب في نفس الفترة.', 409, 'TARGET_OVERLAP');
  }

  const target = await SalesRepTarget.create({
    salesRep: salesRepId,
    periodType,
    periodStart: new Date(periodStart),
    periodEnd: new Date(periodEnd),
    targetAmount: round2(targetAmount),
    targetQuantity: Number(targetQuantity) || 0,
    bonusPercent: Number(bonusPercent) || 0,
    notes: notes || '',
    status: 'active',
    createdBy: user?._id || null,
  });

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.CREATE,
    resource: 'SalesRepTarget',
    resourceId: target._id,
    description: `إنشاء هدف ${periodType} للمندوب ${rep.name}: ${targetAmount} SDG`,
    success: true,
  });

  return target;
}

/**
 * تحديث هدف (المبلغ، البونص، الحالة).
 */
export async function updateTarget({ targetId, updates, user }) {
  const target = await SalesRepTarget.findById(targetId);
  if (!target) throw new AppError('الهدف غير موجود.', 404, 'TARGET_NOT_FOUND');

  const allowed = ['targetAmount', 'targetQuantity', 'bonusPercent', 'notes', 'status'];
  for (const key of allowed) {
    if (updates[key] !== undefined) target[key] = updates[key];
  }
  await target.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'SalesRepTarget',
    resourceId: target._id,
    description: `تحديث هدف ${target.periodType} للمندوب: ${target.targetAmount} SDG`,
    success: true,
    meta: { changes: updates },
  });

  return target;
}

/**
 * جلب الهدف النشط الحالي لمندوب.
 */
export async function getActiveTarget(salesRepId) {
  const now = new Date();
  return SalesRepTarget.findOne({
    salesRep: salesRepId,
    status: 'active',
    periodStart: { $lte: now },
    periodEnd: { $gte: now },
  })
    .sort({ periodStart: -1 })
    .lean();
}

/**
 * مزامنة إنجاز الهدف (يُستدعى من job يومي أو عند التحصيل).
 * يحسب achievedAmount من مجموع paidAmount للفواتير في الفترة.
 */
export async function syncTargetAchievement({ targetId }) {
  const target = await SalesRepTarget.findById(targetId);
  if (!target) throw new AppError('الهدف غير موجود.', 404, 'TARGET_NOT_FOUND');

  const result = await Invoice.aggregate([
    {
      $match: {
        salesRep: target.salesRep,
        invoiceDate: { $gte: target.periodStart, $lte: target.periodEnd },
        status: { $nin: ['draft', 'cancelled'] },
      },
    },
    {
      $group: {
        _id: null,
        achievedAmount: { $sum: '$paidAmount' },
        achievedQuantity: { $sum: { $sum: '$items.quantity' } },
      },
    },
  ]);

  const achieved = result[0] || { achievedAmount: 0, achievedQuantity: 0 };

  target.achievedAmount = round2(achieved.achievedAmount);
  target.achievedQuantity = round2(achieved.achievedQuantity);

  if (target.achievedAmount >= target.targetAmount) {
    target.status = TARGET_STATUSES.ACHIEVED;
  }

  await target.save();
  return target;
}

/* ─────────────────────────────────────────────────────────────
 * 11) التصدير الافتراضي
 * ───────────────────────────────────────────────────────────── */

export default {
  calculateForInvoice,
  calculateForCollection,
  getRepBalance,
  getRepStatement,
  getRepCommissionSummary,
  getRepsOverview,
  createTarget,
  updateTarget,
  getActiveTarget,
  syncTargetAchievement,
};