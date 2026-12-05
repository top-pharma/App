/**
 * @file itemRoutes.js
 * @description
 * مسارات الأصناف (/api/items).
 *
 * ✅ v25.3 (2026-12-05):
 * - إضافة GET /lookup (قائمة مبسّطة للأصناف — للفلاتر).
 * - ⚠️ يجب أن يكون /lookup قبل /:id (Express يطابق بالترتيب).
 *
 * ✅ v10.x (سابق):
 * - إضافة POST /:id/add-stock (إضافة كمية لصنف).
 * - إضافة DELETE /:id/permanent (حذف نهائي).
 */

import express from 'express';

import {
  listItems,
  lookupItems, // ✅ v25.3
  getItem,
  getItemByBarcode,
  createItem,
  updateItem,
  deleteItem,
  deleteItemPermanently,
  addStockToItem,
} from '../controllers/itemController.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { requirePermissions } from '../middlewares/rbacMiddleware.js';
import {
  createItemSchema,
  updateItemSchema,
  listItemsQuerySchema,
  lookupItemsQuerySchema, // ✅ v25.3
  itemIdParamsSchema,
  itemBarcodeParamsSchema,
} from '../validators/itemValidator.js';
import {
  validateBody,
  validateQuery,
  validateParams,
} from '../middlewares/validateMiddleware.js';
import { auditAction } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../models/AuditLog.js';

const router = express.Router();

router.use(requireAuth);

// ═══════════════════════════════════════════════════════════
// 1) القراءة (List + Lookup)
// ═══════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────
// GET /api/items
// ────────────────────────────────────────────────────────────
router.get(
  '/',
  requirePermissions('items.read'),
  validateQuery(listItemsQuerySchema),
  listItems
);

// ────────────────────────────────────────────────────────────
// ✅ v25.3: GET /api/items/lookup
// ⚠️ يجب أن يكون قبل /:id (Express يطابق بالترتيب)
// ────────────────────────────────────────────────────────────
router.get(
  '/lookup',
  requirePermissions('items.read'),
  validateQuery(lookupItemsQuerySchema),
  lookupItems
);

// ────────────────────────────────────────────────────────────
// GET /api/items/barcode/:barcode
// ⚠️ يجب أن يكون قبل /:id
// ────────────────────────────────────────────────────────────
router.get(
  '/barcode/:barcode',
  requirePermissions('items.read'),
  validateParams(itemBarcodeParamsSchema),
  getItemByBarcode
);

// ═══════════════════════════════════════════════════════════
// 2) الإنشاء
// ═══════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────
// POST /api/items
// ────────────────────────────────────────────────────────────
router.post(
  '/',
  requirePermissions('items.create'),
  validateBody(createItemSchema),
  auditAction({
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Item',
    description: 'إنشاء صنف جديد',
  }),
  createItem
);

// ═══════════════════════════════════════════════════════════
// 3) التفاصيل (GET /:id) — بعد كل المسارات الثابتة
// ═══════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────
// GET /api/items/:id
// ────────────────────────────────────────────────────────────
router.get(
  '/:id',
  requirePermissions('items.read'),
  validateParams(itemIdParamsSchema),
  getItem
);

// ═══════════════════════════════════════════════════════════
// 4) التعديل
// ═══════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────
// PATCH /api/items/:id
// ────────────────────────────────────────────────────────────
router.patch(
  '/:id',
  requirePermissions('items.update'),
  validateParams(itemIdParamsSchema),
  validateBody(updateItemSchema),
  auditAction({
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Item',
    description: 'تعديل صنف',
  }),
  updateItem
);

// ═══════════════════════════════════════════════════════════
// 5) إضافة كمية (Add Stock)
// ═══════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────
// POST /api/items/:id/add-stock
// ────────────────────────────────────────────────────────────
router.post(
  '/:id/add-stock',
  requirePermissions('items.update'),
  validateParams(itemIdParamsSchema),
  auditAction({
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Item',
    description: 'إضافة كمية لصنف',
  }),
  addStockToItem
);

// ═══════════════════════════════════════════════════════════
// 6) الحذف (Soft + Hard)
// ═══════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────
// DELETE /api/items/:id/permanent — Hard Delete
// ⚠️ يجب أن يكون قبل /:id (نفس نمط customerRoutes/supplierRoutes)
// ────────────────────────────────────────────────────────────
router.delete(
  '/:id/permanent',
  requirePermissions('items.delete'),
  validateParams(itemIdParamsSchema),
  auditAction({
    action: AUDIT_ACTIONS.DELETE,
    resource: 'Item',
    description: 'حذف نهائي لصنف',
  }),
  deleteItemPermanently
);

// ────────────────────────────────────────────────────────────
// DELETE /api/items/:id — Soft Delete (تعطيل)
// ────────────────────────────────────────────────────────────
router.delete(
  '/:id',
  requirePermissions('items.delete'),
  validateParams(itemIdParamsSchema),
  auditAction({
    action: AUDIT_ACTIONS.DELETE,
    resource: 'Item',
    description: 'تعطيل صنف',
  }),
  deleteItem
);

export default router;