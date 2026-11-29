/**
 * create-admin-only.js
 * ينشئ admin فقط إذا لم يكن موجوداً — لا يلمس أي شيء آخر.
 */
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import env from '../config/env.js';
import { User, USER_ROLES } from '../models/User.js';

const run = async () => {
  await mongoose.connect(env.MONGODB_URI);
  console.log('✅ متصل');

  // ابحث عن أي admin
  const anyAdmin = await User.findOne({ role: USER_ROLES.ADMIN });
  if (anyAdmin) {
    console.log(`⚠️ يوجد admin بالفعل: ${anyAdmin.email}`);
    console.log('   (لن نُنشئ آخر — استخدم reset-admin-password.js لتغيير كلمة مروره)');
    await mongoose.disconnect();
    return;
  }

  const existing = await User.findOne({ email: 'admin@pharma-system.local' });
  if (existing) {
    console.log(`⚠️ الإيميل موجود لكن role=${existing.role}`);
    console.log('   راجع يدوياً قبل المتابعة');
    await mongoose.disconnect();
    return;
  }

  const hash = await bcrypt.hash('Admin@123456', 12);
  const admin = await User.create({
    name: 'مدير النظام',
    email: 'admin@pharma-system.local',
    password: hash,
    role: USER_ROLES.ADMIN,
    isActive: true,
    mustChangePassword: false,
    notes: 'حساب admin — أُنشئ يدوياً بعد migration',
  });
  console.log(`✅ تم إنشاء admin: ${admin.email}`);
  await mongoose.disconnect();
};

run().catch(err => { console.error(err); process.exit(1); });