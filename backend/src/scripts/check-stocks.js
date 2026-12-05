import mongoose from 'mongoose';
import env from '../config/env.js';
import { Stock } from '../models/Stock.js';
import { Item } from '../models/Item.js';

const run = async () => {
  await mongoose.connect(env.MONGODB_URI);
  console.log(`🔗 DB: ${env.MONGODB_URI}\n`);

  // 1. ابحث عن صنف "Singulair 10"
  const item = await Item.findOne({ tradeName: 'Singulair 10' });
  if (!item) {
    console.log('❌ الصنف غير موجود');
    return;
  }
  console.log(`📦 الصنف: ${item.tradeName} | _id: ${item._id}\n`);

  // 2. ابحث عن الدفعات المرتبطة بهذا الصنف
  const stocks = await Stock.find({ item: item._id }).lean();
  console.log(`📋 الدفعات المرتبطة بهذا الصنف: ${stocks.length}`);
  stocks.forEach((s) => {
    console.log(`   - ${s.batch} | qty: ${s.quantity} | expiry: ${s.expiry}`);
  });

  // 3. ابحث عن أي دفعة لها batch = 'B0011' أو 'B001140'
  const legacy = await Stock.find({ batch: { $in: ['B0011', 'B001140'] } }).lean();
  console.log(`\n⚠️ الدفعات القديمة (B0011/B001140): ${legacy.length}`);
  legacy.forEach((s) => {
    console.log(`   - ${s.batch} | item: ${s.item} | qty: ${s.quantity}`);
  });

  await mongoose.disconnect();
};
run().catch(console.error);