/**
 * @file dashboardService.js
 * @description
 * منطق الداشبورد التفاعلي — 10 بطاقات KPI + رسوم + جداول.
 *
 * ✅ v10.14 (2026-11-18) — #7 Dashboard الجديد:
 * - 10 بطاقات: unpaid, overdue, dueSoon, lowStock, expiringSoon, expired,
 *   pendingInstallments, installmentsDue, topSellers, bottomSellers
 * - getDashboardData يُرجع كل البيانات في استدعاء واحد
 * - كل بطاقة قابلة للنقر (تنتقل لصفحة مفلترة)
 * - topSellers/bottomSellers مع sparkline (7 أيام)
 * - فلترة زمنية: today/week/month/quarter/year/custom
 * - scope-aware (sales_rep يرى فواتيره فقط، pharmacy يرى فواتيره)
 *
 * ✅ v10.20 (2026-11-21) — Hotfix:
 * - computePendingAdjustments كانت مُعرَّفة لكن لم تُستدعَ في Promise.all
 *   → pendingAdjustments غير معرَّف في return → ReferenceError.
 * - الحل: إضافتها إلى Promise.all و destructuring بنفس الترتيب.
 */

import mongoose from 'mongoose';

import { Invoice, INVOICE_STATUSES } from '../models/Invoice.js';
import { Stock } from '../models/Stock.js';
import { Item } from '../models/Item.js';
import { CashFund } from '../models/CashFund.js';
import { BankAccount } from '../models/BankAccount.js';
import { CashTransaction, CASH_DIRECTIONS } from '../models/CashTransaction.js';
import { Settings } from '../models/Settings.js';

import { AppError } from '../middlewares/errorMiddleware.js';
import { logger } from '../utils/logger.js';

// ============================================================
// Helpers
// ============================================================

function round2(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function pctChange(prev, curr) {
  if (!prev || prev === 0) {
    return curr > 0 ? 100 : null;
  }
  return round2(((curr - prev) / prev) * 100);
}

function resolvePeriod(period, fromStr, toStr) {
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  switch (period) {
    case 'today':
      return { from: startOfToday, to: endOfToday, label: 'اليوم' };
    case 'week': {
      const d = new Date(startOfToday);
      d.setDate(d.getDate() - 6);
      return { from: d, to: endOfToday, label: 'آخر 7 أيام' };
    }
    case 'month': {
      const d = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: d, to: endOfToday, label: 'هذا الشهر' };
    }
    case 'quarter': {
      const q = Math.floor(now.getMonth() / 3);
      const d = new Date(now.getFullYear(), q * 3, 1);
      return { from: d, to: endOfToday, label: 'هذا الربع' };
    }
    case 'year': {
      const d = new Date(now.getFullYear(), 0, 1);
      return { from: d, to: endOfToday, label: 'هذه السنة' };
    }
    case 'custom': {
      if (!fromStr || !toStr) {
        throw new AppError('يجب تحديد from و to للفترة المخصصة.', 400, 'INVALID_PERIOD');
      }
      const f = new Date(fromStr);
      const t = new Date(toStr);
      if (isNaN(f.getTime()) || isNaN(t.getTime())) {
        throw new AppError('صيغة التاريخ غير صالحة.', 400, 'INVALID_DATE');
      }
      if (f > t) {
        throw new AppError('تاريخ البداية يجب أن يسبق النهاية.', 400, 'INVALID_DATE_RANGE');
      }
      return { from: f, to: t, label: 'مخصص' };
    }
    default:
      throw new AppError('فترة غير معروفة.', 400, 'INVALID_PERIOD');
  }
}

function previousPeriod(from, to) {
  const duration = to.getTime() - from.getTime();
  const prevTo = new Date(from.getTime() - 1);
  const prevFrom = new Date(prevTo.getTime() - duration);
  return { from: prevFrom, to: prevTo };
}

function buildScope(req) {
  if (!req?.user) return {};
  if (req.user.role === 'sales_rep') {
    return { salesRep: new mongoose.Types.ObjectId(req.user._id) };
  }
  if (req.user.role === 'pharmacy') {
    const customerId = req.user.linkedEntity?.id;
    if (customerId) {
      return { pharmacy: new mongoose.Types.ObjectId(customerId) };
    }
  }
  return {};
}

