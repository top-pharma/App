/**
 * @file stocktakeValidator.js
 * @description Zod schemas لجلسات الجرد — #2.
 *
 * ✅ جديد (2026-11-19).
 */

import { z } from 'zod';

const objectIdSchema = z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'المُعرّف غير صالح.');
const optionalObjectIdSchema = z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'المُعرّف غير صالح.').optional().or(z.literal('').transform(() => undefined));
const optionalTextSchema = (max) => z.string().trim().max(max, 'النص طويل جداً.').optional().or(z.literal(''));

export const createStocktakeSchema = z.object({
  warehouse: objectIdSchema,
  scope: z.enum(['full', 'partial']).default('full'),
  itemFilter: z.object({
    category: z.string().trim().max(100).optional().or(z.literal('')),
    itemIds: z.array(objectIdSchema).optional().default([]),
  }).optional().default({}),
  freezeWarehouse: z.coerce.boolean().default(false),
  notes: optionalTextSchema(1000),
}).refine(
  (data) => {
    if (data.scope === 'full') return true;
    // partial: يحتاج category أو itemIds
    return Boolean(data.itemFilter?.category) || (Array.isArray(data.itemFilter?.itemIds) && data.itemFilter.itemIds.length > 0);
  },
  { message: 'الجرد الجزئي يتطلب تصنيفاً أو أصنافاً محددة.', path: ['itemFilter'] }
);

export const listStocktakesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['draft', 'in_progress', 'completed', 'cancelled', 'all']).optional(),
  warehouse: optionalObjectIdSchema,
  search: z.string().trim().max(100).optional(),
});

export const stocktakeIdParamsSchema = z.object({
  id: objectIdSchema,
});

export const stocktakeItemParamsSchema = z.object({
  id: objectIdSchema,
  idx: z.coerce.number().int().min(0),
});

export const updateItemCountSchema = z.object({
  countedQuantity: z.union([z.coerce.number().min(0), z.null(), z.literal('')]).optional(),
  notes: optionalTextSchema(500),
});

export const cancelStocktakeSchema = z.object({
  cancelReason: z.string().trim().min(2).max(500),
});

export default {
  createStocktakeSchema,
  listStocktakesQuerySchema,
  stocktakeIdParamsSchema,
  stocktakeItemParamsSchema,
  updateItemCountSchema,
  cancelStocktakeSchema,
};