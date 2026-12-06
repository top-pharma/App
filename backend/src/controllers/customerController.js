/**
 * @file customerController.js
 * @description
 * منطق إدارة الصيدليات (CRUD + Block/Unblock + Invoices + Returns).
 *
 * ✅ v10.26 (2026-12-05):
 * - deleteCustomerPermanently: 
 *   - يسمح بالحذف إذا كانت كل الفواتير ملغاة (cancelled).
 *   - يرفض الحذف إذا كانت هناك فواتير نشطة (غير ملغاة).
 *   - يرفض الحذف إذا كانت هناك مرتجعات معتمدة (confirmed).
 *   - يحذف المرتجعات المعلقة/المرفوضة تلقائياً قبل الحذف.
 */

import mongoose from 'mongoose';

import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { Customer, CUSTOMER_TYPES } from '../models/Customer.js';
import { User, USER_ROLES } from '../models/User.js';
import Invoice from '../models/Invoice.js';
import CustomerReturn from '../models/CustomerReturn.js';
import { AppError, asyncHandler } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';

// ============================================================
// Helpers
// ============================================================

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

// ============================================================
// 1) القراءة
// ============================================================

export const listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, search, city, isActive, isBlocked, assignedSalesRep, sortBy, sortOrder } =
    req.validatedQuery || req.query;

  const filter = {};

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

export const getCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id).populate(
    'assignedSalesRep',
    'name email'
  );

  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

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

export const createCustomer = asyncHandler(async (req, res) => {
  const data = req.body;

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

  if (
    updates.assignedSalesRep &&
    String(updates.assignedSalesRep) !== String(customer.assignedSalesRep)
  ) {
    await ensureSalesRepValid(updates.assignedSalesRep);
  }

  if (updates.isBlocked === true && !updates.blockReason && !customer.blockReason) {
    throw new AppError(
      'يجب إدخال سبب الحظر عند حظر الصيدلية.',
      400,
      'BLOCK_REASON_REQUIRED'
    );
  }

  if (updates.isBlocked === false) {
    customer.blockReason = '';
  }

  const allowedFields = [
    'name', 'ownerName', 'phone', 'phone2', 'email', 'address', 'city',
    'taxNumber', 'commercialRegister', 'creditLimit', 'paymentTerms',
    'returnGracePeriod', 'assignedSalesRep', 'isActive', 'isBlocked',
    'blockReason', 'notes',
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
// 5) الحذف النهائي (Hard Delete)
// ============================================================
/**
 * ✅ v10.26:
 * - يسمح بالحذف إذا كانت كل الفواتير ملغاة (cancelled).
 * - يرفض الحذف إذا كانت هناك فواتير نشطة (غير ملغاة).
 * - يرفض الحذف إذا كانت هناك مرتجعات معتمدة (confirmed).
 * - يحذف المرتجعات المعلقة/المرفوضة تلقائياً قبل الحذف.
 */
export const deleteCustomerPermanently = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const customer = await Customer.findById(id);
  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

  // 1. التحقق من الفواتير النشطة (غير الملغاة)
  const activeInvoiceCount = await Invoice.countDocuments({
    pharmacy: customer._id,
    status: { $ne: 'cancelled' },
  });
  if (activeInvoiceCount > 0) {
    throw new AppError(
      `لا يمكن حذف الصيدلية "${customer.name}" نهائياً لأنها مرتبطة بـ ${activeInvoiceCount} فاتورة نشطة (غير ملغاة).`,
      400,
      'CUSTOMER_HAS_ACTIVE_INVOICES'
    );
  }

  // 2. التحقق من المرتجعات المعتمدة (لها أثر مالي)
  const confirmedReturnCount = await CustomerReturn.countDocuments({
    pharmacy: customer._id,
    status: 'confirmed',
  });
  if (confirmedReturnCount > 0) {
    throw new AppError(
      `لا يمكن حذف الصيدلية "${customer.name}" نهائياً لأنها مرتبطة بـ ${confirmedReturnCount} مرتجع معتمد.`,
      400,
      'CUSTOMER_HAS_CONFIRMED_RETURNS'
    );
  }

  // 3. حذف المرتجعات المعلقة/المرفوضة (بلا أثر مالي)
  const deletedReturnsResult = await CustomerReturn.deleteMany({
    pharmacy: customer._id,
    status: { $in: ['pending', 'rejected'] },
  });

  // 4. حذف الصيدلية
  await Customer.deleteOne({ _id: customer._id });

  // 5. تسجيل في Audit Log
  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.DELETE,
    resource: 'Customer',
    resourceId: customer._id,
    description: `حذف نهائي للصيدلية: ${customer.name} (تم حذف ${deletedReturnsResult.deletedCount} مرتجع معلق/مرفوض)`,
    success: true,
    meta: {
      deletedReturns: deletedReturnsResult.deletedCount,
      activeInvoices: 0,
      confirmedReturns: 0,
    },
  });

  return res.status(200).json({
    success: true,
    message: 'تم حذف الصيدلية نهائياً.',
    data: {
      deletedReturns: deletedReturnsResult.deletedCount,
    },
  });
});

// ============================================================
// 6) الفواتير (الفعلي)
// ============================================================

export const getCustomerInvoices = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 20 } = req.validatedQuery || req.query;

  const customer = await Customer.findById(id).select('_id');
  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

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

// ============================================================
// 7) المرتجعات (جديد)
// ============================================================

export const getCustomerReturns = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 20 } = req.validatedQuery || req.query;

  const customer = await Customer.findById(id).select('_id');
  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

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

// ============================================================
// 8) الرصيد
// ============================================================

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

// ============================================================
// 9) كشف الحساب (stub)
// ============================================================

export const getCustomerStatement = asyncHandler(async (req, res) => {
  const customer = await Customer.findById(req.params.id).select('_id');
  if (!customer) {
    throw new AppError('الصيدلية غير موجودة.', 404, 'CUSTOMER_NOT_FOUND');
  }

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