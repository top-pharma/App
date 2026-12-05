/**
 * @file customerController.js
 * @description
 * منطق إدارة الصيدليات (CRUD + Block/Unblock + Stubs للـ Phase 2).
 *
 * ✅ v25.1 (2026-12-05):
 * - إضافة deleteCustomerPermanently (حذف نهائي — بدون فواتير/مرتجعات/رصيد).
 * - إضافة فحص ملكية (IDOR fix) في getCustomerInvoices + getCustomerReturns.
 * - getCustomerInvoices + getCustomerReturns فعّالة (Phase 2 مكتمل).
 *
 * لماذا هذا الملف؟
 * - كل العملاء صيدليات (لا عميل عابر).
 * - assignedSalesRep إلزامي — نتحقق من أنه User بدور sales_rep ونشط.
 * - sales_rep يرى صيدلياته فقط (عبر req.scope.salesRepId).
 * - pharmacy يرى نفسه فقط (عبر linkedEntity).
 */

import mongoose from 'mongoose';

import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { Customer, CUSTOMER_TYPES } from '../models/Customer.js';
import { User, USER_ROLES } from '../models/User.js';
import { AppError, asyncHandler } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import Invoice from '../models/Invoice.js';
import CustomerReturn from '../models/CustomerReturn.js';

// ============================================================
// Helpers
// ============================================================

/**
 * بناء استجابة موحّدة للعميل.
 * @param {import('mongoose').Document} customer
 * @returns {Object}
 */
const buildCustomerPayload = (customer) => ({
  id: customer._id,
  name: customer.name,
  type: customer.type,
  code: customer.code,
  ownerName: customer.ownerName || '',
  phone: customer.phone || '',
  phone2: customer.phone2 || '',
  email: customer.email || '',
  address: customer.address || '',
  city: customer.city || '',
  taxNumber: customer.taxNumber || '',
  commercialRegister: customer.commercialRegister || '',
  creditLimit: customer.creditLimit || 0,
  currentBalance: customer.currentBalance || 0,
  paymentTerms: customer.paymentTerms ?? 30,
  returnGracePeriod: customer.returnGracePeriod ?? 7,
  assignedSalesRep: customer.assignedSalesRep || null,
  isActive: Boolean(customer.isActive),
  isBlocked: Boolean(customer.isBlocked),
  blockReason: customer.blockReason || '',
  notes: customer.notes || '',
  userAccount: customer.userAccount || null,
  createdAt: customer.createdAt,
  updatedAt: customer.updatedAt,
});

/**
 * التحقق من أن المندوب موجود ونشط وبدور sales_rep.
 * @param {string} salesRepId
 * @returns {Promise<import('mongoose').Document>}
 * @throws {AppError} SALES_REP_NOT_FOUND
 */
const ensureSalesRepValid = async (salesRepId) => {
  const rep = await User.findOne({
    _id: salesRepId,
    role: USER_ROLES.SALES_REP,
    isActive: true,
  })
    .select('_id name email')
    .lean();
  if (!rep) {
    throw new AppError(
      'المندوب غير موجود أو معطّل أو ليس بدور مندوب.',
      400,
      'SALES_REP_NOT_FOUND'
    );
  }
  return rep;
};

/**
 * ✅ إصلاح أمني (IDOR): فحص ملكية المندوب للصيدلية.
 * يُستخدم في الدوال التي لا تمر عبر scope كامل (invoices/returns).
 * @param {Object} req
 * @param {string} customerId
 * @throws {AppError} FORBIDDEN
 */
const assertSalesRepOwnsCustomer = async (req, customerId) => {
  if (!req.scope?.salesRepId) return; // admin/accountant → لا فحص

  const owned = await Customer.findOne({
    _id: customerId,
    assignedSalesRep: req.scope.salesRepId,
  })
    .select('_id')
    .lean();

  if (!owned) {
    throw new AppError(
      'لا تملك صلاحية الوصول لهذه الصيدلية.',
      403,
      'FORBIDDEN'
    );
  }
};

// ============================================================
// 1) القراءة
// ============================================================

