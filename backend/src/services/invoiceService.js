/**
 * @file invoiceService.js
 * @description
 * منطق الفواتير (Invoice) — نقدي / آجل / أقساط.
 *
 * ✅ v10.10 (2026-11-22) — Hotfixes:
 * - createInvoice: إصلاح ReferenceError 'pharmacy is not defined'
 *   بإضافة destructuring للحقول الأساسية (pharmacy, salesRep, warehouse,
 *   items, discount, taxRate, notes).
 * - finalizeInvoice: إصلاح ReferenceError بـ installmentsMode,
 *   customInstallments, installmentsIntervalDays, firstDueDate.
 * - إضافة import Settings (كان مستخدماً في validateCreditLimit
 *   و validateMaxInvoiceValue بدون import).
 * - إضافة helper محلي userHasPermission (كان مستخدماً بدون تعريف).
 * - تقسيم importين في سطر واحد (Invoice + Customer).
 */

import Invoice, {
  PAYMENT_TYPES,
  INVOICE_STATUSES,
  INSTALLMENT_STATUSES,
} from '../models/Invoice.js';
import Customer from '../models/Customer.js';
import Commission from '../models/Commission.js';
import SalesRepTransaction from '../models/SalesRepTransaction.js';
import Settings from '../models/Settings.js';
import { Stock } from '../models/Stock.js';
import cashService from './cashService.js';
import accountingService from './accountingService.js';
import priceValidationService from './priceValidationService.js';
import { bulkIssueStock, returnStock } from './stockService.js';
import { AppError } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../utils/constants.js';
import logger from '../utils/logger.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/* ─────────────────────────────────────────────────────────────
 * 0) Helpers (صلاحيات + حسابات)
 * ───────────────────────────────────────────────────────────── */

/**
 * ✅ Hotfix: userHasPermission — helper محلي.
 * كان مستخدماً في validateCreditLimit/validateMaxInvoiceValue دون تعريف.
 * يفحص req.rolePermissions (يُملأ من authMiddleware).
 *
 * @param {Object} req
 * @param {string} permissionCode
 * @returns {boolean}
 */
const userHasPermission = (req, permissionCode) => {
  if (!req || !permissionCode) return false;
  const perms = req.rolePermissions;
  if (Array.isArray(perms)) return perms.includes(permissionCode);
  // fallback: user.permissions إن وُجد
  const userPerms = req.user?.permissions;
  return Array.isArray(userPerms) && userPerms.includes(permissionCode);
};

/**
 * يُولّد رقم فاتورة فريد: INV-YYYYMM-000001
 */
const generateInvoiceNumber = async () => {
  const now = new Date();
  const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `INV-${yyyymm}-`;

  const lastInvoice = await Invoice.findOne({
    invoiceNumber: { $regex: `^${prefix}` },
  })
    .sort({ invoiceNumber: -1 })
    .select('invoiceNumber')
    .lean();

  let sequence = 1;
  if (lastInvoice?.invoiceNumber) {
    const lastSeq = parseInt(lastInvoice.invoiceNumber.split('-')[2], 10);
    if (!Number.isNaN(lastSeq)) sequence = lastSeq + 1;
  }

  return `${prefix}${String(sequence).padStart(6, '0')}`;
};

/**
 * يُولّد رقم حركة مندوب فريد: SRT-YYYYMMDD-0001
 */
const generateSalesRepTransactionNumber = async () => {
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
};

/**
 * يحسب المجاميع من items + discount + taxRate.
 */
const calculateTotals = (items, discountAmount = 0, taxRate = 0) => {
  const subtotal = round2(
    items.reduce((sum, it) => sum + Number(it.unitPrice) * Number(it.quantity), 0)
  );
  const discount = round2(Number(discountAmount) || 0);
  const taxableAmount = round2(subtotal - discount);
  const taxAmount = round2(taxableAmount * (Number(taxRate) / 100));
  const total = round2(taxableAmount + taxAmount);
  return { subtotal, discountAmount: discount, taxAmount, total };
};

/**
 * يحسب تكلفة البضاعة المباعة من الدفعات المصروفة.
 */
const calculateIssuedCost = (issuedLots) => {
  if (!Array.isArray(issuedLots)) return 0;
  return round2(
    issuedLots.reduce(
      (sum, lot) => sum + Number(lot.unitCost || 0) * Number(lot.quantity || 0),
      0
    )
  );
};

/**
 * ✅ v10.24: دعم unitType (base/packaging/smallest)
 */
const issueStockAndBuildItems = async ({ items, warehouseId, user }) => {
  // ✅ تحويل الكميات للوحدة الأساسية
  const lines = items.map((it) => {
    const requestedBatch =
      it.batch && it.batch !== 'FEFO-AUTO' ? String(it.batch).trim().toUpperCase() : null;

    const unitType = it.unitType || 'base';
    let quantity = Number(it.quantity);
    let unitPrice = Number(it.unitPrice);
    let unitCost = Number(it.unitCost || 0);

    // ✅ تحويل للوحدة الأساسية
    if (unitType === 'packaging') {
      const contains = Number(it.units?.packaging?.contains || 1);
      quantity *= contains;
      unitPrice /= contains;
      unitCost /= contains;
    } else if (unitType === 'smallest') {
      const contains = Number(it.units?.smallest?.contains || 1);
      quantity *= contains;
      unitPrice /= contains;
      unitCost /= contains;
    }

    return {
      itemId: it.item,
      quantity,           // الكمية بالوحدة الأساسية
      batch: requestedBatch,
      _requestedUnitPrice: unitPrice,
      _unitCost: unitCost,
      _originalQuantity: Number(it.quantity),
      _originalUnit: it.unit || 'وحدة',
      _unitType: unitType,
    };
  });

  const bulkResult = await bulkIssueStock({
    warehouseId,
    lines: lines.map(({ itemId, quantity, batch }) => ({ itemId, quantity, batch })),
  });

  const issuedLots = [];
  const invoiceItems = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const result = bulkResult[i];
    const originalItem = items[i];

    const batches = Array.isArray(result?.issuedBatches) ? result.issuedBatches : [];

    if (batches.length === 0) {
      throw new AppError(
        `لم يتم صرف أي دفعة للصنف ${line.itemId}.`,
        400,
        'ISSUE_EMPTY'
      );
    }

    for (const b of batches) {
      const qty = Number(b.quantity);
      const unitCost = Number(b.unitCost || line._unitCost || 0);
      const unitPrice = line._requestedUnitPrice;
      const lineTotal = round2(qty * unitPrice);

      issuedLots.push({
        stockId: b.stockId,
        itemId: line.itemId,
        batch: b.batch,
        expiry: b.expiry,
        quantity: qty,
        unitCost,
      });

      invoiceItems.push({
        item: line.itemId,
        batch: b.batch,
        expiry: b.expiry || null,
        quantity: qty,
        unit: originalItem.unit || line._originalUnit,
        unitPrice,
        total: lineTotal,
        unitCost,
      });
    }
  }

  return { issuedLots, invoiceItems };
};

