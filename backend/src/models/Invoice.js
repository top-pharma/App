/**
 * @file Invoice.js
 * @description
 * نموذج فاتورة البيع للصيدلية — Phase 2.5 + #3.
 *
 * ✅ v10.16 (2026-11-18) — #3 Installments:
 * - إضافة installments[] subdocument (الجدول الزمني للأقساط)
 * - إضافة payments[] subdocument (سجل الدفعات التاريخي — يحل Issue 1)
 * - إضافة حقول مشتقة: installmentsTotalPaid (virtual), installmentsPaidCount (virtual)
 * - إضافة methods: hasActiveInstallments(), getNextDueInstallment(), recalculateFromInstallments()
 * - تعديل pre-save: إذا كانت الفاتورة installments → المزامنة من installments[]
 *
 * لماذا payments[] منفصلة عن installments[]؟
 * - installments[] = خطة الدفع (متى، كم)
 * - payments[] = الدفعات الفعلية (متى دُفع، بأي طريقة)
 * - دفعة واحدة قد تُغطي قسطاً واحداً أو أكثر
 * - ربط الدفعة بقسط عبر installmentIndex (اختياري)
 */

import mongoose from 'mongoose';

const { Schema, model } = mongoose;

/**
 * طرق الدفع.
 */
export const PAYMENT_TYPES = Object.freeze({
  CASH: 'cash',
  CREDIT: 'credit',
  INSTALLMENTS: 'installments',
});

/**
 * حالات الفاتورة.
 */
export const INVOICE_STATUSES = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  PAID: 'paid',
  PARTIAL: 'partial',
  OVERDUE: 'overdue',
  CANCELLED: 'cancelled',
});

/**
 * حالات القسط.
 */
export const INSTALLMENT_STATUSES = Object.freeze({
  PENDING: 'pending',
  PARTIAL: 'partial',
  PAID: 'paid',
  OVERDUE: 'overdue',
});

/**
 * أنواع البونص.
 */
export const DISCOUNT_TYPES = Object.freeze({
  PERCENTAGE: 'percentage',
  FIXED: 'fixed',
  FREE_ITEMS: 'free_items',
});

/**
 * Schema عنصر داخل الفاتورة.
 */