/**
 * GET /api/customers
 *
 * ملاحظة: Sales_rep يرى صيدلياته فقط (عبر req.scope.salesRepId).
 *
 * @type {import('express').RequestHandler}
 */
export const listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, search, city, isActive, isBlocked, assignedSalesRep, sortBy, sortOrder } =
    req.validatedQuery || req.query;

  const filter = {};

  // Sales_rep scope.
  if (req.scope?.salesRepId) {
    filter.assignedSalesRep = req.scope.salesRepId;
  } else if (assignedSalesRep) {
    filter.assignedSalesRep = assignedSalesRep;
  }

  if (city) filter.city = city;
  if (typeof isActive === 'boolean') filter.isActive = isActive;
  if (typeof isBlocked === 'boolean') filter.isBlocked = isBlocked;

  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: rx },
      { code: rx },
      { phone: rx },
      { ownerName: rx },
      { city: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  const [customers, total] = await Promise.all([
    Customer.find(filter)
      .populate('assignedSalesRep', 'name email')
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(limit),
    Customer.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      items: customers.map(buildCustomerPayload),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNext: skip + customers.length < total,
        hasPrev: page > 1,
      },
    },
  });
});

/**
 * GET /api/customers/:id
 *
 * @type {import('express').RequestHandler}
 */
export const getCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id).populate(
    'assignedSalesRep',
    'name email'
  );

  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  // Sales_rep scope: التحقق من الملكية.
  if (
    req.scope?.salesRepId &&
    String(customer.assignedSalesRep?._id) !== String(req.scope.salesRepId)
  ) {
    throw new AppError('لا تملك صلاحية الوصول لهذه الصيدلية.', 403, 'FORBIDDEN');
  }

  return res.status(200).json({
    success: true,
    data: buildCustomerPayload(customer),
  });
});

// ============================================================
// 2) الإنشاء
// ============================================================

/**
 * POST /api/customers
 *
 * @type {import('express').RequestHandler}
 */
export const createCustomer = asyncHandler(async (req, res) => {
  const data = req.body;

  // نتحقق من المندوب.
  await ensureSalesRepValid(data.assignedSalesRep);

  const customer = await Customer.create({
    name: data.name,
    type: CUSTOMER_TYPES.PHARMACY,
    ownerName: data.ownerName || '',
    phone: data.phone,
    phone2: data.phone2 || '',
    email: data.email || '',
    address: data.address || '',
    city: data.city || '',
    taxNumber: data.taxNumber || '',
    commercialRegister: data.commercialRegister || '',
    creditLimit: data.creditLimit ?? 0,
    currentBalance: 0,
    paymentTerms: data.paymentTerms ?? 30,
    returnGracePeriod: data.returnGracePeriod ?? 7,
    assignedSalesRep: data.assignedSalesRep,
    isActive: true,
    isBlocked: false,
    notes: data.notes || '',
    createdBy: req.user._id,
  });

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Customer',
    resourceId: customer._id,
    description: `إنشاء صيدلية: ${customer.name} (${customer.code})`,
    success: true,
    meta: {
      after: {
        name: customer.name,
        code: customer.code,
        phone: customer.phone,
        assignedSalesRep: customer.assignedSalesRep,
      },
    },
  });

  const populated = await customer.populate('assignedSalesRep', 'name email');

  return res.status(201).json({
    success: true,
    data: buildCustomerPayload(populated),
  });
});

// ============================================================
// 3) التعديل
// ============================================================

/**
 * PATCH /api/customers/:id
 *
 * @type {import('express').RequestHandler}
 */
