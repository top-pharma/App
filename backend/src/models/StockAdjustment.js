/**
 * @file StockAdjustment.js
 * @description
 * مستند ضبط المخزون — #2 (الجرد).
 *
 * ✅ جديد (2026-11-19).
 *
 * - كل مستند يمثّل "ضبط" واحد (بند واحد أو أكثر).
 * - رقم تلقائي: ADJ-YYYYMM-000001.
 * - لا يُطبَّق على Stock حتى الموافقة (فصل صلاحيات).
 * - يدعم: جرد (stocktake), تلف, سرقة, انتهاء صلاحية, خطأ إدخال, أخرى.
 * - عند الاعتماد: يُحدّث Stock + قيد محاسبي ADJUSTMENT.
 */

import mongoose from 'mongoose';

const { Schema, model } = mongoose;

/**
 * أنواع مستندات الضبط.
 * @readonly
 */
export const STOCK_ADJUSTMENT_TYPES = Object.freeze({
  STOCKTAKE: 'stocktake',
  DAMAGE: 'damage',
  THEFT: 'theft',
  EXPIRY: 'expiry',
  DATA_ENTRY_ERROR: 'data_entry_error',
  OTHER: 'other',
});

/**
 * حالات مستند الضبط.
 * @readonly
 */
export const STOCK_ADJUSTMENT_STATUSES = Object.freeze({
  DRAFT: 'draft',
  PENDING_APPROVAL: 'pending_approval',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});

/**
 * Schema بند واحد في مستند الضبط.
 */
const adjustmentItemSchema = new Schema(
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
    /**
     * الكمية قبل الضبط (نظام).
     */
    quantityBefore: {
      type: Number,
      required: true,
      min: 0,
    },
    /**
     * الكمية بعد الضبط (فعلية).
     */
    quantityAfter: {
      type: Number,
      required: true,
      min: 0,
    },
    /**
     * الفرق (بعد - قبل). موجب = زيادة، سالب = نقصان.
     * ⚠️ يجب ألا يكون صفراً (لا ضبط بدون فرق).
     */
    difference: {
      type: Number,
      required: true,
      validate: {
        validator: (v) => Math.abs(v) > 0.0001,
        message: 'الفرق لا يمكن أن يكون صفراً.',
      },
    },
    /**
     * تكلفة الوحدة (لحساب أثر الضبط مالياً).
     */
    unitCost: {
      type: Number,
      default: 0,
      min: 0,
    },
    /**
     * ملاحظات البند.
     */
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'الملاحظات طويلة جداً.'],
    },
  },
  { _id: true }
);

/**
 * Schema مستند الضبط.
 */
const stockAdjustmentSchema = new Schema(
  {
    /**
     * رقم المستند الفريد: ADJ-YYYYMM-000001.
     */
    adjustmentNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
      immutable: true,
    },

    /**
     * المخزن.
     */
    warehouse: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
      index: true,
    },

    /**
     * جلسة الجرد المرتبطة (إن وُجدت).
     */
    stocktakeSession: {
      type: Schema.Types.ObjectId,
      ref: 'Stocktake',
      default: null,
      index: true,
    },

    /**
     * نوع الضبط.
     */
    adjustmentType: {
      type: String,
      enum: Object.values(STOCK_ADJUSTMENT_TYPES),
      default: STOCK_ADJUSTMENT_TYPES.STOCKTAKE,
      index: true,
    },

    /**
     * سبب تفصيلي (نص حر — يظهر في الطباعة والتقارير).
     */
    reason: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'السبب طويل جداً.'],
    },

    /**
     * البنود (كل بند = ضبط دفعة واحدة).
     */
    items: {
      type: [adjustmentItemSchema],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'المستند يحتاج بنداً واحداً على الأقل.',
      },
    },

    /**
     * إجمالي عدد البنود.
     */
    itemsCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * إجمالي الكمية المضافة (موجب فقط).
     */
    totalIncrease: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * إجمالي الكمية المخصومة (موجب فقط — القيمة المطلقة).
     */
    totalDecrease: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * الأثر المالي الإجمالي (موجب = زيادة في قيمة المخزون، سالب = نقصان).
     */
    costImpact: {
      type: Number,
      default: 0,
    },

    /**
     * الحالة.
     */
    status: {
      type: String,
      enum: Object.values(STOCK_ADJUSTMENT_STATUSES),
      default: STOCK_ADJUSTMENT_STATUSES.DRAFT,
      index: true,
    },

    // ─── طلب الاعتماد ───
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    requestedAt: {
      type: Date,
      default: null,
    },

    // ─── الاعتماد ───
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    appliedAt: {
      type: Date,
      default: null,
    },

    // ─── الرفض ───
    rejectedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },

    /**
     * ملاحظات عامة.
     */
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'الملاحظات طويلة جداً.'],
    },

    /**
     * من أنشأ المستند؟
     */
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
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
stockAdjustmentSchema.index({ warehouse: 1, status: 1, createdAt: -1 });
stockAdjustmentSchema.index({ status: 1, createdAt: -1 });
stockAdjustmentSchema.index({ adjustmentType: 1, status: 1 });

/**
 * Virtual: هل المستند مكتمل (جاهز للاعتماد)?
 */
stockAdjustmentSchema.virtual('isComplete').get(function () {
  return (
    Array.isArray(this.items) &&
    this.items.length > 0 &&
    this.items.every(
      (it) => Math.abs(Number(it.difference) || 0) > 0.0001
    )
  );
});

// تفعيل virtuals
stockAdjustmentSchema.set('toJSON', { virtuals: true });
stockAdjustmentSchema.set('toObject', { virtuals: true });

export const StockAdjustment = model('StockAdjustment', stockAdjustmentSchema);

export default StockAdjustment;