function invoiceBaseMatch(from, to, scope) {
  return {
    ...scope,
    invoiceDate: { $gte: from, $lte: to },
    status: { $nin: [INVOICE_STATUSES.DRAFT, INVOICE_STATUSES.CANCELLED] },
  };
}

// ============================================================
// 1) KPI المبيعات (فترة + مقارنة)
// ============================================================

async function computeSalesKPIs(from, to, scope) {
  const [result] = await Invoice.aggregate([
    { $match: invoiceBaseMatch(from, to, scope) },
    {
      $group: {
        _id: null,
        total: { $sum: '$total' },
        paid: { $sum: '$paidAmount' },
        remaining: { $sum: '$remainingAmount' },
        count: { $sum: 1 },
      },
    },
  ]);

  return {
    total: round2(result?.total || 0),
    paid: round2(result?.paid || 0),
    remaining: round2(result?.remaining || 0),
    count: result?.count || 0,
  };
}

// ============================================================
// 2) ✅ #7: بطاقة 1 — الفواتير غير المدفوعة (pending + partial)
// ============================================================

async function computeUnpaidInvoices(scope) {
  const filter = {
    ...scope,
    status: { $in: [INVOICE_STATUSES.PENDING, INVOICE_STATUSES.PARTIAL] },
    remainingAmount: { $gt: 0 },
  };

  const [result] = await Invoice.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        totalRemaining: { $sum: '$remainingAmount' },
      },
    },
  ]);

  return {
    count: result?.count || 0,
    totalRemaining: round2(result?.totalRemaining || 0),
    link: '/sales/invoices?unpaid=true',
  };
}

// ============================================================
// 3) ✅ #7: بطاقة 2 — الفواتير المتأخرة (overdue)
// ============================================================

async function computeOverdueInvoices(scope) {
  const now = new Date();
  const filter = {
    ...scope,
    status: { $in: [INVOICE_STATUSES.PENDING, INVOICE_STATUSES.PARTIAL, INVOICE_STATUSES.OVERDUE] },
    remainingAmount: { $gt: 0 },
    dueDate: { $lt: now, $ne: null },
  };

  const [result] = await Invoice.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        totalRemaining: { $sum: '$remainingAmount' },
        oldestDueDate: { $min: '$dueDate' },
      },
    },
  ]);

  const oldestDueDate = result?.oldestDueDate || null;
  const maxDaysOverdue = oldestDueDate
    ? Math.ceil((now.getTime() - new Date(oldestDueDate).getTime()) / 86400000)
    : 0;

  return {
    count: result?.count || 0,
    totalRemaining: round2(result?.totalRemaining || 0),
    maxDaysOverdue,
    link: '/sales/invoices?overdue=true',
  };
}

// ============================================================
// 4) ✅ #7: بطاقة 3 — قاربت السداد (خلال 7 أيام قادمة)
// ============================================================

async function computeDueSoonInvoices(scope) {
  const now = new Date();
  const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const filter = {
    ...scope,
    status: { $in: [INVOICE_STATUSES.PENDING, INVOICE_STATUSES.PARTIAL] },
    remainingAmount: { $gt: 0 },
    dueDate: { $gte: now, $lte: sevenDaysFromNow },
  };

  const [result] = await Invoice.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        totalRemaining: { $sum: '$remainingAmount' },
        nearestDueDate: { $min: '$dueDate' },
      },
    },
  ]);

  const nearestDueDate = result?.nearestDueDate || null;
  const minDaysUntilDue = nearestDueDate
    ? Math.ceil((new Date(nearestDueDate).getTime() - now.getTime()) / 86400000)
    : null;

  return {
    count: result?.count || 0,
    totalRemaining: round2(result?.totalRemaining || 0),
    minDaysUntilDue,
    link: '/sales/invoices?dueSoon=true',
  };
}

// ============================================================
// 5) ✅ #7: بطاقة 4 — أصناف تحت الحد الأدنى
// ============================================================

