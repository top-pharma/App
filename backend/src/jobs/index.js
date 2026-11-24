/**
 * @file jobs/index.js
 * @description
 * مجدول المهام الخلفية (Cron Jobs).
 *
 * ✅ v10.22 (2026-11-24) — إصلاح `fn is not a function`:
 * - `expiryAlert.js`, `reorderAlert.js`, `invoiceDueAlert.js` تُصدّر
 *   `{ runX, startXJob }` (default object) — وليس `runX` مباشرة.
 * - لذلك نستخدم `import { runExpiryAlert }` (named) بدل `import runExpiryAlert` (default).
 *
 * ✅ v10.21 (2026-11-21):
 * - إضافة installmentDueAlert (09:00) — #3.
 * - توحيد نمط التسجيل (safeJob).
 * - إصلاح: startInstallmentDueAlertJob كان مُستورداً لكن غير مُستدعى.
 */

import cron from 'node-cron';

// ✅ v10.22: named imports (بدل default — لأن expiryAlert.js يُصدّر { runX, startXJob })
import { runExpiryAlert } from './expiryAlert.js';
import { runReorderAlert } from './reorderAlert.js';
import { runInvoiceDueAlert } from './invoiceDueAlert.js';
import { startInstallmentDueAlertJob, runInstallmentDueAlert } from './installmentDueAlert.js';
import { startAutoBackupJob, runAutoBackup } from './autoBackup.js';
import logger from '../utils/logger.js';

const safeJob = (jobFn, jobName) => async () => {
  const startedAt = Date.now();
  try {
    await jobFn();
    logger.info(`[jobs] ✅ ${jobName} اكتمل في ${Date.now() - startedAt}ms`);
  } catch (err) {
    logger.error(`[jobs] ❌ ${jobName} فشل: ${err.message}`);
    logger.error(err.stack);
  }
};

export const startJobs = () => {
  // ─── Phase 1: expiryAlert (08:00) ───
  cron.schedule(
    '0 8 * * *',
    safeJob(runExpiryAlert, 'expiryAlert'),
    { timezone: 'Africa/Khartoum' }
  );

  // ─── Phase 1: reorderAlert (08:00) ───
  cron.schedule(
    '0 8 * * *',
    safeJob(runReorderAlert, 'reorderAlert'),
    { timezone: 'Africa/Khartoum' }
  );

  // ─── Phase 2: invoiceDueAlert (08:00) ───
  cron.schedule(
    '0 8 * * *',
    safeJob(runInvoiceDueAlert, 'invoiceDueAlert'),
    { timezone: 'Africa/Khartoum' }
  );

  // ─── Phase 5.5: autoBackup (02:00) ───
  startAutoBackupJob();

  // ─── ✅ #3: installmentDueAlert (09:00) ───
  startInstallmentDueAlertJob();

  logger.info(
    '[jobs] ⏰ 5 مهام مجدولة: ' +
    'expiryAlert + reorderAlert + invoiceDueAlert (08:00) + ' +
    'installmentDueAlert (09:00) + autoBackup (02:00) — Africa/Khartoum'
  );
};

export const runAllJobsManually = async () => {
  const results = {
    expiryAlert: null,
    reorderAlert: null,
    invoiceDueAlert: null,
    installmentDueAlert: null,
    autoBackup: null,
    errors: [],
  };

  const jobs = [
    { name: 'expiryAlert', fn: runExpiryAlert },
    { name: 'reorderAlert', fn: runReorderAlert },
    { name: 'invoiceDueAlert', fn: runInvoiceDueAlert },
    { name: 'installmentDueAlert', fn: runInstallmentDueAlert },
    { name: 'autoBackup', fn: runAutoBackup },
  ];

  for (const { name, fn } of jobs) {
    try {
      results[name] = await fn();
      logger.info(`[jobs-manual] ✅ ${name}`);
    } catch (err) {
      results.errors.push({ job: name, error: err.message });
      logger.error(`[jobs-manual] ❌ ${name}: ${err.message}`);
    }
  }

  return results;
};

export default { startJobs, runAllJobsManually };