const invoiceItemSchema = new Schema(
  {
    item: {
      type: Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
    batch: {
      type: String,
      trim: true,
      uppercase: true,
      required: true,
    },
    expiry: {
      type: Date,
      default: null,
    },
    quantity: {
      type: Number,
      required: true,
      min: [0.0001, 'الكمية يجب أن تكون أكبر من صفر.'],
    },
    unit: {
      type: String,
      trim: true,
      default: '',
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    total: {
      type: Number,
      required: true,
      min: 0,
    },
    unitCost: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false }
);

/**
 * Schema صنف مجاني.
 */
const freeItemSchema = new Schema(
  {
    item: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    batch: { type: String, trim: true, uppercase: true, default: '' },
    quantity: { type: Number, required: true, min: 0.0001 },
    reason: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

/**
 * Schema العمولة.
 */
const commissionSubSchema = new Schema(
  {
    rate: { type: Number, default: 0, min: 0 },
    amount: { type: Number, default: 0, min: 0 },
    isPaid: { type: Boolean, default: false },
    paidAt: { type: Date, default: null },
    transactionId: { type: Schema.Types.ObjectId, ref: 'SalesRepTransaction', default: null },
  },
  { _id: false }
);

/**
 * Schema التذكيرات.
 */
const remindersSubSchema = new Schema(
  {
    beforeDue: { type: Boolean, default: false },
    onDue: { type: Boolean, default: false },
    afterDue: { type: Boolean, default: false },
    overdueCount: { type: Number, default: 0, min: 0 },
    lastReminderAt: { type: Date, default: null },
  },
  { _id: false }
);

/**
 * ✅ #3: Schema القسط الواحد.
 */
const installmentSchema = new Schema(
  {
    /**
     * ترتيب القسط (1, 2, 3...).
     */
    index: {
      type: Number,
      required: true,
      min: 1,
    },

    /**
     * تاريخ الاستحقاق.
     */
    dueDate: {
      type: Date,
      required: true,
    },

    /**
     * المبلغ المطلوب لهذا القسط.
     */
    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    /**
     * المبلغ المدفوع لهذا القسط (يُحدَّث عند كل دفعة).
     */
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * حالة القسط (تُحسب آلياً من paidAmount + dueDate).
     */
    status: {
      type: String,
      enum: Object.values(INSTALLMENT_STATUSES),
      default: INSTALLMENT_STATUSES.PENDING,
      index: true,
    },

    /**
     * تاريخ آخر دفعة على هذا القسط.
     */
    paidAt: {
      type: Date,
      default: null,
    },

    /**
     * آخر مرة أُرسل فيها تنبيه لهذا القسط.
     */
    reminderSentAt: {
      type: Date,
      default: null,
    },

    /**
     * ملاحظات (سبب تأخير، اتفاق خاص...).
     */
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'ملاحظات القسط طويلة جداً.'],
    },
  },
  { _id: true }
);

/**
 * ✅ #3: Schema الدفعة (سجل تاريخي — يحل Issue 1).
 */
const paymentSchema = new Schema(
  {
    /**
     * المبلغ المدفوع.
     */
    amount: {
      type: Number,
      required: true,
      min: 0.0001,
    },

    /**
     * طريقة الدفع.
     */
    method: {
      type: String,
      enum: ['cash', 'bank'],
      required: true,
      default: 'cash',
    },

    /**
     * مرجع خارجي (رقم تحويل بنكي، رقم شيك...).
     */
    reference: {
      type: String,
      trim: true,
      default: '',
    },

    /**
     * تاريخ الدفع.
     */
    paidAt: {
      type: Date,
      default: Date.now,
      required: true,
    },

    /**
     * ✅ #3: ترتيب القسط الذي تُغطيه هذه الدفعة (اختياري).
     * - null = دفعة عامة (تُوزَّع على الأقساط)
     * - رقم = دفعة مخصصة لقصد محدد
     */
    installmentIndex: {
      type: Number,
      default: null,
      min: 1,
    },

    /**
     * من سجّل الدفعة؟
     */
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    /**
     * ملاحظات.
     */
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'ملاحظات الدفعة طويلة جداً.'],
    },

    /**
     * هل عُكست الدفعة؟ (Refund/Adjustment)
     */
    isReversed: {
      type: Boolean,
      default: false,
      index: true,
    },

    /**
     * من عكسها؟
     */
    reversedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    /**
     * سبب العكس.
     */
    reverseReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: true }
);

/**
 * Schema الفاتورة.
 */
const invoiceSchema = new Schema(
  {
    invoiceNumber: {
      type: String,
      required: [true, 'رقم الفاتورة مطلوب.'],
      unique: true,
      trim: true,
      index: true,
      immutable: true,
    },

    deliveryNote: {
      type: Schema.Types.ObjectId,
      ref: 'DeliveryNote',
      default: null,
      index: true,
    },

    pharmacy: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: [true, 'الصيدلية مطلوبة.'],
      index: true,
    },

    salesRep: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'المندوب مطلوب.'],
      index: true,
    },

    warehouse: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
      index: true,
    },

    invoiceDate: {
      type: Date,
      default: Date.now,
      index: true,
    },

    items: {
      type: [invoiceItemSchema],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'الفاتورة يجب أن تحتوي على عنصر واحد على الأقل.',
      },
    },

    subtotal: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    discount: {
      type: {
        type: String,
        enum: Object.values(DISCOUNT_TYPES),
        default: null,
      },
      value: { type: Number, default: 0, min: 0 },
      reason: { type: String, trim: true, default: '' },
      approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      approvedAt: { type: Date, default: null },
      computedAmount: { type: Number, default: 0, min: 0 },
      freeItems: { type: [freeItemSchema], default: [] },
    },

    taxRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    taxAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    total: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    paymentType: {
      type: String,
      enum: [...Object.values(PAYMENT_TYPES), null],
      default: null,
      index: true,
    },

    dueDate: {
      type: Date,
      default: null,
      index: true,
    },

    installmentNumber: {
      type: Number,
      default: 0,
      min: 0,
    },

    totalInstallments: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * ✅ #3: جدول الأقساط (فقط للفواتير paymentType='installments').
     */
    installments: {
      type: [installmentSchema],
      default: [],
    },

    /**
     * ✅ #3: سجل الدفعات (يحل Issue 1 — سجل الدفعات كان يعرض أول دفعة فقط).
     * يُمثّل كل دفعة على الفاتورة بغض النظر عن paymentType.
     */
    payments: {
      type: [paymentSchema],
      default: [],
    },

    status: {
      type: String,
      enum: Object.values(INVOICE_STATUSES),
      default: INVOICE_STATUSES.DRAFT,
      index: true,
    },

    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    remainingAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    paidAt: {
      type: Date,
      default: null,
    },

    paymentMethod: {
      type: String,
      trim: true,
      default: '',
    },

    commission: {
      type: commissionSubSchema,
      default: () => ({}),
    },

    reminders: {
      type: remindersSubSchema,
      default: () => ({}),
    },

    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    cancelReason: { type: String, trim: true, default: '' },

    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'الملاحظات طويلة جداً.'],
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    finalizedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    finalizedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

