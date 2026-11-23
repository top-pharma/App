/**
 * @file settingsController.js
 * @description
 * منطق إعدادات النظام (Singleton).
 *
 * ✅ v10.15: تحسين أمني ($ + __) + isKnownPath.
 *
 * ✅ v10.15b (2026-11-23) — Hotfix #16:
 * - إصلاح: `.lean()` لا يطبّق schema defaults، لذلك الحقول الجديدة في
 *   `company` (qrCodeUrl/bankName/bankAccountNumber/bankAccountName/terms)
 *   لا تظهر عند القراءة إن لم تكن مخزَّنة بعد.
 * - الحل: استخدام `Settings.getSettings()` + `.toObject()` (يطبّق defaults)
 *   بدلاً من `.lean()` في getSettings و updateSettings.
 * - لا تغيير في منطق `updateSettings` (isKnownPath يُقرأ من schema الحقيقي).
 */

import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { Settings, SETTINGS_KEY } from '../models/Settings.js';
import { AppError, asyncHandler } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';

const isSafeKey = (key) => {
  if (typeof key !== 'string' || !key) return false;
  if (key.startsWith('$') || key.includes('$')) return false;
  if (key.startsWith('__')) return false;
  return true;
};

const isKnownPath = (path) => {
  return Boolean(Settings.schema.paths[path]);
};

/**
 * GET /api/settings
 *
 * ✅ v10.15b: نستخدم getSettings() + toObject() لضمان تطبيق schema defaults
 * على الحقول الناقصة في المستند المخزَّن (مثل حقول #16 الجديدة).
 */
export const getSettings = asyncHandler(async (req, res) => {
  const doc = await Settings.getSettings();   // ينشئ إن لم يوجد + يطبّق defaults
  const settings = doc.toObject();            // defaults مطبقة على المفقود

  return res.status(200).json({
    success: true,
    data: settings,
  });
});

/**
 * PATCH /api/settings
 * تحديث جزئي (dot-paths).
 */
export const updateSettings = asyncHandler(async (req, res) => {
  const updates = req.body || {};

  const beforeDoc = await Settings.findOne({ key: SETTINGS_KEY });
  if (!beforeDoc) {
    throw new AppError(
      'الإعدادات غير مهيأة. شغّل Seed أولاً.',
      404,
      'SETTINGS_NOT_FOUND'
    );
  }
  const before = beforeDoc.toObject();

  // ─── بناء كائن التحديث (dot-paths) ───
  const setObj = {};
  const SECTIONS = [
    'company',
    'currency',
    'locale',
    'sales',
    'inventory',
    'finance',
    'security',
    'audit',
    'print',
  ];

  const rejectedKeys = [];

  for (const section of SECTIONS) {
    const sectionData = updates[section];
    if (!sectionData || typeof sectionData !== 'object') continue;

    for (const [key, value] of Object.entries(sectionData)) {
      if (value === undefined) continue;

      if (!isSafeKey(key)) {
        rejectedKeys.push(`${section}.${key}`);
        continue;
      }

      // ─── sales.prefixes (nested) ───
      if (section === 'sales' && key === 'prefixes' && value && typeof value === 'object') {
        for (const [pKey, pVal] of Object.entries(value)) {
          if (pVal === undefined) continue;
          if (!isSafeKey(pKey)) {
            rejectedKeys.push(`${section}.prefixes.${pKey}`);
            continue;
          }
          const path = `sales.prefixes.${pKey}`;
          if (!isKnownPath(path)) continue;
          setObj[path] = pVal;
        }
        continue;
      }

      // ─── الحقول العادية ───
      const path = `${section}.${key}`;
      if (!isKnownPath(path)) continue;
      setObj[path] = value;
    }
  }

  if (Object.keys(setObj).length === 0) {
    throw new AppError(
      rejectedKeys.length > 0
        ? `لا توجد حقول صالحة للتحديث. (${rejectedKeys.length} مفتاح مرفوض)`
        : 'لا توجد حقول للتحديث.',
      400,
      'NO_FIELDS_TO_UPDATE'
    );
  }

  setObj.updatedBy = req.user._id;

  await Settings.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: setObj },
    { new: true, runValidators: true }
  );

  // ✅ v10.15b: نعيد القراءة بـ defaults مطبقة
  const doc = await Settings.getSettings();
  const settings = doc.toObject();

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Settings',
    resourceId: settings._id,
    description: `تحديث إعدادات النظام (${Object.keys(setObj).length} حقل)`,
    success: true,
    meta: {
      before,
      after: settings,
      rejected: rejectedKeys.length > 0 ? rejectedKeys : undefined,
    },
  });

  return res.status(200).json({
    success: true,
    data: settings,
    ...(rejectedKeys.length > 0 ? { rejected: rejectedKeys } : {}),
  });
});

export default { getSettings, updateSettings };