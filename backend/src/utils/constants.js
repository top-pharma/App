/**
 * @file constants.js
 * @description
 * الثوابت المشتركة في التطبيق — Phase 0-5.
 *
 * ✅ v10.15 (2026-11-18) — #9 + #3 تجهيزاً:
 * - + SALES_REP_TARGET_PERIODS + SALES_REP_TARGET_STATUSES
 * - + COMMISSION_BASED_ON
 * - + INSTALLMENT_STATUSES (تجهيزاً لـ #3)
 * - + NOTIFICATION_TYPES.INSTALLMENT_DUE + INSTALLMENT_OVERDUE
 */

import { AUDIT_ACTIONS } from '../models/AuditLog.js';
export { AUDIT_ACTIONS };

/* ─────────────────────────────────────────────────────────────
 * 1) أكواد الأدوار
 * ───────────────────────────────────────────────────────────── */
export const ROLE_CODES = Object.freeze({
  ADMIN: 'admin',
  STOREKEEPER: 'storekeeper',
  ACCOUNTANT: 'accountant',
  SALES_REP: 'sales_rep',
  PHARMACY: 'pharmacy',
});

/* ─────────────────────────────────────────────────────────────
 * 2) حالات الفاتورة
 * ───────────────────────────────────────────────────────────── */
export const INVOICE_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  PARTIAL: 'partial',
  PAID: 'paid',
  OVERDUE: 'overdue',
  CANCELLED: 'cancelled',
});

/* ─────────────────────────────────────────────────────────────
 * 3) أنواع الدفع
 * ───────────────────────────────────────────────────────────── */
export const PAYMENT_TYPES = Object.freeze({
  CASH: 'cash',
  CREDIT: 'credit',
  INSTALLMENTS: 'installments',
});

/* ─────────────────────────────────────────────────────────────
 * 4) طرق الدفع
 * ───────────────────────────────────────────────────────────── */
export const PAYMENT_METHODS = Object.freeze({
  CASH: 'cash',
  BANK: 'bank',
});

/* ─────────────────────────────────────────────────────────────
 * 5) الحركات النقدية
 * ───────────────────────────────────────────────────────────── */
export const CASH_TRANSACTION_DIRECTIONS = Object.freeze({
  IN: 'in',
  OUT: 'out',
});

export const CASH_TRANSACTION_METHODS = Object.freeze({
  CASH: 'cash',
  BANK: 'bank',
});

export const CASH_TRANSACTION_REFERENCES = Object.freeze({
  MANUAL: 'manual',
  INVOICE: 'invoice',
  CUSTOMER_RETURN: 'customer_return',
  PURCHASE: 'purchase',
  SUPPLIER_RETURN: 'supplier_return',
  TRANSFER: 'transfer',
  EXPENSE: 'expense',
  SALES_REP_TRANSACTION: 'sales_rep_transaction',
});

/* ─────────────────────────────────────────────────────────────
 * 6) حالات مرتجع العميل
 * ───────────────────────────────────────────────────────────── */
export const CUSTOMER_RETURN_STATUS = Object.freeze({
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
});

export const CUSTOMER_RETURN_SETTLEMENT = Object.freeze({
  CASH_REFUND: 'cash_refund',
  BALANCE_DEDUCTION: 'balance_deduction',
});

/* ─────────────────────────────────────────────────────────────
 * 7) حالات مرتجع المورد
 * ───────────────────────────────────────────────────────────── */
export const SUPPLIER_RETURN_STATUS = Object.freeze({
  DRAFT: 'draft',
  SENT: 'sent',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
});

export const SUPPLIER_RETURN_SETTLEMENT = Object.freeze({
  CREDIT_NOTE: 'credit_note',
  REPLACEMENT: 'replacement',
  CASH_REFUND: 'cash_refund',
});

/* ─────────────────────────────────────────────────────────────
 * 8) حالات إيصال الاستلام
 * ───────────────────────────────────────────────────────────── */
export const PURCHASE_RECEIPT_STATUS = Object.freeze({
  DRAFT: 'draft',
  RECEIVED: 'received',
  CANCELLED: 'cancelled',
});

/* ─────────────────────────────────────────────────────────────
 * 9) أنواع القيود المحاسبية
 * ───────────────────────────────────────────────────────────── */
export const ACCOUNTING_ENTRY_TYPES = Object.freeze({
  SALE_CASH: 'SALE_CASH',
  SALE_CREDIT: 'SALE_CREDIT',
  SALE_RETURN: 'SALE_RETURN',
  CUSTOMER_PAYMENT: 'CUSTOMER_PAYMENT',
  PURCHASE: 'PURCHASE',
  PURCHASE_RETURN: 'PURCHASE_RETURN',
  CASH_TRANSFER: 'CASH_TRANSFER',
  CASH_DEPOSIT: 'CASH_DEPOSIT',
  CASH_WITHDRAWAL: 'CASH_WITHDRAWAL',
  EXPENSE: 'EXPENSE',
  OPENING: 'OPENING',
  ADJUSTMENT: 'ADJUSTMENT',
  REVERSAL: 'REVERSAL',
});

/* ─────────────────────────────────────────────────────────────
 * 10) أنواع الإشعارات
 * ───────────────────────────────────────────────────────────── */