async function computeBelowReorder() {
  const items = await Item.find({ isActive: true, reorderLevel: { $gt: 0 } })
    .select('_id tradeName scientificName reorderLevel')
    .lean();

  if (items.length === 0) {
    return { count: 0, link: '/inventory/items?filter=lowStock' };
  }

  const itemIds = items.map((i) => i._id);

  const totals = await Stock.aggregate([
    { $match: { item: { $in: itemIds }, isQuarantined: false, quantity: { $gt: 0 } } },
    { $group: { _id: '$item', totalQty: { $sum: '$quantity' } } },
  ]);

  const totalByItem = new Map(totals.map((t) => [String(t._id), t.totalQty]));

  let count = 0;
  for (const item of items) {
    const totalQty = totalByItem.get(String(item._id)) || 0;
    if (totalQty <= item.reorderLevel) count += 1;
  }

  return { count, link: '/inventory/items?filter=lowStock' };
}

// ============================================================
// 6) ✅ #7: بطاقة 5 — دفعات قاربت الانتهاء (90 يوم)
// ============================================================

async function computeExpiringSoon() {
  const settings = await Settings.getSettings();
  const days = settings.inventory?.expiryWarningDays || 90;
  const threshold = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  const [result] = await Stock.aggregate([
    {
      $match: {
        quantity: { $gt: 0 },
        isQuarantined: false,
        expiry: { $gt: new Date(), $lte: threshold },
      },
    },
    { $group: { _id: null, count: { $sum: 1 }, totalQty: { $sum: '$quantity' } } },
  ]);

  return {
    count: result?.count || 0,
    totalQty: round2(result?.totalQty || 0),
    thresholdDays: days,
    link: '/inventory/stock?filter=expiring',
  };
}

// ============================================================
// 7) ✅ #7: بطاقة 6 — دفعات منتهية فعلاً
// ============================================================

async function computeExpiredBatches() {
  const [result] = await Stock.aggregate([
    {
      $match: {
        quantity: { $gt: 0 },
        isQuarantined: false,
        expiry: { $lt: new Date() },
      },
    },
    { $group: { _id: null, count: { $sum: 1 }, totalQty: { $sum: '$quantity' } } },
  ]);

  return {
    count: result?.count || 0,
    totalQty: round2(result?.totalQty || 0),
    link: '/inventory/stock?filter=expired',
  };
}

// ============================================================
// 8) ✅ #7: بطاقة أقساط (تجهيزاً لـ #3 — مؤقتاً 0 حتى تنفيذ #3)
// ============================================================

async function computeInstallmentsDue(scope) {
  const now = new Date();
  const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const invoices = await Invoice.find({
    ...scope,
    paymentType: 'installments',
    status: { $nin: [INVOICE_STATUSES.DRAFT, INVOICE_STATUSES.CANCELLED, INVOICE_STATUSES.PAID] },
    remainingAmount: { $gt: 0 },
    'installments.0': { $exists: true },
  })
    .select('installments')
    .lean();

  let totalCount = 0;
  let totalAmount = 0;
  let dueSoonCount = 0;
  let overdueCount = 0;

  for (const inv of invoices) {
    for (const inst of inv.installments || []) {
      if (inst.status === 'paid') continue;
      totalCount += 1;
      totalAmount += (inst.amount || 0) - (inst.paidAmount || 0);

      const dueDate = new Date(inst.dueDate);
      if (dueDate < now) {
        overdueCount += 1;
      } else if (dueDate <= threeDaysFromNow) {
        dueSoonCount += 1;
      }
    }
  }

  return {
    count: totalCount,
    totalAmount: round2(totalAmount),
    dueSoonCount,
    overdueCount,
    link: '/installments/due',
  };
}

/**
 * ✅ #2: مستندات ضبط معلقة للاعتماد.
 */
async function computePendingAdjustments() {
  const { StockAdjustment } = await import('../models/StockAdjustment.js');
  const [result] = await StockAdjustment.aggregate([
    { $match: { status: 'pending_approval' } },
    { $group: { _id: null, count: { $sum: 1 } } },
  ]);
  return {
    count: result?.count || 0,
    link: '/inventory/stock-adjustments?status=pending_approval',
  };
}

// ============================================================
// 9) ✅ #7: اللقطة المالية (أرصدة الصناديق + البنك)
// ============================================================

