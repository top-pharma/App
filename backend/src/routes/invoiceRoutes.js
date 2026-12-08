/**
 * @file invoiceRoutes.js
 * @description مسارات الفواتير — Phase 2.5 (مع المسودات) + تصدير PDF.
 *
 * ⚠️ ترتيب المسارات:
 * - /my-invoices قبل /:id
 * - /draft قبل /:id
 * - /:id/pdf قبل /:id (جديد)
 * - /:id/finalize و /:id/draft بعد /:id
 */

import express from 'express';

import {
  listInvoices,
  getInvoice,
  getMyInvoices,
  createInvoice,
  createDraft,
  finalizeInvoice,
  updateDraft,
  updateInvoice,
  cancelInvoice,
  registerPayment,
  getInstallmentsDue,
} from '../controllers/invoiceController.js';
import { generateInvoicePdf } from '../services/invoicePdfService.js'; // ✅ استيراد خدمة PDF

import { requireAuth } from '../middlewares/authMiddleware.js';
import {
  requirePermissions,
  scopeSalesRepToOwnCustomers,
  scopePharmacyToOwnData,
} from '../middlewares/rbacMiddleware.js';
import {
  validateBody,
  validateQuery,
  validateParams,
} from '../middlewares/validateMiddleware.js';
import { auditAction } from '../middlewares/auditLogMiddleware.js';
import { AUDIT_ACTIONS } from '../models/AuditLog.js';

import Invoice from '../models/Invoice.js'; // ✅ استيراد مباشر لجلب الفاتورة
import Settings from '../models/Settings.js'; // ✅ استيراد مباشر لجلب إعدادات الشركة

import {
  createInvoiceSchema,
  createDraftInvoiceSchema,
  updateDraftInvoiceSchema,
  finalizeInvoiceSchema,
  updateInvoiceSchema,
  listInvoicesQuerySchema,
  cancelInvoiceSchema,
  registerPaymentSchema,
  invoiceIdParamsSchema,
} from '../validators/invoiceValidator.js';

const router = express.Router();

router.use(requireAuth);

// ============================================================
// 1) القراءة
// ============================================================

router.get(
  '/',
  requirePermissions('invoices.view'),
  scopeSalesRepToOwnCustomers,
  validateQuery(listInvoicesQuerySchema),
  listInvoices
);

// ⚠️ قبل /:id
router.get(
  '/my-invoices',
  requirePermissions('invoices.view'),
  scopePharmacyToOwnData,
  validateQuery(listInvoicesQuerySchema),
  getMyInvoices
);

// ============================================================
// ✅ 2) تصدير PDF (جديد) — يجب أن يكون قبل /:id
// ============================================================
router.get(
  '/:id/pdf',
  requirePermissions('invoices.view'),
  validateParams(invoiceIdParamsSchema),
  scopeSalesRepToOwnCustomers,
  scopePharmacyToOwnData,
  async (req, res, next) => {
    try {
      // 1. جلب الفاتورة (بنفس populate الموجود في getInvoice)
      const invoice = await Invoice.findById(req.params.id)
        .populate('pharmacy', 'name phone code address')
        .populate('salesRep', 'name email')
        .populate('warehouse', 'name code')
        .populate('items.item', 'tradeName scientificName units')
        .lean();

      if (!invoice) {
        return res.status(404).json({
          success: false,
          error: { code: 'INVOICE_NOT_FOUND', message: 'الفاتورة غير موجودة' },
        });
      }

      // 2. التحقق من الصلاحيات (Scope)
      if (
        req.scope?.salesRepId &&
        String(invoice.salesRep?._id) !== String(req.scope.salesRepId)
      ) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'غير مصرح' },
        });
      }
      if (
        req.scope?.customerId &&
        String(invoice.pharmacy?._id) !== String(req.scope.customerId)
      ) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'غير مصرح' },
        });
      }

      // 3. جلب إعدادات الشركة
      const settings = await Settings.getSettings();
      const company = settings?.company || {};

      // 4. توليد PDF
      const pdfBytes = await generateInvoicePdf(invoice, company);

      // 5. إرسال الملف
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="invoice-${invoice.invoiceNumber}.pdf"`
      );
      res.send(Buffer.from(pdfBytes));
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// 3) القراءة الفردية
// ============================================================
router.get(
  '/:id',
  requirePermissions('invoices.view'),
  validateParams(invoiceIdParamsSchema),
  scopeSalesRepToOwnCustomers,
  scopePharmacyToOwnData,
  getInvoice
);

// ✅ #3: الأقساط المستحقة لفاتورة محددة
router.get(
  '/:id/installments-due',
  requirePermissions('invoices.view'),
  validateParams(invoiceIdParamsSchema),
  scopeSalesRepToOwnCustomers,
  scopePharmacyToOwnData,
  getInstallmentsDue
);

// ============================================================
// 4) الإنشاء (فاتورة نهائية أو مسودة)
// ============================================================

router.post(
  '/',
  requirePermissions('invoices.create'),
  validateBody(createInvoiceSchema),
  auditAction({
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Invoice',
    description: 'إنشاء فاتورة مبيعات جديدة',
  }),
  createInvoice
);

router.post(
  '/draft',
  requirePermissions('invoices.create'),
  validateBody(createDraftInvoiceSchema),
  auditAction({
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Invoice',
    description: 'إنشاء مسودة فاتورة',
  }),
  createDraft
);

// ============================================================
// 5) التعديل
// ============================================================

router.patch(
  '/:id/draft',
  requirePermissions('invoices.update'),
  validateParams(invoiceIdParamsSchema),
  validateBody(updateDraftInvoiceSchema),
  auditAction({
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    description: 'تعديل مسودة فاتورة',
  }),
  updateDraft
);

router.patch(
  '/:id',
  requirePermissions('invoices.update'),
  validateParams(invoiceIdParamsSchema),
  validateBody(updateInvoiceSchema),
  auditAction({
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    description: 'تعديل بيانات الفاتورة',
  }),
  updateInvoice
);

// ============================================================
// 6) الإجراءات
// ============================================================

router.post(
  '/:id/finalize',
  requirePermissions('invoices.create'),
  validateParams(invoiceIdParamsSchema),
  validateBody(finalizeInvoiceSchema),
  auditAction({
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    description: 'اعتماد مسودة فاتورة',
  }),
  finalizeInvoice
);

router.patch(
  '/:id/cancel',
  requirePermissions('invoices.cancel'),
  validateParams(invoiceIdParamsSchema),
  validateBody(cancelInvoiceSchema),
  auditAction({
    action: AUDIT_ACTIONS.DELETE,
    resource: 'Invoice',
    description: 'إلغاء فاتورة',
  }),
  cancelInvoice
);

router.post(
  '/:id/payments',
  requirePermissions('invoices.update'),
  validateParams(invoiceIdParamsSchema),
  validateBody(registerPaymentSchema),
  auditAction({
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Invoice',
    description: 'تسجيل دفعة على فاتورة',
  }),
  registerPayment
);

export default router;