export const updateCustomer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updates = req.body;

  const customer = await Customer.findById(id);

  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  const before = {
    name: customer.name,
    phone: customer.phone,
    assignedSalesRep: customer.assignedSalesRep,
    creditLimit: customer.creditLimit,
    isActive: customer.isActive,
    isBlocked: customer.isBlocked,
  };

  // إن تغيّر المندوب → نتحقق.
  if (
    updates.assignedSalesRep &&
    String(updates.assignedSalesRep) !== String(customer.assignedSalesRep)
  ) {
    await ensureSalesRepValid(updates.assignedSalesRep);
  }

  // عند الحظر، blockReason مطلوب.
  if (updates.isBlocked === true && !updates.blockReason && !customer.blockReason) {
    throw new AppError(
      'يجب إدخال سبب الحظر عند حظر الصيدلية.',
      400,
      'BLOCK_REASON_REQUIRED'
    );
  }

  // عند إلغاء الحظر → نمسح السبب.
  if (updates.isBlocked === false) {
    customer.blockReason = '';
  }

  const allowedFields = [
    'name',
    'ownerName',
    'phone',
    'phone2',
    'email',
    'address',
    'city',
    'taxNumber',
    'commercialRegister',
    'creditLimit',
    'paymentTerms',
    'returnGracePeriod',
    'assignedSalesRep',
    'isActive',
    'isBlocked',
    'blockReason',
    'notes',
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      customer[field] = updates[field];
    }
  }

  await customer.save();

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Customer',
    resourceId: customer._id,
    description: `تعديل صيدلية: ${customer.name}`,
    success: true,
    meta: {
      before,
      after: {
        name: customer.name,
        phone: customer.phone,
        assignedSalesRep: customer.assignedSalesRep,
        creditLimit: customer.creditLimit,
        isActive: customer.isActive,
        isBlocked: customer.isBlocked,
      },
    },
  });

  const populated = await customer.populate('assignedSalesRep', 'name email');

  return res.status(200).json({
    success: true,
    data: buildCustomerPayload(populated),
  });
});

// ============================================================
// 4) الحذف (Soft Delete)
// ============================================================

/**
 * DELETE /api/customers/:id
 *
 * @type {import('express').RequestHandler}
 */
export const deleteCustomer = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const customer = await Customer.findById(id);

  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  if (!customer.isActive) {
    return res.status(200).json({
      success: true,
      data: { message: 'الصيدلية معطّلة بالفعل.' },
    });
  }

  // رصيد غير صفري → نمنع.
  if (Math.abs(customer.currentBalance || 0) > 0.01) {
    throw new AppError(
      `لا يمكن تعطيل الصيدلية — لديها رصيد ${customer.currentBalance}.`,
      409,
      'CUSTOMER_HAS_BALANCE'
    );
  }

  customer.isActive = false;
  await customer.save();

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.DELETE,
    resource: 'Customer',
    resourceId: customer._id,
    description: `تعطيل صيدلية: ${customer.name}`,
    success: true,
    meta: {
      before: { name: customer.name, code: customer.code, isActive: true },
      after: { isActive: false },
    },
  });

  return res.status(200).json({
    success: true,
    data: { message: 'تم تعطيل الصيدلية.' },
  });
});

// ============================================================
// 4.b) الحذف النهائي (Hard Delete) — ✅ v25.1
// ============================================================

/**
 * DELETE /api/customers/:id/permanent
 * حذف نهائي — فقط إذا لم تكن هناك فواتير/مرتجعات/رصيد.
 *
 * @type {import('express').RequestHandler}
 */
export const deleteCustomerPermanently = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const customer = await Customer.findById(id);

  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  // 1. فحص الفواتير
  const invoiceCount = await Invoice.countDocuments({ pharmacy: customer._id });
  if (invoiceCount > 0) {
    throw new AppError(
      `لا يمكن الحذف النهائي — توجد ${invoiceCount} فاتورة مرتبطة بالصيدلية.`,
      409,
      'CUSTOMER_HAS_INVOICES'
    );
  }

  // 2. فحص المرتجعات
  const returnCount = await CustomerReturn.countDocuments({ pharmacy: customer._id });
  if (returnCount > 0) {
    throw new AppError(
      `لا يمكن الحذف النهائي — توجد ${returnCount} مرتجع مرتبط بالصيدلية.`,
      409,
      'CUSTOMER_HAS_RETURNS'
    );
  }

  // 3. فحص الرصيد
  if (Math.abs(customer.currentBalance || 0) > 0.01) {
    throw new AppError(
      `لا يمكن الحذف النهائي — الرصيد (${customer.currentBalance}) غير صفري.`,
      409,
      'CUSTOMER_HAS_BALANCE'
    );
  }

  // 4. الحذف النهائي
  await Customer.findByIdAndDelete(id);

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.DELETE,
    resource: 'Customer',
    resourceId: id,
    description: `حذف نهائي لصيدلية: ${customer.name} (${customer.code})`,
    success: true,
    meta: {
      deleted: buildCustomerPayload(customer),
    },
  });

  return res.status(200).json({
    success: true,
    data: { message: 'تم حذف الصيدلية نهائياً.' },
  });
});

