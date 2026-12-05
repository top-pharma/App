import mongoose from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/Top-Pharma-dev');
const db = mongoose.connection.db;

// ابحث عن الصنف
const item = await db.collection('items').findOne({
  tradeName: { $regex: 'gghhhhh', $options: 'i' }
});

if (!item) {
  console.log('❌ الصنف غير موجود');
  await mongoose.disconnect();
  process.exit(0);
}

console.log('📋 الصنف:', item.tradeName, '| _id:', item._id);

// اعرض الدفعات
const stocks = await db.collection('stocks').find({ item: item._id }).toArray();
console.log('📦 الدفعات المرتبطة:', stocks.length);

stocks.forEach((s, i) => {
  console.log(`  [${i + 1}] batch=${s.batch} | qty=${s.quantity} | expiry=${s.expiry || 'null'}`);
});

// احذف الدفعات
const result = await db.collection('stocks').deleteMany({ item: item._id });
console.log(`✅ حُذفت ${result.deletedCount} دفعة`);

await mongoose.disconnect();