/**
 * يُرجع الدفعات المصروفة عبر returnStock (× N).
 */
const rollbackIssuedLots = async ({ issuedLots, warehouseId, user }) => {
  if (!Array.isArray(issuedLots) || issuedLots.length === 0) return;
  for (const lot of issuedLots) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await returnStock({
        itemId: lot.itemId,
        warehouseId,
        batch: lot.batch,
        quantity: lot.quantity,
        meta: { unitCost: lot.unitCost, expiry: lot.expiry, notes: 'rollback' },
      });
    } catch (err) {
      logger.error(`[invoiceService] فشل Rollback للدفعة ${lot.batch}: ${err.message}`);
    }
  }
};

/**
 * ✅ #8 — يتحقق من حد الائتمان (creditLimit).
 */
const validateCreditLimit = async ({ customer, newTotal, overrideReason, req }) => {
  if (!customer.creditLimit || customer.creditLimit <= 0) return;

  const projected = round2((customer.currentBalance || 0) + newTotal);
  if (projected <= customer.creditLimit) return;

  const settings = await Settings.getSettings();
  const enforcement = settings.sales?.creditLimitEnforcement || 'warn';

  if (enforcement === 'block') {
    throw new AppError(
      `تجاوز حد الائتمان. الحد: ${customer.creditLimit} SDG، المتوقع: ${projected} SDG. التجاوز ممنوع وفق إعدادات النظام.`,
      400,
      'CREDIT_LIMIT_EXCEEDED'
    );
  }

  // warn mode
  if (!userHasPermission(req, 'invoices.override_credit_limit')) {
    throw new AppError(
      `تجاوز حد الائتمان. الحد: ${customer.creditLimit} SDG، المتوقع: ${projected} SDG. تحتاج صلاحية "تجاوز حد الائتمان" للمتابعة.`,
      403,
      'CREDIT_LIMIT_EXCEEDED_NO_PERMISSION'
    );
  }

  if (!overrideReason || overrideReason.trim().length < 10) {
    throw new AppError(
      `تجاوز حد الائتمان. الحد: ${customer.creditLimit} SDG، المتوقع: ${projected} SDG. يتطلب سبب تجاوز (10 أحرف على الأقل).`,
      400,
      'CREDIT_LIMIT_OVERRIDE_REASON_REQUIRED'
    );
  }

  logger.warn(
    `[invoiceService] تجاوز حد الائتمان — العميل: ${customer.name} (${customer.creditLimit} → ${projected}) — السبب: ${overrideReason}`
  );
};

/**
 * ✅ #8 — يتحقق من سقف قيمة الفاتورة (Settings.sales.maxInvoiceValue).
 */
const validateMaxInvoiceValue = async ({ total, overrideReason, req }) => {
  const settings = await Settings.getSettings();
  const maxValue = Number(settings.sales?.maxInvoiceValue) || 0;
  if (maxValue <= 0) return;
  if (total <= maxValue) return;

  if (!userHasPermission(req, 'invoices.override_max_value')) {
    throw new AppError(
      `قيمة الفاتورة (${total} SDG) تتجاوز السقف المسموح (${maxValue} SDG). تحتاج صلاحية "تجاوز سقف الفاتورة" للمتابعة.`,
      403,
      'MAX_INVOICE_VALUE_EXCEEDED_NO_PERMISSION'
    );
  }

  if (!overrideReason || overrideReason.trim().length < 10) {
    throw new AppError(
      `قيمة الفاتورة (${total} SDG) تتجاوز السقف (${maxValue} SDG). يتطلب سبب تجاوز (10 أحرف على الأقل).`,
      400,
      'MAX_INVOICE_VALUE_OVERRIDE_REASON_REQUIRED'
    );
  }

  logger.warn(
    `[invoiceService] تجاوز سقف الفاتورة (${maxValue} → ${total}) — السبب: ${overrideReason}`
  );
};

/**
 * يتحقق من الأسعار عبر priceValidationService.
 */
