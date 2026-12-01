/**
 * @file Settings.js
 * @description
 * إعدادات النظام العامة (وثيقة واحدة — Singleton) — Phase 2.5.
 *
 * ✅ v10.15 (2026-11-22):
 * - إصلاح: logoUrl كان مُعرَّفاً مرتين (الثاني يبطّل default '/logo.png').
 * - تحسين: default name → 'شركة توب فارما التجارية لتوزيع الأدوية'.
 * - subtitle + logoUrl مُفعَّلان للـ Dynamic Company (InvoicePrint + Dashboard).
 *
 * ✅ v10.14 (2026-11-18) — تكامل مع التعديلات التسعة:
 * - #8: maxInvoiceValue + creditLimitEnforcement
 * - #4: bonusAffectsUnitCost
 * - #3: installmentReminderDays
 * - #9: salesRepCollectIncentivePercent
 *
 * ✅ #16 (2026-11-23):
 * - إضافة qrCodeUrl + bankName + bankAccountNumber + bankAccountName + terms
 *   إلى company — تُستخدم في InvoicePrint بدل القيم hardcoded.
 */

import mongoose from 'mongoose';

const { Schema, model } = mongoose;

export const SETTINGS_KEY = 'system';

const settingsSchema = new Schema(
  {
    key: {
      type: String,
      default: SETTINGS_KEY,
      unique: true,
      immutable: true,
    },

    // ─── 1. بيانات الشركة ───
    company: {
      name: {
        type: String,
        default: 'شركة توب فارما التجارية لتوزيع الأدوية',
        trim: true,
      },
      nameEn: {
        type: String,
        default: 'TOP PHARMA MEDICAL COMPANY',
        trim: true,
      },
      subtitle: {
        type: String,
        trim: true,
        default: 'أدوية - مستلزمات طبية - كوزمتك',
      },
      logoUrl: {
        type: String,
        trim: true,
        default: '/logo.png',
      },
      // ✅ #16: QR Code URL
      qrCodeUrl: {
        type: String,
        trim: true,
        default: '/icons/bankak_qr.png',
      },
      phone: { type: String, default: '', trim: true },
      email: { type: String, default: '', trim: true, lowercase: true },
      address: { type: String, default: '', trim: true },
      taxNumber: { type: String, default: '', trim: true },
      registrationNumber: { type: String, default: '', trim: true },

      // ✅ #16: Bank info + Terms
      bankName: { type: String, default: '', trim: true },
      bankAccountNumber: { type: String, default: '', trim: true },
      bankAccountName: { type: String, default: '', trim: true },
      terms: {
        type: String,
        trim: true,
        default:
          'لا تُقبل رد البضاعة بعد أسبوع من تاريخ استلام الفاتورة.\nأي تحويل لحساب غير حساب الشركة غير معتمد.',
      },
    },

    // ─── 2. العملة والتقويم ───
    currency: {
      code: { type: String, default: 'SDG', enum: ['SDG'] },
      symbol: { type: String, default: 'ج.س' },
      decimals: { type: Number, default: 2, min: 0, max: 4 },
    },

    locale: {
      language: { type: String, default: 'ar', enum: ['ar'] },
      direction: { type: String, default: 'rtl', enum: ['rtl'] },
      calendar: { type: String, default: 'gregorian', enum: ['gregorian'] },
      numerals: { type: String, default: 'latin', enum: ['latin'] },
      timezone: { type: String, default: 'Africa/Khartoum' },
    },

    // ─── 3. المبيعات (مع سياسات التسعير) ───
    sales: {
      prefixes: {
        invoice: { type: String, default: 'INV', trim: true },
        customerReturn: { type: String, default: 'RET', trim: true },
        purchaseReceipt: { type: String, default: 'PR', trim: true },
        supplierReturn: { type: String, default: 'SRET', trim: true },
        cashTransaction: { type: String, default: 'CT', trim: true },
        salesRepTransaction: { type: String, default: 'SRT', trim: true },
      },

      defaultTaxRate: { type: Number, default: 0, min: 0, max: 100 },

      returnGracePeriodDays: { type: Number, default: 7, min: 0, max: 90 },

      defaultPaymentTerms: { type: Number, default: 30, min: 0, max: 365 },

      allowNegativeStock: { type: Boolean, default: false },

      // ─── سياسات التسعير ───
      minMarginPercent: { type: Number, default: 10, min: 0, max: 100 },
      maxDiscountPercent: { type: Number, default: 15, min: 0, max: 100 },
      allowPriceOverrides: { type: Boolean, default: true },
      nearExpiryThresholdDays: { type: Number, default: 30, min: 1, max: 365 },
      nearExpiryMaxDiscountPercent: { type: Number, default: 30, min: 0, max: 100 },

      // ─── #8 — Credit Control ───
      maxInvoiceValue: { type: Number, default: 500000, min: 0 },
      creditLimitEnforcement: {
        type: String,
        enum: ['warn', 'block'],
        default: 'warn',
      },

      // ─── #4 — Bonus ───
      bonusAffectsUnitCost: { type: Boolean, default: false },

      // ─── #3 — Installments ───
      installmentReminderDays: { type: Number, default: 3, min: 0, max: 30 },

      // ─── #9 — Sales Reps ───
      salesRepCollectIncentivePercent: { type: Number, default: 3, min: 0, max: 100 },
    },

    // ─── 4. المخزون ───
    inventory: {
      issuePolicy: { type: String, default: 'FEFO', enum: ['FEFO'] },
      expiryWarningDays: { type: Number, default: 90, min: 1, max: 365 },
      reorderWarningEnabled: { type: Boolean, default: true },
    },

    // ─── 5. المالية ───
    finance: {
      invoiceReminderDays: { type: Number, default: 3, min: 0, max: 30 },
      remindersEnabled: { type: Boolean, default: true },
    },

    // ─── 6. الأمان ───
    security: {
      sessionHours: { type: Number, default: 8, min: 1, max: 72 },
      idleTimeoutMinutes: { type: Number, default: 30, min: 5, max: 240 },
      maxFailedLogins: { type: Number, default: 5, min: 3, max: 20 },
      lockDurationMinutes: { type: Number, default: 15, min: 1, max: 1440 },
      passwordMinLength: { type: Number, default: 8, min: 6, max: 32 },
    },

    // ─── 7. سجل التدقيق ───
    audit: {
      retentionDays: { type: Number, default: 365, min: 30, max: 3650 },
    },

    // ─── 8. الفواتير المطبوعة ───
    print: {
  showLogoWatermark: { type: Boolean, default: true },
  watermarkOpacity: { type: Number, default: 0.08, min: 0, max: 0.5 },
  invoiceHeader: { type: String, default: '', trim: true },
  invoiceFooter: { type: String, default: 'شكراً لتعاملكم معنا', trim: true },
  // ✅ الحقول الجديدة:
  fontSizeBase: { type: Number, default: 10, min: 8, max: 16 }, // حجم الخط الأساسي
  logoSize: { type: Number, default: 65, min: 40, max: 120 },   // عرض الشعار بالبكسل
  qrSize: { type: Number, default: 144, min: 80, max: 200 },    // حجم الـ QR بالبكسل
  watermarkSize: { type: Number, default: 120, min: 80, max: 200 }, // حجم العلامة المائية (مم)
},

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    minimize: false,
  }
);

/**
 * الحصول على الإعدادات (أو إنشاء الافتراضية).
 */
settingsSchema.statics.getSettings = async function getSettings() {
  let settings = await this.findOne({ key: SETTINGS_KEY });
  if (!settings) {
    settings = await this.create({ key: SETTINGS_KEY });
  }
  return settings;
};

export const Settings = model('Settings', settingsSchema);

export default Settings;