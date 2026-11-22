/**
 * @file purchaseReceiptValidator.js
 * @description
 * مخططات Zod لإيصال الاستلام — #4 (البونص).
 *
 * ✅ جديد (2026-11-18).
 */

import { z } from 'zod';

// ============================================================
// قواعد مشتركة
// ============================================================

const objectIdSchema = z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'المُعرّف غير صالح.');
const optionalObjectIdSchema = z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'المُعرّف غير صالح.').optional().or(z.literal('').transform(() => undefined));
const optionalDateSchema = z.union([z.coerce.date({ invalid_type_error: 'تاريخ غير صالح.' }), z.null()]).optional();
const optionalTextSchema = (max) => z.string().trim().max(max, 'النص طويل جداً.').optional().or(z.literal(''));
const queryBooleanSchema = z.enum(['true', 'false']).transform((v) => v === 'true').optional();

// ============================================================
// عنصر البند
// ============================================================

const purchaseItemSchema = z.object({
  itemId: objectIdSchema.optional(),
  item: objectIdSchema.optional(),
  batch: z.string({ required_error: 'رقم الدفعة مطلوب.' }).trim().toUpperCase().min(1, 'رقم الدفعة مطلوب.').max(50, 'رقم الدفعة طويل جداً.'),
  productionDate: optionalDateSchema,
  expiry: z.coerce.date({ invalid_type_error: 'تاريخ الصلاحية مطلوب.' }),
  quantity: z.coerce.number().min(0.0001, 'الكمية يجب أن تكون أكبر من صفر.'),
  unit: optionalTextSchema(50),
  unitCost: z.coerce.number().min(0, 'التكلفة لا يمكن أن تكون سالبة.'),
  unitPrice: z.coerce.number().min(0).default(0),
  total: z.coerce.number().min(0),
  location: optionalTextSchema(100),
  // ✅ #4: البونص
  bonusQuantity: z.coerce.number().min(0).default(0),
  bonusPolicy: optionalTextSchema(100),
}).refine(
  (data) => Boolean(data.itemId || data.item),
  { message: 'معرف الصنف مطلوب (itemId أو item).', path: ['itemId'] }
);

// ============================================================
// إنشاء إيصال
// ============================================================

export const createPurchaseReceiptSchema = z.object({
  supplierId: objectIdSchema.optional(),
  supplier: objectIdSchema.optional(),
  warehouse: objectIdSchema,
  supplierInvoiceNumber: optionalTextSchema(50),
  receiptDate: optionalDateSchema,
  items: z.array(purchaseItemSchema).min(1, 'الإيصال يحتاج بنداً واحداً على الأقل.'),
  subtotal: z.coerce.number().min(0).default(0),
  discount: z.coerce.number().min(0).default(0),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  taxAmount: z.coerce.number().min(0).default(0),
  total: z.coerce.number().min(0),
  paymentType: z.enum(['cash', 'credit', 'partial']).default('cash'),
  initialPayment: z.union([z.coerce.number().min(0), z.object({ amount: z.coerce.number().min(0), method: z.enum(['cash', 'bank']).optional() })]).default(0),
  initialPaymentMethod: z.enum(['cash', 'bank']).optional(),
  paidAmount: z.coerce.number().min(0).default(0),
  remainingAmount: z.coerce.number().min(0).default(0),
  dueDate: optionalDateSchema,
  notes: optionalTextSchema(1000),
}).refine(
  (data) => Boolean(data.supplierId || data.supplier),
  { message: 'معرف المورد مطلوب (supplierId أو supplier).', path: ['supplierId'] }
);

// ============================================================
// تعديل إيصال (مسودة)
// ============================================================

export const updatePurchaseReceiptSchema = z.object({
  supplierId: objectIdSchema.optional(),
  supplier: objectIdSchema.optional(),
  warehouse: objectIdSchema.optional(),
  supplierInvoiceNumber: optionalTextSchema(50),
  items: z.array(purchaseItemSchema).min(1).optional(),
  discount: z.coerce.number().min(0).optional(),
  taxRate: z.coerce.number().min(0).max(100).optional(),
  paymentType: z.enum(['cash', 'credit', 'partial']).optional(),
  initialPayment: z.union([z.coerce.number().min(0), z.object({ amount: z.coerce.number().min(0), method: z.enum(['cash', 'bank']).optional() })]).optional(),
  initialPaymentMethod: z.enum(['cash', 'bank']).optional(),
  dueDate: optionalDateSchema,
  notes: optionalTextSchema(1000),
}).refine(
  (data) => Object.keys(data).length > 0,
  { message: 'لا توجد حقول للتعديل.' }
);

// ============================================================
// القائمة
// ============================================================

export const listPurchaseReceiptsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['draft', 'received', 'cancelled', 'all']).optional(),
  supplierId: optionalObjectIdSchema,
  supplier: optionalObjectIdSchema,
  warehouse: optionalObjectIdSchema,
  paymentType: z.enum(['cash', 'credit', 'partial']).optional(),
  search: z.string().trim().max(100).optional(),
  from: optionalDateSchema,
  to: optionalDateSchema,
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  sortBy: z.enum(['createdAt', 'receiptDate', 'total']).default('receiptDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// ============================================================
// تأكيد / إلغاء
// ============================================================

export const confirmPurchaseReceiptSchema = z.object({
  initialPayment: z.union([z.coerce.number().min(0), z.object({ amount: z.coerce.number().min(0), method: z.enum(['cash', 'bank']).optional() })]).optional(),
  initialPaymentMethod: z.enum(['cash', 'bank']).optional(),
  cashFundId: optionalObjectIdSchema,
  bankAccountId: optionalObjectIdSchema,
});

export const cancelPurchaseReceiptSchema = z.object({
  cancelReason: optionalTextSchema(500),
});

export const purchaseReceiptIdParamsSchema = z.object({
  id: objectIdSchema,
});

// ============================================================
// تصدير موحد
// ============================================================

export default {
  createPurchaseReceiptSchema,
  updatePurchaseReceiptSchema,
  listPurchaseReceiptsQuerySchema,
  confirmPurchaseReceiptSchema,
  cancelPurchaseReceiptSchema,
  purchaseReceiptIdParamsSchema,
};