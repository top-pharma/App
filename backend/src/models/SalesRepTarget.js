/**
 * @file SalesRepTarget.js
 * @description
 * نموذج أهداف البيع للمندوب — #9 Sales Reps.
 *
 * ✅ جديد (2026-11-18) — لم يكن موجوداً.
 *
 * - هدف لكل مندوب لكل فترة (شهر/ربع/سنة).
 * - يُستخدم في commissionService لحساب البونص التلقائي.
 * - تاريخي: كل تغيير = سجل جديد (لا تعديل).
 * - يقبل override لكل مندوب (default = Settings.sales.salesRepTarget).
 */

import mongoose from 'mongoose';

const { Schema, model } = mongoose;

/**
 * أنواع فترات الهدف.
 * @readonly
 * @enum {string}
 */
export const TARGET_PERIODS = Object.freeze({
  MONTHLY: 'monthly',
  QUARTERLY: 'quarterly',
  YEARLY: 'yearly',
});

/**
 * حالة الهدف.
 * @readonly
 * @enum {string}
 */
export const TARGET_STATUSES = Object.freeze({
  ACTIVE: 'active',
  ACHIEVED: 'achieved',
  MISSED: 'missed',
  CANCELLED: 'cancelled',
});

/**
 * Schema هدف البيع.
 */
const salesRepTargetSchema = new Schema(
  {
    /**
     * المندوب.
     */
    salesRep: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'المندوب مطلوب.'],
      index: true,
    },

    /**
     * نوع الفترة.
     */
    periodType: {
      type: String,
      enum: Object.values(TARGET_PERIODS),
      required: true,
      index: true,
    },

    /**
     * بداية الفترة (تاريخ).
     */
    periodStart: {
      type: Date,
      required: true,
      index: true,
    },

    /**
     * نهاية الفترة (تاريخ).
     */
    periodEnd: {
      type: Date,
      required: true,
      index: true,
    },

    /**
     * الهدف (قيمة المبيعات بالجنيه).
     */
    targetAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    /**
     * ✅ #9 — الهدف بالكمية (اختياري — بعض المناديب يُقاسون بالوحدات).
     */
    targetQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * نسبة البونص عند تحقيق الهدف (%).
     * عند الوصول للهدف → bonus = baseCommission × bonusPercent / 100
     */
    bonusPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    /**
     * المبلغ المُحصَّل فعلياً (يُحدَّث دورياً — job أو يدوياً).
     */
    achievedAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * الكمية المُباعة فعلياً.
     */
    achievedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * الحالة (تُحدَّث آلياً أو يدوياً).
     */
    status: {
      type: String,
      enum: Object.values(TARGET_STATUSES),
      default: TARGET_STATUSES.ACTIVE,
      index: true,
    },

    /**
     * ملاحظات.
     */
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'الملاحظات طويلة جداً.'],
    },

    /**
     * من أنشأ الهدف؟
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
 * فهرس فريد: هدف نشط واحد لكل مندوب لكل فترة.
 * (نتحقق في commissionService عند الإنشاء)
 */
salesRepTargetSchema.index(
  { salesRep: 1, periodType: 1, periodStart: 1 },
  { name: 'unique_target_per_rep_per_period' }
);

/**
 * فهرس للبحث عن الهدف النشط الحالي لمندوب.
 */
salesRepTargetSchema.index({
  salesRep: 1,
  status: 1,
  periodStart: 1,
  periodEnd: 1,
});

/**
 * Virtual: نسبة الإنجاز.
 */
salesRepTargetSchema.virtual('achievementPercent').get(function achievementPercent() {
  if (!this.targetAmount || this.targetAmount <= 0) return 0;
  return Math.round(((this.achievedAmount || 0) / this.targetAmount) * 10000) / 100;
});

/**
 * Virtual: المتبقي للهدف.
 */
salesRepTargetSchema.virtual('remainingAmount').get(function remainingAmount() {
  return Math.max(0, (this.targetAmount || 0) - (this.achievedAmount || 0));
});

/**
 * Method: تحديث الحالة بناءً على الإنجاز.
 * @param {number} achievedAmount
 */
salesRepTargetSchema.methods.updateAchievement = function updateAchievement(
  achievedAmount
) {
  this.achievedAmount = Math.max(0, Number(achievedAmount) || 0);
  if (this.achievedAmount >= this.targetAmount) {
    this.status = TARGET_STATUSES.ACHIEVED;
  }
  return this;
};

// تفعيل virtuals
salesRepTargetSchema.set('toJSON', { virtuals: true });
salesRepTargetSchema.set('toObject', { virtuals: true });

export const SalesRepTarget = model('SalesRepTarget', salesRepTargetSchema);

export default SalesRepTarget;