/**
 * فهارس التقارير.
 */
invoiceSchema.index({ pharmacy: 1, status: 1, invoiceDate: -1 });
invoiceSchema.index({ salesRep: 1, status: 1, invoiceDate: -1 });
invoiceSchema.index({ status: 1, dueDate: 1 });
invoiceSchema.index({ status: 1, invoiceDate: -1 });
invoiceSchema.index({ paymentType: 1, status: 1 });
invoiceSchema.index({ warehouse: 1, status: 1 });
// ✅ #3: فهارس للأقساط
invoiceSchema.index({ 'installments.dueDate': 1, 'installments.status': 1 });
invoiceSchema.index({ 'installments.status': 1, paymentType: 1 });

/**
 * إعادة حساب الحالة (مستخدمة أيضاً من قبل).
 */
invoiceSchema.methods.recalculateStatus = function recalculateStatus() {
  if (
    this.status === INVOICE_STATUSES.DRAFT ||
    this.status === INVOICE_STATUSES.CANCELLED
  ) {
    return;
  }

  this.remainingAmount = Math.max(0, (this.total || 0) - (this.paidAmount || 0));

  if (this.remainingAmount <= 0) {
    this.status = INVOICE_STATUSES.PAID;
    if (!this.paidAt) {
      this.paidAt = new Date();
    }
    return;
  }

  if (this.paidAmount > 0) {
    this.status = INVOICE_STATUSES.PARTIAL;
    return;
  }

  if (this.dueDate && this.dueDate.getTime() < Date.now()) {
    this.status = INVOICE_STATUSES.OVERDUE;
    return;
  }

  this.status = INVOICE_STATUSES.PENDING;
};

/**
 * ✅ #3: هل الفاتورة لها أقساط نشطة (غير مدفوعة)؟
 */
invoiceSchema.methods.hasActiveInstallments = function hasActiveInstallments() {
  if (!Array.isArray(this.installments) || this.installments.length === 0) {
    return false;
  }
  return this.installments.some(
    (inst) => inst.status !== INSTALLMENT_STATUSES.PAID
  );
};

/**
 * ✅ #3: القسط القادم المستحق (الأقرب تاريخاً، غير مدفوع).
 */
invoiceSchema.methods.getNextDueInstallment = function getNextDueInstallment() {
  if (!Array.isArray(this.installments) || this.installments.length === 0) {
    return null;
  }
  const unpaid = this.installments
    .filter((inst) => inst.status !== INSTALLMENT_STATUSES.PAID)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
  return unpaid[0] || null;
};

/**
 * ✅ #3: إعادة حساب paidAmount + status من installments[].
 * - إذا كانت الفاتورة installments → المزامنة الكاملة
 * - إذا كانت cash/credit → لا تغيير
 */