// ============================================================
// 5) الفواتير + المرتجعات (Phase 2 — فعّالة) + Balance
// ============================================================

/**
 * GET /api/customers/:id/invoices
 * الفواتير الفعلية للصيدلية (Phase 2).
 *
 * @type {import('express').RequestHandler}
 */
export const getCustomerInvoices = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 20 } = req.validatedQuery || req.query;

  const customer = await Customer.findById(id).select('_id');
  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  // ✅ إصلاح أمني (IDOR): فحص ملكية المندوب
  await assertSalesRepOwnsCustomer(req, id);

  const filter = { pharmacy: customer._id };
  const skip = (Number(page) - 1) * Number(limit);

  const [invoices, total] = await Promise.all([
    Invoice.find(filter)
      .populate('salesRep', 'name email')
      .sort({ invoiceDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      items: invoices,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
        hasNext: skip + invoices.length < total,
        hasPrev: Number(page) > 1,
      },
    },
  });
});

/**
 * GET /api/customers/:id/returns
 * المرتجعات الفعلية للصيدلية.
 *
 * @type {import('express').RequestHandler}
 */
export const getCustomerReturns = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 20 } = req.validatedQuery || req.query;

  const customer = await Customer.findById(id).select('_id');
  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  // ✅ إصلاح أمني (IDOR): فحص ملكية المندوب
  await assertSalesRepOwnsCustomer(req, id);

  const filter = { pharmacy: customer._id };
  const skip = (Number(page) - 1) * Number(limit);

  const [returns, total] = await Promise.all([
    CustomerReturn.find(filter)
      .sort({ returnDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    CustomerReturn.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      items: returns,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
        hasNext: skip + returns.length < total,
        hasPrev: Number(page) > 1,
      },
    },
  });
});

/**
 * GET /api/customers/:id/balance
 * يُرجع الرصيد الحقيقي + المتاح (creditLimit - currentBalance).
 *
 * @type {import('express').RequestHandler}
 */
export const getCustomerBalance = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id).select(
    'name code currentBalance creditLimit isBlocked isActive'
  );

  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  const currentBalance = customer.currentBalance || 0;
  const creditLimit = customer.creditLimit || 0;
  const available = creditLimit > 0 ? Math.max(0, creditLimit - currentBalance) : 0;

  return res.status(200).json({
    success: true,
    data: {
      customer: {
        id: customer._id,
        name: customer.name,
        code: customer.code,
      },
      currentBalance,
      creditLimit,
      available,
      isBlocked: Boolean(customer.isBlocked),
      isActive: Boolean(customer.isActive),
    },
  });
});

/**
 * GET /api/customers/:id/statement
 * TODO: Phase 2 — كشف حساب كامل (فواتير + دفعات + مرتجعات).
 *
 * @type {import('express').RequestHandler}
 */
export const getCustomerStatement = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id).select('_id');
  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  // ✅ فحص ملكية المندوب (نفس النمط)
  await assertSalesRepOwnsCustomer(req, req.params.id);

  return res.status(200).json({
    success: true,
    data: {
      items: [],
      note: 'كشف الحساب الكامل سيُفعّل في المرحلة 2.',
    },
  });
});

// ============================================================
// تصدير موحّد
// ============================================================

export default {
  listCustomers,
  getCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  deleteCustomerPermanently,
  getCustomerInvoices,
  getCustomerReturns,
  getCustomerBalance,
  getCustomerStatement,
};