const validatePricesOrThrow = async ({ items, warehouseId, overrideReason, req }) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('الفاتورة تحتاج بنداً واحداً على الأقل', 400, 'EMPTY_ITEMS');
  }

  // ✅ FEFO-AUTO ليس دفعة حقيقية — نجد أول دفعة صالحة (FEFO) قبل تمريره للـ validator
  const lines = await Promise.all(
    items.map(async (it) => {
      const itemId = it.item || it.itemId;
      let batchName = it.batch;

      if (!batchName || batchName === 'FEFO-AUTO') {
        const fefoBatch = await Stock.findOne({
          item: itemId,
          warehouse: warehouseId,
          quantity: { $gt: 0 },
          isQuarantined: false,
          expiry: { $gt: new Date() },
        })
          .sort({ expiry: 1 })
          .select('batch')
          .lean();

        batchName = fefoBatch?.batch || null;
      }

      if (!batchName) {
        throw new AppError(
          `لا توجد دفعات متاحة للصنف ${itemId} في المخزن المحدد.`,
          400,
          'NO_AVAILABLE_BATCH'
        );
      }

      return {
        item: itemId,
        batch: batchName,   // ✅ دائماً اسم دفعة حقيقي (أو خطأ صريح)
        unitPrice: Number(it.unitPrice),
        quantity: Number(it.quantity),
      };
    })
  );

  const result = await priceValidationService.validateInvoicePrices({
    items: lines,
    warehouseId,
    req: req || { user: null, rolePermissions: [] },
  });

  const blocked = (result.results || []).filter((r) => r.status === 'BLOCKED');
  if (blocked.length > 0) {
    const first = blocked[0];
    throw new AppError(
      first.message || 'سعر أحد البنود غير مسموح.',
      400,
      'PRICE_BLOCKED'
    );
  }

  if (result.needsOverride && (!overrideReason || overrideReason.trim().length < 5)) {
    throw new AppError(
      'أحد الأسعار أقل من الحد الموصى به. يجب إدخال سبب تجاوز (5 أحرف على الأقل).',
      400,
      'OVERRIDE_REASON_REQUIRED'
    );
  }

  return result;
};

/**
 * يُنشئ Commission + SalesRepTransaction عند الاعتماد.
 */
const createCommissionForInvoice = async (invoice, user) => {
  if (!invoice.salesRep || !invoice.items?.length) return null;

  const commissionDoc = await Commission.findOne({
    salesRep: invoice.salesRep,
    isActive: true,
  }).lean();

  if (!commissionDoc) {
    logger.debug(`[invoiceService] لا commission doc للمندوب ${invoice.salesRep} — تخطي.`);
    return null;
  }

  let totalCommission = 0;

  const baseType = commissionDoc.baseCommission || 'percentage';
  const baseRate = Number(commissionDoc.baseRate) || 0;

  if (baseType === 'percentage') {
    totalCommission += round2((invoice.subtotal * baseRate) / 100);
  } else if (baseType === 'fixed') {
    totalCommission += round2(baseRate);
  }

  if (Array.isArray(commissionDoc.tiers)) {
    for (const tier of commissionDoc.tiers) {
      if (
        invoice.subtotal >= (tier.minSales || 0) &&
        invoice.subtotal <= (tier.maxSales || Infinity)
      ) {
        totalCommission += round2(
          (invoice.subtotal * (tier.bonusRate || 0)) / 100
        );
        break;
      }
    }
  }

  if (totalCommission <= 0) {
    logger.debug(`[invoiceService] لا عمولة للفاتورة ${invoice.invoiceNumber} (totalCommission=0).`);
    return null;
  }

  const transactionNumber = await generateSalesRepTransactionNumber();

  const transaction = await SalesRepTransaction.create({
    transactionNumber,
    salesRep: invoice.salesRep,
    type: 'commission',
    direction: 'credit',
    amount: totalCommission,
    description: `عمولة فاتورة ${invoice.invoiceNumber}`,
    referenceType: 'Invoice',
    referenceId: invoice._id,
    transactionDate: new Date(),
    status: 'approved',
    approvedBy: user?._id || null,
    approvedAt: new Date(),
    createdBy: user?._id || null,
  });

  invoice.commission = {
    rate: baseType === 'percentage' ? baseRate : 0,
    amount: totalCommission,
    transactionId: transaction._id,
    calculatedAt: new Date(),
    isPaid: false,
  };
  await invoice.save();

  logger.info(
    `[invoiceService] عمولة ${invoice.invoiceNumber}: ${totalCommission} SDG (${transaction.transactionNumber})`
  );

  return transaction;
};

/**
 * يبني كائن discount المتوافق مع Invoice.js.
 */
const buildDiscountObject = ({ discount, computedAmount }) => {
  if (!discount) {
    return { type: null, value: 0, computedAmount: 0, freeItems: [] };
  }
  return {
    type: discount.type || null,
    value: Number(discount.value || 0),
    reason: discount.reason || '',
    approvedBy: discount.approvedBy || null,
    approvedAt: discount.approvedAt || null,
    computedAmount: round2(computedAmount || 0),
    freeItems: Array.isArray(discount.freeItems) ? discount.freeItems : [],
  };
};

/**
 * ✅ #3: بناء جدول الأقساط.
 */
const buildInstallments = ({
  total,
  mode = 'equal',
  customInstallments = [],
  count = 2,
  intervalDays = 30,
  firstDueDate = null,
}) => {
  const roundedTotal = round2(total);

  if (mode === 'custom') {
    if (!Array.isArray(customInstallments) || customInstallments.length < 2) {
      throw new AppError('الأقساط المخصصة تحتاج قسطين على الأقل', 400, 'INVALID_INSTALLMENTS');
    }
    const sum = round2(customInstallments.reduce((s, i) => s + Number(i.amount || 0), 0));
    if (Math.abs(sum - roundedTotal) > 0.01) {
      throw new AppError(
        `مجموع الأقساط (${sum}) لا يطابق إجمالي الفاتورة (${roundedTotal})`,
        400,
        'INSTALLMENTS_SUM_MISMATCH'
      );
    }
    return customInstallments.map((inst, idx) => ({
      index: idx + 1,
      dueDate: new Date(inst.dueDate),
      amount: round2(Number(inst.amount)),
      paidAmount: 0,
      status: INSTALLMENT_STATUSES.PENDING,
    }));
  }

  // mode === 'equal'
  if (count < 2) {
    throw new AppError('عدد الأقساط يجب أن يكون 2 على الأقل', 400, 'INVALID_INSTALLMENTS');
  }
  const perInstallment = round2(roundedTotal / count);
  const baseDate = firstDueDate
    ? new Date(firstDueDate)
    : new Date(Date.now() + intervalDays * 86400000);

  const result = [];
  let accumulated = 0;

  for (let i = 0; i < count; i += 1) {
    const isLast = i === count - 1;
    const amount = isLast ? round2(roundedTotal - accumulated) : perInstallment;
    accumulated = round2(accumulated + amount);

    const dueDate = new Date(baseDate);
    dueDate.setDate(dueDate.getDate() + i * intervalDays);

    result.push({
      index: i + 1,
      dueDate,
      amount,
      paidAmount: 0,
      status: INSTALLMENT_STATUSES.PENDING,
    });
  }

  return result;
};