async function computeFinancialSnapshot() {
  const [funds, banks] = await Promise.all([
    CashFund.find({ isActive: true }).select('name code currentBalance isDefault').lean(),
    BankAccount.find({}).select('name bankName accountNumber currentBalance').lean(),
  ]);

  const totalCash = funds.reduce((sum, f) => sum + (f.currentBalance || 0), 0);
  const totalBank = banks.reduce((sum, b) => sum + (b.currentBalance || 0), 0);

  return {
    funds: funds.map((f) => ({
      _id: f._id,
      name: f.name,
      code: f.code,
      balance: round2(f.currentBalance || 0),
      isDefault: f.isDefault,
    })),
    banks: banks.map((b) => ({
      _id: b._id,
      name: b.name,
      bankName: b.bankName,
      accountNumber: b.accountNumber,
      balance: round2(b.currentBalance || 0),
    })),
    totalCash: round2(totalCash),
    totalBank: round2(totalBank),
    totalLiquid: round2(totalCash + totalBank),
  };
}

// ============================================================
// 10) الحركة النقدية (دخول/خروج) في الفترة
// ============================================================

async function computeCashFlow(from, to) {
  const results = await CashTransaction.aggregate([
    {
      $match: {
        isReversed: { $ne: true },
        transactionDate: { $gte: from, $lte: to },
      },
    },
    {
      $group: {
        _id: '$direction',
        total: { $sum: '$amount' },
        count: { $sum: 1 },
      },
    },
  ]);

  const byDir = results.reduce((acc, r) => {
    acc[r._id] = { total: round2(r.total), count: r.count };
    return acc;
  }, {});

  return {
    in: byDir[CASH_DIRECTIONS.IN] || { total: 0, count: 0 },
    out: byDir[CASH_DIRECTIONS.OUT] || { total: 0, count: 0 },
    net: round2((byDir[CASH_DIRECTIONS.IN]?.total || 0) - (byDir[CASH_DIRECTIONS.OUT]?.total || 0)),
  };
}

// ============================================================
// 11) رسم المبيعات اليومي (Line)
// ============================================================

async function computeSalesTrend(days, scope) {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);

  const results = await Invoice.aggregate([
    { $match: invoiceBaseMatch(start, end, scope) },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate' } },
        total: { $sum: '$total' },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const byDate = new Map(results.map((r) => [r._id, r]));
  const series = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const key = cursor.toISOString().slice(0, 10);
    const entry = byDate.get(key);
    series.push({
      date: key,
      total: round2(entry?.total || 0),
      count: entry?.count || 0,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  return series;
}

// ============================================================
// 12) توزيع المبيعات حسب التصنيف (Donut)
// ============================================================

async function computeCategoryDistribution(from, to, scope) {
  const results = await Invoice.aggregate([
    { $match: invoiceBaseMatch(from, to, scope) },
    { $unwind: '$items' },
    {
      $lookup: {
        from: 'items',
        localField: 'items.item',
        foreignField: '_id',
        as: 'itemDoc',
      },
    },
    { $unwind: '$itemDoc' },
    {
      $group: {
        _id: '$itemDoc.category',
        total: { $sum: '$items.total' },
        quantity: { $sum: '$items.quantity' },
        count: { $sum: 1 },
      },
    },
    { $sort: { total: -1 } },
  ]);

  return results.map((r) => ({
    category: r._id || 'other',
    total: round2(r.total),
    quantity: round2(r.quantity),
    count: r.count,
  }));
}

// ============================================================
// 13) توزيع المبيعات حسب المندوب (Bar)
// ============================================================

async function computeSalesByRep(from, to) {
  const results = await Invoice.aggregate([
    { $match: invoiceBaseMatch(from, to, {}) },
    {
      $group: {
        _id: '$salesRep',
        total: { $sum: '$total' },
        count: { $sum: 1 },
      },
    },
    { $sort: { total: -1 } },
    { $limit: 10 },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'rep',
      },
    },
    { $unwind: { path: '$rep', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 1,
        total: 1,
        count: 1,
        name: '$rep.name',
        email: '$rep.email',
      },
    },
  ]);

  return results.map((r) => ({
    salesRepId: r._id,
    name: r.name || '—',
    email: r.email || '',
    total: round2(r.total),
    count: r.count,
  }));
}

// ============================================================
// 14) ✅ #7: Top Sellers + Bottom Sellers (بالكمية أو القيمة)
// ============================================================

/**
 * @param {'quantity'|'value'} metric
 * @param {number} limit
 * @param {Date} from
 * @param {Date} to
 * @param {Object} scope
 * @param {'top'|'bottom'} direction
 */
async function computeSellers(metric, limit, from, to, scope, direction) {
  const sortKey = metric === 'value' ? 'totalValue' : 'totalQuantity';

  const pipeline = [
    { $match: invoiceBaseMatch(from, to, scope) },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.item',
        totalQuantity: { $sum: '$items.quantity' },
        totalValue: { $sum: '$items.total' },
        invoicesCount: { $addToSet: '$_id' },
      },
    },
    {
      $lookup: {
        from: 'items',
        localField: '_id',
        foreignField: '_id',
        as: 'item',
      },
    },
    { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        itemId: '$_id',
        tradeName: '$item.tradeName',
        scientificName: '$item.scientificName',
        category: '$item.category',
        totalQuantity: 1,
        totalValue: 1,
        invoicesCount: { $size: '$invoicesCount' },
      },
    },
    { $sort: { [sortKey]: direction === 'top' ? -1 : 1 } },
    { $limit: limit * 2 }, // نجلب ضعف العدد (للـ sparkline)
  ];

  const rows = await Invoice.aggregate(pipeline);

  // Sparkline: آخر 7 أيام لكل صنف (Top N فقط)
  const itemIds = rows.slice(0, limit).map((r) => r.itemId);
  const sparklines = await computeSparklines(itemIds, scope);

  return rows.slice(0, limit).map((r) => ({
    itemId: r.itemId,
    tradeName: r.tradeName || '—',
    scientificName: r.scientificName || '',
    category: r.category || '',
    totalQuantity: round2(r.totalQuantity),
    totalValue: round2(r.totalValue),
    invoicesCount: r.invoicesCount,
    sparkline: sparklines.get(String(r.itemId)) || [],
  }));
}

