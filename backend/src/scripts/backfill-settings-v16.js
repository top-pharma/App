/**
 * @file backfill-settings-v16.js
 * @description يطبّق defaults على الحقول الجديدة في Settings.company
 *              (qrCodeUrl, bankName, bankAccountNumber, bankAccountName, terms)
 *              ويحفظها فعلياً في MongoDB.
 *
 * الاستخدام: node src/scripts/backfill-settings-v16.js
 */

import mongoose from 'mongoose';
import env from '../config/env.js';
import { Settings, SETTINGS_KEY } from '../models/Settings.js';

const FIELDS = ['qrCodeUrl', 'bankName', 'bankAccountNumber', 'bankAccountName', 'terms'];

async function run() {
  await mongoose.connect(env.MONGODB_URI);
  console.log('✅ متصل بـ MongoDB');

  const doc = await Settings.getSettings();  // defaults مطبقة
  const raw = doc.toObject();

  const updates = {};
  for (const f of FIELDS) {
    if (raw.company?.[f] !== undefined) {
      updates[`company.${f}`] = raw.company[f];
    }
  }

  if (Object.keys(updates).length === 0) {
    console.log('ℹ️ لا حقول لتعبئتها.');
  } else {
    await Settings.updateOne({ key: SETTINGS_KEY }, { $set: updates });
    console.log('✅ تم حفظ الافتراضيات:', Object.keys(updates).join(', '));
  }

  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => {
  console.error('❌ فشل:', err);
  process.exit(1);
});