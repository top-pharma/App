/**
 * fix-manufacturers.js
 * يقوم بتصحيح أسماء الشركات: إزالة المسافات الزائدة، وتوحيد حالة الأحرف.
 */
import mongoose from 'mongoose';
import env from '../config/env.js';
import Item from '../models/Item.js';

const run = async () => {
  try {
    await mongoose.connect(env.MONGODB_URI);
    console.log(`🔗 متصل بـ: ${env.MONGODB_URI}`);

    const items = await Item.find({}).select('_id manufacturer').lean();
    const unique = [...new Set(items.map(i => i.manufacturer).filter(Boolean))];
    
    console.log(`📋 عدد الشركات الفريدة قبل التنظيف: ${unique.length}`);

    const normalize = (name) => {
      if (!name) return '';
      let cleaned = name.trim().replace(/\s+/g, ' ');
      // إذا كان الاسم قصيراً (مثل GSK, MSD) نتركه كبيراً
      if (cleaned.length <= 5 && cleaned === cleaned.toUpperCase()) return cleaned;
      // غير ذلك، نكتب أول حرف كبير والباقي صغير
      return cleaned.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    };

    const mapping = {};
    unique.forEach(m => { mapping[m] = normalize(m); });

    let updatedCount = 0;
    for (const item of items) {
      if (item.manufacturer && mapping[item.manufacturer] !== item.manufacturer) {
        await Item.updateOne({ _id: item._id }, { $set: { manufacturer: mapping[item.manufacturer] } });
        updatedCount++;
      }
    }

    console.log(`✅ تم تحديث ${updatedCount} صنف.`);
    
    // طباعة الفروقات للمراجعة
    console.log('\n📝 التغييرات:');
    Object.entries(mapping).forEach(([oldName, newName]) => {
      if (oldName !== newName) console.log(`   "${oldName}" → "${newName}"`);
    });

  } catch (error) {
    console.error('❌ خطأ:', error);
  } finally {
    await mongoose.disconnect();
  }
};

run();