/**
 * @file stockAdjustmentValidator.js
 * @description Zod schemas لضبط المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 */

import { z } from 'zod';

const objectIdSchema = z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'المُعرّف غير صالح.');
const optionalObjectIdSchema = z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'المُعرّف غير صالح.').optional().or(z.literal('').transform(() => undefined));
const optionalDateSchema = z.union([z.coerce.date({ invalid_type_error: 'تاريخ غير صالح.' }), z.null()]).optional();
const optionalTextSchema = (max) => z.string().trim().max(max, 'النص طويل جداً.').optional().or(z.literal(''));

const adjustmentItemSchema = z.object({
  item: objectIdSchema,
  batch: z.string({ required_error: 'رقم الدفعة مطلوب.' }).trim().toUpperCase().min(1).max(50),
  expiry: optionalDateSchema,
  quantityBefore: z.coerce.number().min(0, 'الكمية قبل لا يمكن أن تكون سالبة.'),
  quantityAfter: z.coerce.number().min(0, 'الكمية بعد لا يمكن أن تكون سالبة.'),
  difference: z.coerce.number(),
  unitCost: z.coerce.number().min(0).default(0),
  notes: optionalTextSchema(500),
}).refine((data) => Math.abs((data.quantityAfter || 0) - (data.quantityBefore || 0)) > 0.0001, {
  message: 'الفرق لا يمكن أن يكون صفراً.',
  path: ['quantityAfter'],
});

export const createAdjustmentSchema = z.object({
  warehouse: objectIdSchema,
  adjustmentType: z.enum(['stocktake', 'damage', 'theft', 'expiry', 'data_entry_error', 'other']).default('stocktake'),
  reason: optionalTextSchema(500),
  items: z.array(adjustmentItemSchema).min(1, 'المستند يحتاج بنداً واحداً على الأقل.'),
  notes: optionalTextSchema(1000),
});

export const listAdjustmentsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['draft', 'pending_approval', 'approved', 'rejected', 'cancelled', 'all']).optional(),
  adjustmentType: z.enum(['stocktake', 'damage', 'theft', 'expiry', 'data_entry_error', 'other']).optional(),
  warehouse: optionalObjectIdSchema,
  search: z.string().trim().max(100).optional(),
  from: optionalDateSchema,
  to: optionalDateSchema,
});

export const adjustmentIdParamsSchema = z.object({
  id: objectIdSchema,
});

export const rejectAdjustmentSchema = z.object({
  rejectionReason: z.string().trim().min(2, 'سبب الرفض مطلوب.').max(500),
});

export const cancelAdjustmentSchema = z.object({
  cancelReason: z.string().trim().min(2, 'سبب الإلغاء مطلوب.').max(500),
});

export default {
  createAdjustmentSchema,
  listAdjustmentsQuerySchema,
  adjustmentIdParamsSchema,
  rejectAdjustmentSchema,
  cancelAdjustmentSchema,
};