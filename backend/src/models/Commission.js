/**
 * @file Commission.js
 * @description
 * إعدادات عمولة المندوب — مع بونص متدرّج وبونص خاص.
 *
 * ✅ v10.15 (2026-11-18) — #9 Sales Reps:
 * - إضافة basedOn: 'subtotal' | 'collected' | 'margin' — default: 'collected'
 *   يحدد على أي أساس تُحسب العمولة:
 *   - subtotal: إجمالي الفاتورة (قبل الخصم والضريبة)
 *   - collected: ما تم تحصيله فعلياً (دفعات + أقساط) — يحل مشكلة الديون
 *   - margin: هامش الربح (subtotal - COGS)
 * - إضافة collectIncentivePercent: نسبة حافز التحصيل (override لـ Settings)
 * - إضافة calculateOnBase(baseAmount) method — تُستخدم من commissionService
 */

import mongoose from 'mongoose';

const { Schema, model } = mongoose;

/**
 * أنواع العمولة الأساسية.
 * @readonly
 * @enum {string}
 */
export const COMMISSION_BASE_TYPES = Object.freeze({
  PERCENTAGE: 'percentage',
  FIXED: 'fixed',
});

/**
 * أساس احتساب العمولة.
 * @readonly
 * @enum {string}
 */
export const COMMISSION_BASED_ON = Object.freeze({
  SUBTOTAL: 'subtotal',      // إجمالي الفاتورة قبل الخصم
  COLLECTED: 'collected',    // المُحصَّل فعلياً (default — #9)
  MARGIN: 'margin',          // هامش الربح (subtotal - COGS)
});

/**
 * Schema شريحة بونص.
 */
const tierSchema = new Schema(
  {
    minSales: { type: Number, required: true, min: 0 },
    maxSales: { type: Number, required: true, min: 0 },
    bonusRate: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

/**
 * Schema بونص خاص.
 */
const specialBonusSchema = new Schema(
  {
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, default: Date.now },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

/**
 * Schema إعدادات العمولة.
 */
const commissionSchema = new Schema(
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
     * ✅ #9 — أساس احتساب العمولة.
     * - subtotal: على إجمالي الفاتورة (القديم — قبل #9)
     * - collected: على المُحصَّل فعلياً (default — #9)
     * - margin: على هامش الربح
     */
    basedOn: {
      type: String,
      enum: Object.values(COMMISSION_BASED_ON),
      default: COMMISSION_BASED_ON.COLLECTED,
      index: true,
    },

    /**
     * نوع العمولة الأساسية.
     */
    baseCommission: {
      type: String,
      enum: Object.values(COMMISSION_BASE_TYPES),
      default: COMMISSION_BASE_TYPES.PERCENTAGE,
    },

    /**
     * قيمة العمولة الأساسية (نسبة % أو مبلغ ثابت لكل فاتورة).
     */
    baseRate: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    /**
     * ✅ #9 — نسبة حافز التحصيل (من المبالغ المُحصَّلة المتأخرة سابقاً).
     * null = استخدم Settings.sales.salesRepCollectIncentivePercent
     */
    collectIncentivePercent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },

    /**
     * شرائح البونص المتدرّج.
     */
    tiers: {
      type: [tierSchema],
      default: [],
      validate: {
        validator: (arr) => {
          if (!Array.isArray(arr) || arr.length === 0) return true;
          const sorted = [...arr].sort((a, b) => a.minSales - b.minSales);
          for (let i = 1; i < sorted.length; i += 1) {
            if (sorted[i].minSales <= sorted[i - 1].maxSales) return false;
          }
          return true;
        },
        message: 'شرائح البونص متداخلة أو غير مرتّبة.',
      },
    },

    /**
     * بونص خاص.
     */
    specialBonuses: {
      type: [specialBonusSchema],
      default: [],
    },

    /**
     * حالة التفعيل.
     */
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    /**
     * تاريخ السريان.
     */
    effectiveFrom: {
      type: Date,
      default: Date.now,
      index: true,
    },

    /**
     * تاريخ الانتهاء (null = مستمر).
     */
    effectiveTo: {
      type: Date,
      default: null,
    },

    /**
     * من أنشأ الإعدادات؟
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
 * فهرس لضمان إعدادات نشطة واحدة لكل مندوب في أي وقت.
 */
commissionSchema.index(
  { salesRep: 1, isActive: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
    name: 'unique_active_commission_per_sales_rep',
  }
);

/**
 * ✅ #9 — حساب العمولة الأساسية على أساس محدّد.
 * @param {number} baseAmount — المبلغ الأساسي (subtotal أو collected أو margin)
 * @param {number} [invoiceCount=1] — عدد الفواتير (لـ FIXED)
 * @returns {number}
 */
commissionSchema.methods.calculateBaseCommission = function calculateBaseCommission(
  baseAmount,
  invoiceCount = 1
) {
  if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
    return 0;
  }
  if (this.baseCommission === COMMISSION_BASE_TYPES.PERCENTAGE) {
    return (baseAmount * this.baseRate) / 100;
  }
  // fixed = مبلغ ثابت لكل فاتورة
  return this.baseRate * Math.max(1, invoiceCount);
};

/**
 * إيجاد شريحة البونص المناسبة لمبلغ مبيعات.
 */
commissionSchema.methods.findTierBonus = function findTierBonus(baseAmount) {
  if (!Array.isArray(this.tiers) || this.tiers.length === 0) {
    return 0;
  }
  const tier = this.tiers.find(
    (t) => baseAmount >= t.minSales && baseAmount <= t.maxSales
  );
  return tier ? tier.bonusRate : 0;
};

export const Commission = model('Commission', commissionSchema);

export default Commission;