/**
 * ✅ #3: توزيع دفعة على الأقساط (FIFO — الأقدم أولاً).
 */
const distributePaymentToInstallments = (installments, amount) => {
  if (!Array.isArray(installments) || installments.length === 0 || amount <= 0) {
    return { updated: [], remainingAmount: amount };
  }

  let remaining = round2(amount);
  const updated = [];

  const sorted = [...installments].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

  for (const inst of sorted) {
    if (remaining <= 0) break;
    if (inst.status === INSTALLMENT_STATUSES.PAID) continue;

    const needed = round2(inst.amount - (inst.paidAmount || 0));
    if (needed <= 0) continue;

    const pay = Math.min(needed, remaining);
    inst.paidAmount = round2((inst.paidAmount || 0) + pay);
    remaining = round2(remaining - pay);

    if (inst.paidAmount >= inst.amount - 0.01) {
      inst.status = INSTALLMENT_STATUSES.PAID;
      inst.paidAt = new Date();
    } else {
      inst.status = INSTALLMENT_STATUSES.PARTIAL;
    }

    updated.push({ index: inst.index, amount: pay });
  }

  return { updated, remainingAmount: remaining };
};

/* ─────────────────────────────────────────────────────────────
 * 1) createInvoice
 * ───────────────────────────────────────────────────────────── */