invoiceSchema.methods.recalculateFromInstallments = function recalculateFromInstallments() {
  if (this.status === INVOICE_STATUSES.DRAFT || this.status === INVOICE_STATUSES.CANCELLED) {
    return;
  }

  if (this.paymentType !== PAYMENT_TYPES.INSTALLMENTS) {
    // cash/credit → recalculateStatus العادي
    this.recalculateStatus();
    return;
  }

  if (!Array.isArray(this.installments) || this.installments.length === 0) {
    return;
  }

  // مجموع المدفوع من الأقساط
  const totalPaid = this.installments.reduce(
    (sum, inst) => sum + (inst.paidAmount || 0),
    0
  );

  this.paidAmount = Math.round((totalPaid + Number.EPSILON) * 100) / 100;
  this.remainingAmount = Math.max(0, Math.round((this.total - totalPaid + Number.EPSILON) * 100) / 100);

  // الحالة العامة
  if (this.remainingAmount <= 0.01) {
    this.status = INVOICE_STATUSES.PAID;
    if (!this.paidAt) this.paidAt = new Date();
    return;
  }

  // هل هناك قسط متأخر؟
  const now = new Date();
  const hasOverdue = this.installments.some(
    (inst) => inst.status !== INSTALLMENT_STATUSES.PAID && new Date(inst.dueDate) < now
  );

  if (hasOverdue) {
    this.status = INVOICE_STATUSES.OVERDUE;
  } else if (this.paidAmount > 0) {
    this.status = INVOICE_STATUSES.PARTIAL;
  } else {
    this.status = INVOICE_STATUSES.PENDING;
  }
};

/**
 * pre-save:
 * - للفواتير installments → المزامنة من installments[]
 * - للفواتير cash/credit → recalculateStatus العادي
 */
invoiceSchema.pre('save', function preSave(next) {
  if (this.status === INVOICE_STATUSES.DRAFT) {
    return next();
  }

  if (
    this.isModified('paidAmount') ||
    this.isModified('total') ||
    this.isModified('dueDate') ||
    this.isModified('status') ||
    this.isModified('installments') ||
    this.isModified('payments')
  ) {
    if (this.paymentType === PAYMENT_TYPES.INSTALLMENTS && this.isModified('installments')) {
      // مزامنة من الأقساط
      this.recalculateFromInstallments();
    } else {
      this.recalculateStatus();
    }
  }
  return next();
});

/**
 * Virtual: مجموع المدفوع في الأقساط.
 */
invoiceSchema.virtual('installmentsTotalPaid').get(function () {
  if (!Array.isArray(this.installments)) return 0;
  return Math.round(
    (this.installments.reduce((sum, inst) => sum + (inst.paidAmount || 0), 0) + Number.EPSILON) * 100
  ) / 100;
});

/**
 * Virtual: عدد الأقساط المدفوعة.
 */
invoiceSchema.virtual('installmentsPaidCount').get(function () {
  if (!Array.isArray(this.installments)) return 0;
  return this.installments.filter(
    (inst) => inst.status === INSTALLMENT_STATUSES.PAID
  ).length;
});

/**
 * تسجيل دفعة (الطريقة القديمة — لا تزال تعمل).
 */
invoiceSchema.methods.registerPayment = function registerPayment(amount) {
  if (this.status === INVOICE_STATUSES.DRAFT) {
    throw new Error('لا يمكن تسجيل دفعة على مسودة. يجب اعتماد الفاتورة أولاً.');
  }
  if (typeof amount !== 'number' || amount <= 0) {
    return;
  }
  this.paidAmount = (this.paidAmount || 0) + amount;
  this.recalculateStatus();
};

/**
 * هل الفاتورة مسودة؟
 */
invoiceSchema.methods.isDraft = function isDraft() {
  return this.status === INVOICE_STATUSES.DRAFT;
};

// تفعيل virtuals
invoiceSchema.set('toJSON', { virtuals: true });
invoiceSchema.set('toObject', { virtuals: true });

export const Invoice = model('Invoice', invoiceSchema);

export default Invoice;