/**
 * Sparkline: مبيعات آخر 7 أيام لكل صنف.
 * @returns {Map<string, Array<{date, quantity, value}>>}
 */
async function computeSparklines(itemIds, scope) {
  if (!itemIds || itemIds.length === 0) return new Map();

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);
  const now = new Date();
  now.setHours(23, 59, 59, 999);

  const results = await Invoice.aggregate([
    {
      $match: {
        ...invoiceBaseMatch(sevenDaysAgo, now, scope),
        'items.item': { $in: itemIds },
      },
    },
    { $unwind: '$items' },
    { $match: { 'items.item': { $in: itemIds } } },
    {
      $group: {
        _id: {
          item: '$items.item',
          date: { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate' } },
        },
        quantity: { $sum: '$items.quantity' },
        value: { $sum: '$items.total' },
      },
    },
    { $sort: { '_id.date': 1 } },
  ]);

  const map = new Map();
  for (const itemId of itemIds) {
    map.set(String(itemId), []);
  }

  const byItem = new Map();
  for (const r of results) {
    const key = String(r._id.item);
    if (!byItem.has(key)) byItem.set(key, new Map());
    byItem.get(key).set(r._id.date, { quantity: r.quantity, value: round2(r.value) });
  }

  // بناء 7 نقاط لكل صنف
  for (const [itemId, dateMap] of byItem) {
    const series = [];
    const cursor = new Date(sevenDaysAgo);
    while (cursor <= now) {
      const dateStr = cursor.toISOString().slice(0, 10);
      const entry = dateMap.get(dateStr);
      series.push({
        date: dateStr,
        quantity: round2(entry?.quantity || 0),
        value: round2(entry?.value || 0),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    map.set(itemId, series);
  }

  return map;
}

// ============================================================
// 15) جداول مصغرة
// ============================================================

async function getMiniPendingInvoices(limit, scope) {
  const invoices = await Invoice.find({
    ...scope,
    status: {
      $in: [INVOICE_STATUSES.PENDING, INVOICE_STATUSES.PARTIAL, INVOICE_STATUSES.OVERDUE],
    },
    remainingAmount: { $gt: 0 },
  })
    .populate('pharmacy', 'name phone')
    .sort({ dueDate: 1 })
    .limit(limit)
    .lean();

  const now = Date.now();

  return invoices.map((inv) => ({
    _id: inv._id,
    invoiceNumber: inv.invoiceNumber,
    pharmacyName: inv.pharmacy?.name || '—',
    pharmacyPhone: inv.pharmacy?.phone || '',
    total: round2(inv.total),
    remainingAmount: round2(inv.remainingAmount),
    status: inv.status,
    dueDate: inv.dueDate,
    daysUntilDue: inv.dueDate
      ? Math.ceil((new Date(inv.dueDate).getTime() - now) / (1000 * 60 * 60 * 24))
      : null,
  }));
}

// ============================================================
// Orchestrator
// ============================================================

/**
 * جمع كل بيانات الداشبورد — 10 بطاقات + رسوم + جداول.
 */
export async function getDashboardData({
  req,
  period = 'month',
  from,
  to,
  trendDays = 30,
  lowStockLimit = 5,
  topMetric = 'value',       // ✅ #7: 'value' | 'quantity'
  topLimit = 5,              // ✅ #7
}) {
  const resolved = resolvePeriod(period, from, to);
  const prev = previousPeriod(resolved.from, resolved.to);
  const scope = buildScope(req);

  // ✅ v10.20: pendingAdjustments أُضيفت — ترتيبها في القائمتين متطابق
  const [
    currentSales,
    previousSales,
    unpaid,
    overdue,
    dueSoon,
    belowReorder,
    expiringSoon,
    expired,
    installmentsDue,
    pendingAdjustments,   // ✅ FIX: كان مفقوداً
    financialSnapshot,
    cashFlowCurrent,
    cashFlowPrevious,
    trend,
    categoryDistribution,
    salesByRep,
    pendingInvoices,
    topSellers,
    bottomSellers,
  ] = await Promise.all([
    computeSalesKPIs(resolved.from, resolved.to, scope),
    computeSalesKPIs(prev.from, prev.to, scope),
    computeUnpaidInvoices(scope),
    computeOverdueInvoices(scope),
    computeDueSoonInvoices(scope),
    computeBelowReorder(),
    computeExpiringSoon(),
    computeExpiredBatches(),
    computeInstallmentsDue(scope),
    computePendingAdjustments(),   // ✅ FIX: كانت مفقودة
    computeFinancialSnapshot(),
    computeCashFlow(resolved.from, resolved.to),
    computeCashFlow(prev.from, prev.to),
    computeSalesTrend(trendDays, scope),
    computeCategoryDistribution(resolved.from, resolved.to, scope),
    req.user.role === 'sales_rep' ? Promise.resolve([]) : computeSalesByRep(resolved.from, resolved.to),
    getMiniPendingInvoices(5, scope),
    computeSellers(topMetric, topLimit, resolved.from, resolved.to, scope, 'top'),
    computeSellers(topMetric, topLimit, resolved.from, resolved.to, scope, 'bottom'),
  ]);

  return {
    period: {
      type: period,
      label: resolved.label,
      from: resolved.from,
      to: resolved.to,
      previousFrom: prev.from,
      previousTo: prev.to,
    },
    kpis: {
      sales: {
        ...currentSales,
        previous: previousSales,
        changePercent: pctChange(previousSales.total, currentSales.total),
      },
      paid: {
        total: currentSales.paid,
        previous: previousSales.paid,
        changePercent: pctChange(previousSales.paid, currentSales.paid),
      },
      cashFlow: {
        current: cashFlowCurrent,
        previous: cashFlowPrevious,
      },
      // ✅ #7: 10 بطاقات
      cards: {
        unpaid,
        overdue,
        dueSoon,
        belowReorder,
        expiringSoon,
        expired,
        installmentsDue,
        pendingAdjustments,   // ✅ يعمل الآن
      },
      financial: financialSnapshot,
    },
    charts: {
      salesTrend: trend,
      categoryDistribution,
      salesByRep,
    },
    tables: {
      pendingInvoices,
      topSellers,
      bottomSellers,
    },
    meta: {
      generatedAt: new Date(),
      trendDays,
      topMetric,
      topLimit,
      scope: scope.salesRep ? 'sales_rep' : scope.pharmacy ? 'pharmacy' : 'all',
    },
  };
}

export default { getDashboardData };