export const createInvoice = async ({ body, user, req }) => {
  // ✅ Hotfix: destructuring كامل — كان ينقصه pharmacy/salesRep/...
  const {
    pharmacy,
    salesRep,
    warehouse,
    items,
    discount,
    taxRate = 0,
    notes,
    paymentType,
    dueDate,
    totalInstallments,
    installments: customInstallments,
    installmentsMode,
    installmentsIntervalDays = 30,
    firstDueDate,
    paidAmount = 0,
    paymentMethod,
    overrideReason,
    creditOverrideReason,
    maxValueOverrideReason,
    cashFundId,
  } = body;

  // ─── 1) التحقق من الصيدلية ───
  if (!pharmacy) throw new AppError('الصيدلية مطلوبة', 400, 'MISSING_PHARMACY');
  const customer = await Customer.findById(pharmacy);
  if (!customer) throw new AppError('الصيدلية غير موجودة', 404, 'CUSTOMER_NOT_FOUND');
  if (!customer.isActive) throw new AppError('الصيدلية غير نشطة', 403, 'CUSTOMER_INACTIVE');
  if (customer.isBlocked) throw new AppError('الصيدلية محظورة', 403, 'CUSTOMER_BLOCKED');

  // ─── 2) التحقق من المخزن ───
  if (!warehouse) throw new AppError('المخزن مطلوب', 400, 'MISSING_WAREHOUSE');

  // ─── 3) التحقق من نوع الدفع ───
  if (!['cash', 'credit', 'installments'].includes(paymentType)) {
    throw new AppError('نوع الدفع غير صحيح', 400, 'INVALID_PAYMENT_TYPE');
  }
  if (paymentType === 'credit' && !dueDate) {
    throw new AppError('تاريخ الاستحقاق مطلوب للفاتورة الآجلة', 400, 'MISSING_DUE_DATE');
  }
  if (
    paymentType === 'installments' &&
    (!totalInstallments || totalInstallments < 2)
  ) {
    throw new AppError('عدد الأقساط يجب أن يكون 2 على الأقل', 400, 'INVALID_INSTALLMENTS');
  }

  // ─── 4) التحقق من الأسعار ───
  await validatePricesOrThrow({ items, warehouseId: warehouse, overrideReason, req });

  // ─── 5) حساب المجاميع الأولية + التحقق من السقف/الائتمان ───
  const provisionalItems = items.map((it) => ({
    unitPrice: Number(it.unitPrice),
    quantity: Number(it.quantity),
  }));
  const provisionalTotals = calculateTotals(
    provisionalItems,
    discount?.computedAmount || 0,
    taxRate
  );

  await validateMaxInvoiceValue({
    total: provisionalTotals.total,
    overrideReason: maxValueOverrideReason,
    req,
  });

  if (paymentType !== 'cash') {
    await validateCreditLimit({
      customer,
      newTotal: provisionalTotals.total - paidAmount,
      overrideReason: creditOverrideReason,
      req,
    });
  }

  // ─── 6) صرف المخزون + بناء items الحقيقية ───
  let issuedLots = [];
  let invoiceItems = [];

  try {
    const issueResult = await issueStockAndBuildItems({
      items,
      warehouseId: warehouse,
      user,
    });
    issuedLots = issueResult.issuedLots;
    invoiceItems = issueResult.invoiceItems;
  } catch (err) {
    throw new AppError(
      `فشل صرف المخزون: ${err.message}`,
      400,
      'STOCK_ISSUE_FAILED'
    );
  }

  // ─── 7) حساب المجاميع النهائية ───
  const { subtotal, discountAmount, taxAmount, total } = calculateTotals(
    invoiceItems,
    discount?.computedAmount || 0,
    taxRate
  );

  // ─── 8) COGS ───
  const costAmount = calculateIssuedCost(issuedLots);

  // ─── 9) توليد رقم الفاتورة ───
  const invoiceNumber = await generateInvoiceNumber();

  // ─── 10) بناء جدول الأقساط ───
  let installmentsArray = [];
  if (paymentType === PAYMENT_TYPES.INSTALLMENTS) {
    installmentsArray = buildInstallments({
      total,
      mode: installmentsMode || 'equal',
      customInstallments: customInstallments || [],
      count: totalInstallments || 2,
      intervalDays: installmentsIntervalDays,
      firstDueDate: firstDueDate || null,
    });
  }

  // ─── 11) إنشاء الفاتورة ───
  let invoice;
  try {
    invoice = await Invoice.create({
      invoiceNumber,
      pharmacy,
      salesRep: salesRep || null,
      warehouse,
      items: invoiceItems,
      subtotal,
      discount: buildDiscountObject({
        discount,
        computedAmount: discountAmount,
      }),
      taxRate,
      taxAmount,
      total,
      paidAmount: round2(paidAmount),
      remainingAmount: round2(total - paidAmount),
      paymentType,
      dueDate: dueDate || null,
      totalInstallments: totalInstallments || 0,
      installments: installmentsArray,
      paymentMethod: paymentMethod || '',
      status: 'pending',
      notes: notes || '',
      createdBy: user?._id || null,
    });
  } catch (err) {
    await rollbackIssuedLots({ issuedLots, warehouseId: warehouse, user });
    throw err;
  }

  // ─── 11.5) دفعة أولى + أقساط ───
  if (paymentType === PAYMENT_TYPES.INSTALLMENTS && paidAmount > 0) {
    distributePaymentToInstallments(invoice.installments, paidAmount);
    invoice.payments.push({
      amount: round2(paidAmount),
      method: paymentMethod || 'cash',
      paidAt: new Date(),
      recordedBy: user?._id || null,
      notes: 'دفعة مقدمة عند الإنشاء',
    });
    invoice.recalculateFromInstallments();
    await invoice.save();
  }

  // ─── 12) القيود + الحركة النقدية ───
  try {
    const remaining = round2(total - paidAmount);

    if (paidAmount > 0) {
      await cashService.createCashTransaction({
        direction: 'in',
        amount: paidAmount,
        method: paymentMethod || 'cash',
        cashFundId: paymentMethod === 'cash' ? cashFundId : null,
        bankAccountId: null,
        transactionDate: new Date(),
        description: `دفعة فاتورة ${invoiceNumber}`,
        referenceType: 'invoice',
        referenceId: invoice._id,
        user,
        skipEntry: true,
      });

      await accountingService.createSaleCashEntry({
        amount: paidAmount,
        costAmount,
        date: new Date(),
        sourceType: 'Invoice',
        sourceId: invoice._id,
        cashFundId: paymentMethod === 'cash' ? cashFundId : null,
        user,
        description: `بيع نقدي — ${invoiceNumber}`,
      });
    }

    if (remaining > 0 && paymentType !== 'cash') {
      await accountingService.createSaleCreditEntry({
        amount: remaining,
        costAmount: paidAmount > 0 ? 0 : costAmount,
        date: new Date(),
        sourceType: 'Invoice',
        sourceId: invoice._id,
        user,
        description: `بيع آجل — ${invoiceNumber}`,
      });

      await Customer.updateOne(
        { _id: pharmacy },
        { $inc: { currentBalance: remaining } }
      );
    }

    if (paidAmount === 0 && paymentType === 'cash') {
      await accountingService.createSaleCreditEntry({
        amount: total,
        costAmount,
        date: new Date(),
        sourceType: 'Invoice',
        sourceId: invoice._id,
        user,
        description: `بيع (لم يُدفع) — ${invoiceNumber}`,
      });

      await Customer.updateOne(
        { _id: pharmacy },
        { $inc: { currentBalance: total } }
      );
    }
  } catch (err) {
    try {
      await Invoice.deleteOne({ _id: invoice._id });
      await rollbackIssuedLots({ issuedLots, warehouseId: warehouse, user });
    } catch (rbErr) {
      logger.error(`[invoiceService] Rollback فشل: ${rbErr.message}`);
    }
    throw err;
  }

  // ─── 13) تحديث الحالة ───
  if (paidAmount >= total - 0.01) invoice.status = 'paid';
  else if (paidAmount > 0) invoice.status = 'partial';
  else invoice.status = 'pending';
  await invoice.save();

  // ─── 14) Commission ───
  await createCommissionForInvoice(invoice, user);

  // ─── 15) Audit ───
  await logAuditEvent({
    req: req || { user },
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Invoice',
    resourceId: invoice._id,
    description: `إنشاء فاتورة ${invoiceNumber} — ${total} SDG`,
    success: true,
    meta: {
      after: invoice.toObject(),
      override: overrideReason ? { reason: overrideReason, by: user?._id } : null,
      creditOverride: creditOverrideReason
        ? { reason: creditOverrideReason, by: user?._id }
        : null,
      maxValueOverride: maxValueOverrideReason
        ? { reason: maxValueOverrideReason, by: user?._id }
        : null,
    },
  });

  logger.info(`[invoiceService] فاتورة ${invoiceNumber} — ${total} SDG`);

  return invoice;
};

/* ─────────────────────────────────────────────────────────────
 * 2) createDraft
 * ───────────────────────────────────────────────────────────── */

export const createDraft = async ({ body, user }) => {
  const { pharmacy, salesRep, warehouse, items, discount, taxRate = 0, notes } = body;

  if (!pharmacy) throw new AppError('الصيدلية مطلوبة', 400, 'MISSING_PHARMACY');
  const customer = await Customer.findById(pharmacy);
  if (!customer) throw new AppError('الصيدلية غير موجودة', 404, 'CUSTOMER_NOT_FOUND');
  if (!customer.isActive) throw new AppError('الصيدلية غير نشطة', 403, 'CUSTOMER_INACTIVE');

  if (!warehouse) throw new AppError('المخزن مطلوب في المسودة', 400, 'MISSING_WAREHOUSE');
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('المسودة تحتاج بنداً واحداً على الأقل', 400, 'EMPTY_ITEMS');
  }

  const draftItems = items.map((it) => ({
    item: it.item || it.itemId || it.item?._id,
    batch: it.batch,
    expiry: it.expiry || null,
    quantity: Number(it.quantity),
    unit: it.unit || '',
    unitPrice: Number(it.unitPrice),
    total: Number(it.total) || round2(Number(it.quantity) * Number(it.unitPrice)),
    unitCost: Number(it.unitCost || 0),
  }));

  const { subtotal, discountAmount, taxAmount, total } = calculateTotals(
    draftItems,
    discount?.computedAmount || 0,
    taxRate
  );
  const invoiceNumber = await generateInvoiceNumber();

  const draft = await Invoice.create({
    invoiceNumber,
    pharmacy,
    salesRep: salesRep || null,
    warehouse,
    items: draftItems,
    subtotal,
    discount: buildDiscountObject({ discount, computedAmount: discountAmount }),
    taxRate,
    taxAmount,
    total,
    paidAmount: 0,
    remainingAmount: total,
    paymentType: null,
    status: 'draft',
    notes: notes || '',
    createdBy: user?._id || null,
  });

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Invoice',
    resourceId: draft._id,
    description: `إنشاء مسودة ${invoiceNumber}`,
    success: true,
    meta: { after: draft.toObject() },
  });

  return draft;
};

