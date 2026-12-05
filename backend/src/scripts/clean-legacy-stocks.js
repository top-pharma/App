/**
 * clean-legacy-stocks.js
 * يحذف الدفعات القديمة (B0011, B001140, ...) التي تسبب مشاكل.
 * 
 * الاستخدام:
 *   $env:NODE_ENV="production"
 *   node src/scripts/clean-legacy-stocks.js --dry-run   (فحص فقط)
 *   node src/scripts/clean-legacy-stocks.js             (تنفيذ)
 */
import mongoose from 'mongoose';
import env from '../config/env.js';
import { Stock } from '../models/Stock.js';

const DRY_RUN = process.argv.includes('--dry-run');

const run = async () => {
  await mongoose.connect(env.MONGODB_URI);
  console.log(`🔗 متصل بـ: ${env.MONGODB_URI}`);
  console.log(`📊 الوضع: ${DRY_RUN ? 'فحص فقط (Dry Run)' : 'تنفيذ فعلي'}\n`);

  // 1. البحث عن الدفعات القديمة
  const legacyBatches = ['B0011', 'B001140', 'B001141', 'B001142']; // أضف أي أرقام دفعات خاطئة أخرى
  const query = { batch: { $in: legacyBatches } };

  const badStocks = await Stock.find(query).lean();
  console.log(`📋 عدد الدفعات القديمة المكتشفة: ${badStocks.length}`);

  if (badStocks.length > 0) {
    console.log('\n⚠️ الدفعات التي سيتم حذفها:');
    badStocks.forEach((s) => {
      console.log(`   - ${s.batch} | item: ${s.item} | qty: ${s.quantity} | expiry: ${s.expiry}`);
    });
  }

  // 2. البحث عن أي دفعة لها item: null
  const nullItemStocks = await Stock.find({ item: null }).lean();
  console.log(`\n📋 عدد الدفعات التي ليس لها item: ${nullItemStocks.length}`);

  if (nullItemStocks.length > 0) {
    console.log('\n⚠️ الدفعات التي ليس لها item:');
    nullItemStocks.forEach((s) => {
      console.log(`   - ${s.batch} | qty: ${s.quantity}`);
    });
  }

  const toDeleteIds = [
    ...badStocks.map((s) => s._id),
    ...nullItemStocks.map((s) => s._id),
  ];

  if (toDeleteIds.length === 0) {
    console.log('\n✅ لا توجد دفعات خاطئة. قاعدة البيانات نظيفة.');
  } else if (DRY_RUN) {
    console.log(`\n🔍 سيتم حذف ${toDeleteIds.length} دفعة عند التنفيذ الفعلي.`);
    console.log('   (أعد التشغيل بدون --dry-run للحذف الفعلي).');
  } else {
    const result = await Stock.deleteMany({ _id: { $in: toDeleteIds } });
    console.log(`\n✅ تم حذف ${result.deletedCount} دفعة خاطئة.`);
  }

  // 3. التحقق من الدفعات المتبقية
  const remaining = await Stock.countDocuments();
  console.log(`\n📊 إجمالي الدفعات المتبقية: ${remaining}`);

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('❌ فشل:', err);
  process.exit(1);
});