export const NOTIFICATION_TYPES = Object.freeze({
  STOCK_LOW: 'stock_low',
  STOCK_EXPIRING: 'stock_expiring',
  STOCK_EXPIRED: 'stock_expired',
  INVOICE_DUE: 'invoice_due',
  INVOICE_OVERDUE: 'invoice_overdue',
  // ✅ #3: تجهيزاً — لا تُستخدم حتى تنفيذ #3
  INSTALLMENT_DUE: 'installment_due',
  INSTALLMENT_OVERDUE: 'installment_overdue',
  CHECK_DUE: 'check_due',
  CHECK_OVERDUE: 'check_overdue',
  RETURN_GRACE_WARNING: 'return_grace_warning',
  SALES_REP_SETTLEMENT: 'sales_rep_settlement',
  ACCOUNT_LOCKED: 'account_locked',
  SYSTEM: 'system',
});

export const NOTIFICATION_LEVELS = Object.freeze({
  INFO: 'info',
  WARNING: 'warning',
  DANGER: 'danger',
});

/* ─────────────────────────────────────────────────────────────
 * 11) أنواع المخازن
 * ───────────────────────────────────────────────────────────── */
export const WAREHOUSE_TYPES = Object.freeze({
  MAIN: 'main',
  BRANCH: 'branch',
});

/* ─────────────────────────────────────────────────────────────
 * 12) ✅ #9 — أساس احتساب العمولة (re-export من Commission.js)
 * ───────────────────────────────────────────────────────────── */
export const COMMISSION_BASED_ON = Object.freeze({
  SUBTOTAL: 'subtotal',
  COLLECTED: 'collected',
  MARGIN: 'margin',
});

/* ─────────────────────────────────────────────────────────────
 * 13) ✅ #9 — أنواع فترات أهداف المناديب
 * ───────────────────────────────────────────────────────────── */
export const SALES_REP_TARGET_PERIODS = Object.freeze({
  MONTHLY: 'monthly',
  QUARTERLY: 'quarterly',
  YEARLY: 'yearly',
});

export const SALES_REP_TARGET_STATUSES = Object.freeze({
  ACTIVE: 'active',
  ACHIEVED: 'achieved',
  MISSED: 'missed',
  CANCELLED: 'cancelled',
});

/* ─────────────────────────────────────────────────────────────
 * 14) ✅ #3 — تجهيزاً: حالات الأقساط
 * ───────────────────────────────────────────────────────────── */
export const INSTALLMENT_STATUSES = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
  PARTIAL: 'partial',
  OVERDUE: 'overdue',
});

/* ─────────────────────────────────────────────────────────────
 * 15) ثوابت مالية
 * ───────────────────────────────────────────────────────────── */
export const CURRENCY = 'SDG';
export const ROUNDING_TOLERANCE = 0.01;

/* ─────────────────────────────────────────────────────────────
 * 16) التصدير الافتراضي
 * ───────────────────────────────────────────────────────────── */

/* ─────────────────────────────────────────────────────────────
 * 17) ✅ #2: جرد المخازن (Stocktake + StockAdjustment)
 * ───────────────────────────────────────────────────────────── */

export const STOCK_ADJUSTMENT_TYPES = Object.freeze({
  STOCKTAKE: 'stocktake',
  DAMAGE: 'damage',
  THEFT: 'theft',
  EXPIRY: 'expiry',
  DATA_ENTRY_ERROR: 'data_entry_error',
  OTHER: 'other',
});

export const STOCK_ADJUSTMENT_STATUSES = Object.freeze({
  DRAFT: 'draft',
  PENDING_APPROVAL: 'pending_approval',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});

export const STOCKTAKE_SCOPES = Object.freeze({
  FULL: 'full',
  PARTIAL: 'partial',
});

export const STOCKTAKE_STATUSES = Object.freeze({
  DRAFT: 'draft',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

export const STOCK_ADJUSTMENT_TYPE_LABELS = Object.freeze({
  stocktake: 'جرد',
  damage: 'تلف',
  theft: 'سرقة',
  expiry: 'انتهاء صلاحية',
  data_entry_error: 'خطأ إدخال',
  other: 'أخرى',
});



export default {
  AUDIT_ACTIONS,
  ROLE_CODES,
  INVOICE_STATUS,
  PAYMENT_TYPES,
  PAYMENT_METHODS,
  CASH_TRANSACTION_DIRECTIONS,
  CASH_TRANSACTION_METHODS,
  CASH_TRANSACTION_REFERENCES,
  CUSTOMER_RETURN_STATUS,
  CUSTOMER_RETURN_SETTLEMENT,
  SUPPLIER_RETURN_STATUS,
  SUPPLIER_RETURN_SETTLEMENT,
  PURCHASE_RECEIPT_STATUS,
  ACCOUNTING_ENTRY_TYPES,
  NOTIFICATION_TYPES,
  NOTIFICATION_LEVELS,
  WAREHOUSE_TYPES,
  COMMISSION_BASED_ON,
  SALES_REP_TARGET_PERIODS,
  SALES_REP_TARGET_STATUSES,
  INSTALLMENT_STATUSES,
  CURRENCY,
  ROUNDING_TOLERANCE,
    STOCK_ADJUSTMENT_TYPES,
  STOCK_ADJUSTMENT_STATUSES,
  STOCKTAKE_SCOPES,
  STOCKTAKE_STATUSES,
  STOCK_ADJUSTMENT_TYPE_LABELS,
};