/* ─────────────────────────────────────────────────────────────
 * 3) updateDraft
 * ───────────────────────────────────────────────────────────── */

export const updateDraft = async ({ invoiceId, body, user }) => {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError('الفاتورة غير موجودة', 404, 'INVOICE_NOT_FOUND');
  if (invoice.status !== 'draft') {
    throw new AppError('يمكن تعديل المسودات فقط', 400, 'NOT_A_DRAFT');
  }

  const { items, discount, taxRate, notes, salesRep, warehouse } = body;

  if (body.pharmacy && String(body.pharmacy) !== String(invoice.pharmacy)) {
    throw new AppError('لا يمكن تغيير الصيدلية بعد الإنشاء', 400, 'PHARMACY_IMMUTABLE');
  }

  if (warehouse) invoice.warehouse = warehouse;
  if (salesRep !== undefined) invoice.salesRep = salesRep;
  if (notes !== undefined) invoice.notes = notes;

  if (items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError('المسودة تحتاج بنداً واحداً على الأقل', 400, 'EMPTY_ITEMS');
    }
    const draftItems = items.map((it) => ({
      item: it.item || it.itemId || it.item?._id,
      batch: it.batch,
      expiry: it.expiry || null,
      quantity: Number(it.quantity),
      unit: it.unit || '',
      unitPrice: Number(it.unitPrice),
      total: Number(it.total) || round2(Number(it.quantity) * Number(it.unitPrice)),
      unitCost: Number(it.unitCost || 0),
    }));
    invoice.items = draftItems;
    const { subtotal, discountAmount, taxAmount, total } = calculateTotals(
      draftItems,
      discount?.computedAmount || 0,
      taxRate
    );
    invoice.subtotal = subtotal;
    invoice.discount = buildDiscountObject({
      discount,
      computedAmount: discountAmount,
    });
    invoice.taxRate = taxRate || 0;
    invoice.taxAmount = taxAmount;
    invoice.total = total;
    invoice.remainingAmount = total;
  }

  await invoice.save();

  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    resourceId: invoice._id,
    description: `تعديل مسودة ${invoice.invoiceNumber}`,
    success: true,
    meta: { after: invoice.toObject() },
  });

  return invoice;
};

/* ─────────────────────────────────────────────────────────────
 * 4) finalizeInvoice
 * ───────────────────────────────────────────────────────────── */

