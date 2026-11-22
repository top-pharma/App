/**
 * @file Stocktake.js
 * @description
 * جلسة جرد المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 *
 * - جلسة واحدة تغطي مخزناً واحداً.
 * - يمكن أن تكون كاملة (كل الأصناف) أو جزئية (أصناف/تصنيفات محددة).
 * - عند البدء: snapshot للكميات الحالية في items[].
 * - المستخدم يدخل الكميات الفعلية → counted.
 * - عند الإكمال: يُنشئ StockAdjustment تلقائياً (فقط للفروقات).
 * - رقم تلقائي: STK-YYYYMM-000001.
 */

import mongoose from 'mongoose';

const { Schema, model } = mongoose;

/**
 * أنواع نطاق الجرد.
 * @readonly
 */
export const STOCKTAKE_SCOPES = Object.freeze({
  FULL: 'full',
  PARTIAL: 'partial',
});

/**
 * حالات الجلسة.
 * @readonly
 */
export const STOCKTAKE_STATUSES = Object.freeze({
  DRAFT: 'draft',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

/**
 * Schema بند في جلسة الجرد.
 */
const stocktakeItemSchema = new Schema(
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
    location: {
      type: String,
      trim: true,
      default: '',
    },
    /**
     * الكمية في النظام لحظة بدء الجلسة (snapshot).
     */
    systemQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    /**
     * الكمية الفعلية (يدخلها المستخدم). null = لم تُعدّ بعد.
     */
    countedQuantity: {
      type: Number,
      default: null,
      min: 0,
    },
    /**
     * الفرق (counted - system). null إذا لم يُعد.
     */
    difference: {
      type: Number,
      default: null,
    },
    /**
     * حالة البند: pending (لم يُعد) | counted (عُد) | adjusted (تم إنشاء adjustment).
     */
    status: {
      type: String,
      enum: ['pending', 'counted'],
      default: 'pending',
    },
    /**
     * تاريخ العد.
     */
    countedAt: {
      type: Date,
      default: null,
    },
    /**
     * من عدّ البند؟
     */
    countedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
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
 * Schema جلسة الجرد.
 */
const stocktakeSchema = new Schema(
  {
    /**
     * رقم الجلسة الفريد: STK-YYYYMM-000001.
     */
    stocktakeNumber: {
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
     * النطاق: كامل أو جزئي.
     */
    scope: {
      type: String,
      enum: Object.values(STOCKTAKE_SCOPES),
      default: STOCKTAKE_SCOPES.FULL,
    },

    /**
     * فلتر الأصناف (للجرد الجزئي).
     */
    itemFilter: {
      category: { type: String, default: '' },
      itemIds: [{ type: Schema.Types.ObjectId, ref: 'Item' }],
    },

    /**
     * حالة الجلسة.
     */
    status: {
      type: String,
      enum: Object.values(STOCKTAKE_STATUSES),
      default: STOCKTAKE_STATUSES.DRAFT,
      index: true,
    },

    /**
     * تجميد المخزن أثناء الجرد (منع الصرف/الاستلام).
     * ⚠️ مؤجل للتنفيذ — حالياً معلوماتي فقط.
     */
    freezeWarehouse: {
      type: Boolean,
      default: false,
    },

    /**
     * البنود (snapshot من Stock لحظة البدء).
     */
    items: {
      type: [stocktakeItemSchema],
      default: [],
    },

    /**
     * إحصائيات.
     */
    stats: {
      totalItems: { type: Number, default: 0 },
      countedItems: { type: Number, default: 0 },
      itemsWithDifference: { type: Number, default: 0 },
      totalIncrease: { type: Number, default: 0 },
      totalDecrease: { type: Number, default: 0 },
    },

    /**
     * التواريخ.
     */
    startedAt: { type: Date, default: null },
    startedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    completedAt: { type: Date, default: null },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },

    /**
     * مستند الضبط المُنشأ عند الإكمال.
     */
    adjustment: {
      type: Schema.Types.ObjectId,
      ref: 'StockAdjustment',
      default: null,
    },

    /**
     * ملاحظات.
     */
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'الملاحظات طويلة جداً.'],
    },

    /**
     * من أنشأ الجلسة؟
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
stocktakeSchema.index({ warehouse: 1, status: 1, createdAt: -1 });
stocktakeSchema.index({ status: 1, createdAt: -1 });

/**
 * Method: إحصائيات الجلسة.
 */
stocktakeSchema.methods.recalculateStats = function recalculateStats() {
  const items = this.items || [];
  let countedItems = 0;
  let itemsWithDifference = 0;
  let totalIncrease = 0;
  let totalDecrease = 0;

  for (const it of items) {
    if (it.countedQuantity !== null && it.countedQuantity !== undefined) {
      countedItems += 1;
      const diff = (it.countedQuantity || 0) - (it.systemQuantity || 0);
      if (Math.abs(diff) > 0.0001) {
        itemsWithDifference += 1;
        if (diff > 0) totalIncrease += diff;
        else totalDecrease += Math.abs(diff);
      }
    }
  }

  this.stats = {
    totalItems: items.length,
    countedItems,
    itemsWithDifference,
    totalIncrease: Math.round(totalIncrease * 100) / 100,
    totalDecrease: Math.round(totalDecrease * 100) / 100,
  };

  return this.stats;
};

/**
 * Virtual: نسبة الإنجاز.
 */
stocktakeSchema.virtual('progressPercent').get(function () {
  const total = this.stats?.totalItems || 0;
  const counted = this.stats?.countedItems || 0;
  if (total === 0) return 0;
  return Math.round((counted / total) * 10000) / 100;
});

// تفعيل virtuals
stocktakeSchema.set('toJSON', { virtuals: true });
stocktakeSchema.set('toObject', { virtuals: true });

export const Stocktake = model('Stocktake', stocktakeSchema);

export default Stocktake;