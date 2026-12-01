/**
 * @file fix-scientific-names.js
 * إصلاح الأصناف التي tradeName === scientificName
 * (بسبب خطأ في seed-bootstrap: كان يستبدل '-' بـ tradeName)
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env.production') });

const { Item } = await import('../models/Item.js');

await mongoose.connect(process.env.MONGODB_URI);
console.log('✅ Connected to MongoDB');

const items = await Item.find({
  $expr: { $eq: ['$tradeName', '$scientificName'] }
});

console.log(`📊 Found ${items.length} items with duplicate names`);

let fixed = 0;
for (const item of items) {
  item.scientificName = '-';
  await item.save();
  fixed++;
}

console.log(`✅ Fixed ${fixed} items (scientificName → "-")`);

const remaining = await Item.countDocuments({
  $expr: { $eq: ['$tradeName', '$scientificName'] }
});
console.log(`🔍 Remaining duplicates: ${remaining}`);

await mongoose.disconnect();
console.log('✅ Done');