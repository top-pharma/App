/**
 * fix-bad-batches.js
 * سكربت إصلاح للبيانات: يحذف الدفعات التي ليس لها item صحيح،
 * أو التي لها item غير موجود في قاعدة الأصناف.
 * 
 * الاستخدام:
 *   $env:NODE_ENV="production"
 *   node src/scripts/fix-bad-batches.js --dry-run   (للتحقق فقط)
 *   node src/scripts/fix-bad-batches.js             (للتنفيذ)
 */
import mongoose from 'mongoose';
import env from '../config/env.js';
import { Stock } from '../models/Stock.js';
import { Item } from '../models/Item.js';

const DRY_RUN = process.argv.includes('--dry-run');

const run = async () => {
  await mongoose.connect(env.MONGODB_URI);
  console.log(`🔗 متصل بـ: ${env.MONGODB_URI}`);
  console.log(`📊 الوضع: ${DRY_RUN ? 'فحص فقط (Dry Run)' : 'تنفيذ فعلي'}\n`);

  // 1. جلب كل الدفعات
  const allBatches = await Stock.find({}).lean();
  console.log(`📋 إجمالي الدفعات: ${allBatches.length}`);

  // 2. جلب كل الأصناف
  const allItems = await Item.find({}).select('_id').lean();
  const itemIds = new Set(allItems.map((i) => String(i._id)));

  // 3. فلترة الدفعات التي لها item غير صحيح
  const badBatches = allBatches.filter((b) => {
    const itemIdStr = b.item ? String(b.item) : null;
    return !itemIdStr || !itemIds.has(itemIdStr);
  });

  console.log(`⚠️ الدفعات التي لها item غير صحيح: ${badBatches.length}`);
  if (badBatches.length > 0) {
    badBatches.forEach((b) => {
      console.log(`   - ${b.batch} | item: ${b.item || 'null'} | qty: ${b.quantity}`);
    });
  }

  // 4. فلترة الدفعات المشبوهة (التي تظهر في كل الأصناف)
  // إذا كانت الدفعة لها item صحيح، ولكنها تظهر في كل صفحة،
  // فهذا يعني أنها مرتبطة بـ item: null، أو أن الـ populate فاشل.
  // للتحقق: نبحث عن الدفعات التي item: null
  const nullItemBatches = allBatches.filter((b) => !b.item);
  console.log(`\n⚠️ الدفعات التي ليس لها item (null): ${nullItemBatches.length}`);
  if (nullItemBatches.length > 0) {
    nullItemBatches.forEach((b) => {
      console.log(`   - ${b.batch} | qty: ${b.quantity}`);
    });
  }

  // 5. تنفيذ الحذف
  const toDeleteIds = [
    ...badBatches.map((b) => b._id),
    ...nullItemBatches.map((b) => b._id),
  ];

  if (toDeleteIds.length === 0) {
    console.log('\n✅ لا توجد دفعات خاطئة للحذف. البيانات نظيفة.');
  } else if (DRY_RUN) {
    console.log(`\n🔍 سيتم حذف ${toDeleteIds.length} دفعة عند التنفيذ الفعلي.`);
    console.log('   (أعد تشغيل السكربت بدون --dry-run للحذف الفعلي).');
  } else {
    const result = await Stock.deleteMany({ _id: { $in: toDeleteIds } });
    console.log(`\n✅ تم حذف ${result.deletedCount} دفعة خاطئة.`);
  }

  // 6. (اختياري) التحقق من الدفعات المتبقية
  const remaining = await Stock.countDocuments();
  console.log(`\n📊 إجمالي الدفعات المتبقية: ${remaining}`);

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('❌ فشل:', err);
  process.exit(1);
});