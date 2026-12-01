/**
 * @file Item.js
 * @description
 * Ù†Ù…ÙˆØ°Ø¬ Ø§Ù„ØµÙ†Ù Ø§Ù„Ø¯ÙˆØ§Ø¦ÙŠ â€” Phase 2.5.
 *
 * âš ï¸ Ø¥Ø¶Ø§ÙØ© Phase 2.5:
 * - minMarginPercent: ØªØ¬Ø§ÙˆØ² Ø®Ø§Øµ Ø¨Ø§Ù„ØµÙ†Ù (ÙŠÙØªØ¬Ø§ÙˆØ² Settings.sales.minMarginPercent).
 * - maxDiscountPercent: ØªØ¬Ø§ÙˆØ² Ø®Ø§Øµ Ø¨Ø§Ù„ØµÙ†Ù (ÙŠÙØªØ¬Ø§ÙˆØ² Settings.sales.maxDiscountPercent).
 */

import mongoose from 'mongoose';

const { Schema, model } = mongoose;

export const ITEM_CATEGORIES = Object.freeze({
  MEDICINE: 'medicine',
  COSMETICS: 'cosmetics',
  SUPPLEMENTS: 'supplements',
  MEDICAL_SUPPLIES: 'medical_supplies',
  OTHER: 'other',
});

const unitSubSchema = new Schema(
  {
    name: { type: String, trim: true, default: '' },
    contains: { type: Number, default: 1, min: 1 },
    barcode: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    price: { type: Number, default: 0, min: 0 },
    cost: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const itemSchema = new Schema(
  {
    // â”€â”€â”€ 1. Ø§Ù„Ø£Ø³Ù…Ø§Ø¡ â”€â”€â”€
    scientificName: {
      type: String,
      required: [true, 'Ø§Ù„Ø§Ø³Ù… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ù…Ø·Ù„ÙˆØ¨.'],
      trim: true,
      maxlength: [200, 'Ø§Ù„Ø§Ø³Ù… Ø§Ù„Ø¹Ù„Ù…ÙŠ Ø·ÙˆÙŠÙ„ Ø¬Ø¯Ø§Ù‹.'],
      index: true,
    },
    tradeName: {
      type: String,
      required: [true, 'Ø§Ù„Ø§Ø³Ù… Ø§Ù„ØªØ¬Ø§Ø±ÙŠ Ù…Ø·Ù„ÙˆØ¨.'],
      trim: true,
      maxlength: [200, 'Ø§Ù„Ø§Ø³Ù… Ø§Ù„ØªØ¬Ø§Ø±ÙŠ Ø·ÙˆÙŠÙ„ Ø¬Ø¯Ø§Ù‹.'],
      index: true,
    },
    tradeNameEn: { type: String, trim: true, default: '' },
    manufacturer: { type: String, trim: true, default: '', index: true },
    originCountry: { type: String, trim: true, default: '' },

    category: {
      type: String,
      required: [true, 'Ø§Ù„ØªØµÙ†ÙŠÙ Ù…Ø·Ù„ÙˆØ¨.'],
      trim: true,
      lowercase: true,
      default: ITEM_CATEGORIES.MEDICINE,
      index: true,
    },

    // â”€â”€â”€ 2. Ø§Ù„Ø¨Ø§Ø±ÙƒÙˆØ¯ ÙˆØ§Ù„ØªØ³Ø¬ÙŠÙ„ â”€â”€â”€
    barcode: { type: String, unique: true, sparse: true, trim: true },
    registrationNumber: { type: String, trim: true, default: '', index: true },
    dosageForm: { type: String, trim: true, default: '' },
    strength: { type: String, trim: true, default: '' },

    // â”€â”€â”€ 3. Ø§Ù„ÙˆØ­Ø¯Ø§Øª â”€â”€â”€
    units: {
      base: { type: unitSubSchema, default: () => ({}) },
      packaging: { type: unitSubSchema, default: () => ({}) },
      smallest: { type: unitSubSchema, default: () => ({}) },
    },

    supportedUnits: { type: [String], default: [] },
    defaultSaleUnit: { type: String, trim: true, default: '' },

    // â”€â”€â”€ 4. Ø§Ù„Ù…Ø®Ø²ÙˆÙ† â”€â”€â”€
    reorderLevel: { type: Number, default: 0, min: 0 },
    warehouse: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
    prescriptionRequired: { type: Boolean, default: false },
    storageConditions: { type: String, trim: true, default: '' },

    // â”€â”€â”€ 5. âœ… Phase 2.5: Ø³ÙŠØ§Ø³Ø§Øª ØªØ³Ø¹ÙŠØ± Ø®Ø§ØµØ© â”€â”€â”€
    /**
     * ØªØ¬Ø§ÙˆØ² Ù‡Ø§Ù…Ø´ Ø§Ù„Ø±Ø¨Ø­ Ø§Ù„Ø£Ø¯Ù†Ù‰ (Null = Ø§Ø³ØªØ®Ø¯Ù… Settings.sales.minMarginPercent).
     * Ù…ÙÙŠØ¯ Ù„Ù„Ø£Ø¯ÙˆÙŠØ© Ø°Ø§Øª Ø§Ù„Ø³Ø¹Ø± Ø§Ù„Ø­Ø³Ø§Ø³ (Ø§Ù„Ø£Ù†Ø³ÙˆÙ„ÙŠÙ† Ù…Ø«Ù„Ø§Ù‹ â€” Ù‡Ø§Ù…Ø´ Ø£Ù‚Ù„).
     */
    minMarginPercent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },

    /**
     * ØªØ¬Ø§ÙˆØ² Ø£Ù‚ØµÙ‰ Ø®ØµÙ… Ù…Ø³Ù…ÙˆØ­ (Null = Ø§Ø³ØªØ®Ø¯Ù… Settings.sales.maxDiscountPercent).
     * Ù…ÙÙŠØ¯ Ù„Ù„Ø£Ø¯ÙˆÙŠØ© Ø°Ø§Øª Ø§Ù„Ù‡Ø§Ù…Ø´ Ø§Ù„Ù…Ù†Ø®ÙØ¶.
     */
    maxDiscountPercent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },

    // â”€â”€â”€ 6. Ø§Ù„Ø­Ø§Ù„Ø© â”€â”€â”€
    isActive: { type: Boolean, default: true, index: true },
    notes: { type: String, trim: true, default: '', maxlength: [1000, 'Ø§Ù„Ù…Ù„Ø§Ø­Ø¸Ø§Øª Ø·ÙˆÙŠÙ„Ø© Ø¬Ø¯Ø§Ù‹.'] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

itemSchema.index({ isActive: 1, category: 1, tradeName: 1 });
itemSchema.index({ scientificName: 'text', tradeName: 'text', tradeNameEn: 'text' });

itemSchema.methods.isBelowReorder = function isBelowReorder(currentQuantity) {
  if (!this.reorderLevel || this.reorderLevel <= 0) return false;
  return currentQuantity <= this.reorderLevel;
};

export const Item = model('Item', itemSchema);

export default Item;