export const finalizeInvoice = async ({ invoiceId, body, user, req }) => {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError('الفاتورة غير موجودة', 404, 'INVOICE_NOT_FOUND');
  if (invoice.status !== 'draft') {
    throw new AppError('يمكن اعتماد المسودات فقط', 400, 'NOT_A_DRAFT');
  }

  // ✅ Hotfix: destructuring كامل — كان ينقصه installmentsMode,
  // customInstallments, installmentsIntervalDays, firstDueDate
  const {
    paymentType,
    dueDate,
    totalInstallments,
    installments: customInstallments,
    installmentsMode,
    installmentsIntervalDays = 30,
    firstDueDate,
    paidAmount = 0,
    paymentMethod,
    overrideReason,
    creditOverrideReason,
    maxValueOverrideReason,
    cashFundId,
  } = body;

  // ─── 1) التحقق ───
  if (!['cash', 'credit', 'installments'].includes(paymentType)) {
    throw new AppError('نوع الدفع غير صحيح', 400, 'INVALID_PAYMENT_TYPE');
  }
  if (paymentType === 'credit' && !dueDate) {
    throw new AppError('تاريخ الاستحقاق مطلوب', 400, 'MISSING_DUE_DATE');
  }
  if (
    paymentType === 'installments' &&
    (!totalInstallments || totalInstallments < 2)
  ) {
    throw new AppError('عدد الأقساط يجب أن يكون 2 على الأقل', 400, 'INVALID_INSTALLMENTS');
  }

  // ─── 2أ) التحقق من سقف الفاتورة ───
  await validateMaxInvoiceValue({
    total: invoice.total,
    overrideReason: maxValueOverrideReason,
    req,
  });

  // ─── 2ب) التحقق من الائتمان ───
  const customer = await Customer.findById(invoice.pharmacy);
  if (paymentType !== 'cash') {
    await validateCreditLimit({
      customer,
      newTotal: invoice.total - paidAmount,
      overrideReason: creditOverrideReason,
      req,
    });
  }

  // ─── 3) التحقق من الأسعار ───
  await validatePricesOrThrow({
    items: invoice.items,
    warehouseId: invoice.warehouse,
    overrideReason,
    req,
  });

  // ─── 4) صرف المخزون ───
  const { issuedLots, invoiceItems } = await issueStockAndBuildItems({
    items: invoice.items.map((it) => ({
      item: it.item,
      batch: it.batch,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      unitCost: it.unitCost,
    })),
    warehouseId: invoice.warehouse,
    user,
  });

  const costAmount = calculateIssuedCost(issuedLots);

  // ─── 5) بناء الأقساط ───
  let installmentsArray = [];
  if (paymentType === PAYMENT_TYPES.INSTALLMENTS) {
    installmentsArray = buildInstallments({
      total: invoice.total,
      mode: installmentsMode || 'equal',
      customInstallments: customInstallments || [],
      count: totalInstallments || 2,
      intervalDays: installmentsIntervalDays,
      firstDueDate: firstDueDate || null,
    });
  }

  // ─── 6) تحديث الفاتورة ───
  invoice.items = invoiceItems;
  invoice.paymentType = paymentType;
  invoice.dueDate = dueDate || null;
  invoice.totalInstallments = totalInstallments || 0;
  invoice.installments = installmentsArray;
  invoice.paidAmount = round2(paidAmount);
  invoice.remainingAmount = round2(invoice.total - paidAmount);
  invoice.paymentMethod = paymentMethod || '';
  invoice.finalizedBy = user?._id || null;
  invoice.finalizedAt = new Date();

  if (paymentType === PAYMENT_TYPES.INSTALLMENTS && paidAmount > 0) {
    distributePaymentToInstallments(invoice.installments, paidAmount);
    invoice.payments.push({
      amount: round2(paidAmount),
      method: paymentMethod || 'cash',
      paidAt: new Date(),
      recordedBy: user?._id || null,
      notes: 'دفعة مقدمة عند الاعتماد',
    });
    invoice.recalculateFromInstallments();
  }

  await invoice.save();

  // ─── 7) القيود + الحركة النقدية ───
  try {
    const remaining = round2(invoice.total - paidAmount);

    if (paidAmount > 0) {
      await cashService.createCashTransaction({
        direction: 'in',
        amount: paidAmount,
        method: paymentMethod || 'cash',
        cashFundId: paymentMethod === 'cash' ? cashFundId : null,
        bankAccountId: null,
        transactionDate: new Date(),
        description: `دفعة فاتورة ${invoice.invoiceNumber}`,
        referenceType: 'invoice',
        referenceId: invoice._id,
        user,
        skipEntry: true,
      });

      await accountingService.createSaleCashEntry({
        amount: paidAmount,
        costAmount,
        date: new Date(),
        sourceType: 'Invoice',
        sourceId: invoice._id,
        cashFundId: paymentMethod === 'cash' ? cashFundId : null,
        user,
        description: `بيع نقدي — ${invoice.invoiceNumber}`,
      });
    }

    if (remaining > 0 && paymentType !== 'cash') {
      await accountingService.createSaleCreditEntry({
        amount: remaining,
        costAmount: paidAmount > 0 ? 0 : costAmount,
        date: new Date(),
        sourceType: 'Invoice',
        sourceId: invoice._id,
        user,
        description: `بيع آجل — ${invoice.invoiceNumber}`,
      });

      await Customer.updateOne(
        { _id: invoice.pharmacy },
        { $inc: { currentBalance: remaining } }
      );
    }

    if (paidAmount === 0 && paymentType === 'cash') {
      await accountingService.createSaleCreditEntry({
        amount: invoice.total,
        costAmount,
        date: new Date(),
        sourceType: 'Invoice',
        sourceId: invoice._id,
        user,
        description: `بيع (لم يُدفع) — ${invoice.invoiceNumber}`,
      });

      await Customer.updateOne(
        { _id: invoice.pharmacy },
        { $inc: { currentBalance: invoice.total } }
      );
    }
  } catch (err) {
    invoice.status = 'draft';
    await invoice.save();
    await rollbackIssuedLots({
      issuedLots,
      warehouseId: invoice.warehouse,
      user,
    });
    throw err;
  }

  // ─── 8) الحالة ───
  if (paidAmount >= invoice.total - 0.01) invoice.status = 'paid';
  else if (paidAmount > 0) invoice.status = 'partial';
  else invoice.status = 'pending';
  await invoice.save();

  // ─── 9) Commission ───
  await createCommissionForInvoice(invoice, user);

  // ─── 10) Audit ───
  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    resourceId: invoice._id,
    description: `اعتماد فاتورة ${invoice.invoiceNumber}`,
    success: true,
    meta: {
      after: invoice.toObject(),
      creditOverride: creditOverrideReason
        ? { reason: creditOverrideReason, by: user?._id }
        : null,
      maxValueOverride: maxValueOverrideReason
        ? { reason: maxValueOverrideReason, by: user?._id }
        : null,
    },
  });

  return invoice;
};

/* ─────────────────────────────────────────────────────────────
 * 5) registerPayment
 * ───────────────────────────────────────────────────────────── */

