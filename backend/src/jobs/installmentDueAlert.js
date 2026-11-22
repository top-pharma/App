/**
 * @file installmentDueAlert.js
 * @description
 * تنبيه تلقائي يومي للأقساط المستحقة والمتأخرة — #3.
 *
 * ✅ جديد (2026-11-18).
 *
 * - ينبّه قبل استحقاق القسط بـ installmentReminderDays (من Settings، default 3)
 * - ينبّه عند التأخر (كل يوم حتى السداد)
 * - يُرسل:
 *   • إشعار داخلي للمحاسبين والمديرين
 *   • إشعار داخلي للمندوب المسؤول
 *   • إيميل تجميعي (اختياري)
 * - الجدولة: يومياً الساعة 09:00 (توقيت الخرطوم)
 *
 * ⚠️ يعمل فقط على الفواتير التي paymentType='installments'.
 */

import cron from 'node-cron';

import { NOTIFICATION_TYPES, NOTIFICATION_LEVELS } from '../models/Notification.js';
import { Invoice, PAYMENT_TYPES, INSTALLMENT_STATUSES } from '../models/Invoice.js';
import { User, USER_ROLES } from '../models/User.js';
import { Settings } from '../models/Settings.js';
import { logger } from '../utils/logger.js';
import { env } from '../config/env.js';
import {
  sendAlertEmail,
  wrapEmailHtml,
  createNotificationIfNotRecent,
  formatDateShort,
  daysUntil,
} from './jobUtils.js';

// ============================================================
// 1) جلب المستلمين
// ============================================================

async function getInstallmentAlertRecipients() {
  try {
    return await User.find({
      role: { $in: [USER_ROLES.ADMIN, USER_ROLES.ACCOUNTANT] },
      isActive: true,
    })
      .select('_id name email role')
      .lean();
  } catch (error) {
    logger.error(`فشل جلب مستلمي تنبيهات الأقساط: ${error.message}`);
    return [];
  }
}

// ============================================================
// 2) منطق التنبيه
// ============================================================

export async function runInstallmentDueAlert() {
  const startTime = Date.now();
  logger.info('💰 [installmentDueAlert] بدء فحص الأقساط المستحقة...');

  try {
    // 1) قراءة عدد أيام التحذير
    const settings = await Settings.getSettings();
    const reminderDays = settings.sales?.installmentReminderDays ?? 3;
    const thresholdDate = new Date(Date.now() + reminderDays * 24 * 60 * 60 * 1000);
    const now = new Date();

    // 2) جلب كل الفواتير بالأقساط (غير مسددة بالكامل)
    const invoices = await Invoice.find({
      paymentType: PAYMENT_TYPES.INSTALLMENTS,
      status: { $nin: ['draft', 'cancelled', 'paid'] },
      remainingAmount: { $gt: 0 },
      'installments.0': { $exists: true },
    })
      .populate('pharmacy', 'name code')
      .populate('salesRep', '_id name email')
      .lean();

    if (invoices.length === 0) {
      logger.info('💰 [installmentDueAlert] لا توجد فواتير بأقساط نشطة.');
      return { invoicesProcessed: 0, installmentsAlerted: 0, notificationsCreated: 0 };
    }

    // 3) جلب المستلمين
    const recipients = await getInstallmentAlertRecipients();
    if (recipients.length === 0) {
      logger.warn('💰 [installmentDueAlert] لا يوجد مستلمون نشطون.');
      return { invoicesProcessed: 0, installmentsAlerted: 0, notificationsCreated: 0 };
    }

    let notificationsCreated = 0;
    let installmentsAlerted = 0;

    // 4) معالجة كل فاتورة
    for (const invoice of invoices) {
      const pendingInstallments = (invoice.installments || []).filter(
        (inst) => inst.status !== INSTALLMENT_STATUSES.PAID
      );

      for (const inst of pendingInstallments) {
        const dueDate = new Date(inst.dueDate);
        const daysLeft = Math.ceil((dueDate.getTime() - now.getTime()) / 86400000);

        // فقط إذا اقترب الاستحقاق أو تأخر
        if (daysLeft > reminderDays) continue;

        const isOverdue = daysLeft < 0;
        const level = isOverdue ? NOTIFICATION_LEVELS.DANGER : NOTIFICATION_LEVELS.WARNING;

        const title = isOverdue
          ? `قسط متأخر: ${invoice.invoiceNumber} (قسط ${inst.index})`
          : `قسط يستحق قريباً: ${invoice.invoiceNumber} (قسط ${inst.index})`;

        const message = isOverdue
          ? `القسط ${inst.index} من الفاتورة ${invoice.invoiceNumber} للصيدلية ${invoice.pharmacy?.name} متأخر بـ ${Math.abs(daysLeft)} يوم. المبلغ: ${(inst.amount - inst.paidAmount).toFixed(2)} SDG.`
          : `القسط ${inst.index} من الفاتورة ${invoice.invoiceNumber} للصيدلية ${invoice.pharmacy?.name} يستحق خلال ${daysLeft} يوم. المبلغ: ${(inst.amount - inst.paidAmount).toFixed(2)} SDG.`;

        const reference = {
          type: 'Invoice',
          id: invoice._id,
        };
        const link = `/sales/invoices/${invoice._id}`;

        // (أ) إشعار للمحاسبين والمديرين
        for (const recipient of recipients) {
          const created = await createNotificationIfNotRecent({
            recipient: recipient._id,
            type: isOverdue ? NOTIFICATION_TYPES.INSTALLMENT_OVERDUE : NOTIFICATION_TYPES.INSTALLMENT_DUE,
            level,
            title,
            message,
            link,
            reference,
            meta: {
              invoiceNumber: invoice.invoiceNumber,
              installmentIndex: inst.index,
              daysLeft,
              remainingAmount: inst.amount - inst.paidAmount,
            },
          });
          if (created) notificationsCreated += 1;
        }

        // (ب) إشعار للمندوب
        if (invoice.salesRep) {
          const created = await createNotificationIfNotRecent({
            recipient: invoice.salesRep._id,
            type: isOverdue ? NOTIFICATION_TYPES.INSTALLMENT_OVERDUE : NOTIFICATION_TYPES.INSTALLMENT_DUE,
            level,
            title,
            message,
            link,
            reference,
            meta: {
              invoiceNumber: invoice.invoiceNumber,
              installmentIndex: inst.index,
              daysLeft,
            },
          });
          if (created) notificationsCreated += 1;
        }

        installmentsAlerted += 1;
      }
    }

    const duration = Date.now() - startTime;
    logger.info(
      `💰 [installmentDueAlert] اكتمل: ${invoices.length} فاتورة، ${installmentsAlerted} قسط، ${notificationsCreated} إشعار (${duration}ms)`
    );

    return {
      invoicesProcessed: invoices.length,
      installmentsAlerted,
      notificationsCreated,
    };
  } catch (error) {
    logger.error(`💰 [installmentDueAlert] فشل: ${error.message}`);
    return { invoicesProcessed: 0, installmentsAlerted: 0, notificationsCreated: 0 };
  }
}

// ============================================================
// 3) الجدولة
// ============================================================

export function startInstallmentDueAlertJob() {
  const task = cron.schedule('0 9 * * *', runInstallmentDueAlert, {
    timezone: 'Africa/Khartoum',
    scheduled: true,
  });
  logger.info('💰 [installmentDueAlert] جدولة المهمة (09:00 الخرطوم).');
  return task;
}

export default {
  runInstallmentDueAlert,
  startInstallmentDueAlertJob,
};