export const registerPayment = async ({
  invoiceId,
  amount,
  paymentMethod,
  cashFundId,
  installmentIndex = null,
  notes = '',
  user,
  req,
}) => {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError('الفاتورة غير موجودة', 404, 'INVOICE_NOT_FOUND');
  if (invoice.status === 'draft') {
    throw new AppError('لا يمكن الدفع على مسودة', 409, 'INVOICE_IS_DRAFT');
  }
  if (invoice.status === 'cancelled') {
    throw new AppError('الفاتورة ملغاة', 409, 'INVOICE_CANCELLED');
  }
  if (invoice.status === 'paid') {
    throw new AppError('الفاتورة مدفوعة بالكامل', 409, 'INVOICE_ALREADY_PAID');
  }

  const remaining = round2(invoice.total - invoice.paidAmount);
  if (amount > remaining + 0.01) {
    throw new AppError(
      `المبلغ يتجاوز المتبقي (${remaining} SDG)`,
      400,
      'AMOUNT_EXCEEDS_REMAINING'
    );
  }

  await cashService.createCashTransaction({
    direction: 'in',
    amount,
    method: paymentMethod || 'cash',
    cashFundId: paymentMethod === 'cash' ? cashFundId : null,
    bankAccountId: null,
    transactionDate: new Date(),
    description: `دفعة على فاتورة ${invoice.invoiceNumber}${installmentIndex ? ` (قسط ${installmentIndex})` : ''}`,
    referenceType: 'invoice',
    referenceId: invoice._id,
    user,
    skipEntry: true,
  });

  await accountingService.createCustomerPaymentEntry({
    amount,
    paymentMethod: paymentMethod || 'cash',
    date: new Date(),
    sourceType: 'Invoice',
    sourceId: invoice._id,
    cashFundId: paymentMethod === 'cash' ? cashFundId : null,
    bankAccountId: null,
    user,
    description: `تحصيل دفعة — ${invoice.invoiceNumber}`,
  });

  invoice.payments.push({
    amount: round2(amount),
    method: paymentMethod || 'cash',
    paidAt: new Date(),
    installmentIndex: installmentIndex || null,
    recordedBy: user?._id || null,
    notes: notes || '',
  });

  if (invoice.paymentType === PAYMENT_TYPES.INSTALLMENTS && Array.isArray(invoice.installments)) {
    if (installmentIndex) {
      const inst = invoice.installments.find((i) => i.index === installmentIndex);
      if (!inst) {
        throw new AppError(`القسط ${installmentIndex} غير موجود`, 404, 'INSTALLMENT_NOT_FOUND');
      }
      inst.paidAmount = round2((inst.paidAmount || 0) + amount);
      inst.paidAt = new Date();
      inst.status = inst.paidAmount >= inst.amount - 0.01
        ? INSTALLMENT_STATUSES.PAID
        : INSTALLMENT_STATUSES.PARTIAL;
    } else {
      distributePaymentToInstallments(invoice.installments, amount);
    }
    invoice.recalculateFromInstallments();
  } else {
    invoice.paidAmount = round2(invoice.paidAmount + amount);
    invoice.remainingAmount = round2(invoice.total - invoice.paidAmount);
    if (invoice.paidAmount >= invoice.total - 0.01) {
      invoice.status = 'paid';
      invoice.paidAt = new Date();
    } else {
      invoice.status = 'partial';
    }
  }

  await invoice.save();

  await Customer.updateOne(
    { _id: invoice.pharmacy },
    { $inc: { currentBalance: -amount } }
  );

  try {
    const commissionService = await import('./commissionService.js');
    await commissionService.calculateForCollection({
      invoice,
      amount,
      user,
    });
  } catch (commErr) {
    logger.warn(`[invoiceService] فشل حساب العمولة: ${commErr.message}`);
  }

  await logAuditEvent({
    req: req || { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    resourceId: invoice._id,
    description: `دفعة ${amount} SDG على ${invoice.invoiceNumber}${installmentIndex ? ` (قسط ${installmentIndex})` : ''}`,
    success: true,
  });

  return invoice;
};

/* ─────────────────────────────────────────────────────────────
 * 6) cancelInvoice
 * ───────────────────────────────────────────────────────────── */

export const cancelInvoice = async ({ invoiceId, reason, user }) => {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new AppError('الفاتورة غير موجودة', 404, 'INVOICE_NOT_FOUND');
  if (invoice.status === 'cancelled') {
    throw new AppError('الفاتورة ملغاة مسبقاً', 409, 'ALREADY_CANCELLED');
  }
  if (invoice.paidAmount > 0) {
    throw new AppError(
      'لا يمكن إلغاء فاتورة مدفوعة — استخدم مرتجع بيع بدلاً',
      409,
      'INVOICE_HAS_PAYMENTS'
    );
  }

  // ─── 1) عكس Stock ───
  if (invoice.items?.length > 0) {
    for (const it of invoice.items) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await returnStock({
          itemId: it.item,
          warehouseId: invoice.warehouse,
          batch: it.batch,
          quantity: it.quantity,
          meta: {
            unitCost: it.unitCost || 0,
            expiry: it.expiry,
            notes: `cancel: ${invoice.invoiceNumber}`,
          },
        });
      } catch (err) {
        logger.warn(`[invoiceService] فشل إرجاع Stock (${it.batch}): ${err.message}`);
      }
    }
  }

  // ─── 1.5) عكس الدفعات ───
  if (Array.isArray(invoice.payments) && invoice.payments.length > 0) {
    for (const payment of invoice.payments) {
      if (!payment.isReversed) {
        payment.isReversed = true;
        payment.reversedBy = user?._id || null;
        payment.reverseReason = `إلغاء فاتورة: ${reason || ''}`.trim();
      }
    }
  }

  // ─── 1.6) عكس المدفوع من العميل ───
  if (invoice.paidAmount > 0) {
    await Customer.updateOne(
      { _id: invoice.pharmacy },
      { $inc: { currentBalance: -invoice.paidAmount } }
    );
  }

  // ─── 2) عكس رصيد العميل ───
  const remaining = round2(invoice.total - invoice.paidAmount);
  if (remaining > 0 && invoice.paymentType !== 'cash') {
    await Customer.updateOne(
      { _id: invoice.pharmacy },
      { $inc: { currentBalance: -remaining } }
    );
  }

  // ─── 3) عكس القيود ───
  try {
    const entries = await accountingService.getEntriesBySource({
      sourceType: 'Invoice',
      sourceId: invoice._id,
    });
    for (const entry of entries) {
      // eslint-disable-next-line no-await-in-loop
      await accountingService.reverseEntry({
        entryId: entry._id,
        user,
        reason: `إلغاء فاتورة ${invoice.invoiceNumber}: ${reason || ''}`.trim(),
      });
    }
  } catch (err) {
    logger.warn(`[invoiceService] فشل عكس قيود الفاتورة: ${err.message}`);
  }

  // ─── 4) الحالة ───
  invoice.status = 'cancelled';
  invoice.cancelledAt = new Date();
  invoice.cancelledBy = user?._id || null;
  invoice.cancelReason = reason || '';
  await invoice.save();

  // ─── 5) Audit ───
  await logAuditEvent({
    req: { user },
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    resourceId: invoice._id,
    description: `إلغاء فاتورة ${invoice.invoiceNumber} — ${reason || ''}`,
    success: true,
  });

  return invoice;
};

export default {
  createInvoice,
  createDraft,
  updateDraft,
  finalizeInvoice,
  registerPayment,
  cancelInvoice,
};