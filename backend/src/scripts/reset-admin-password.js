/**
 * reset-admin-password.js
 * يعيد تعيين كلمة مرور الأدمن فقط — بدون لمس أي بيانات أخرى.
 * الاستخدام: node src/scripts/reset-admin-password.js
 */
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';   // ✅ المشروع يستخدم bcrypt
import env from '../config/env.js';
import User from '../models/User.js';

const EMAIL = 'admin@pharma-system.local';
const NEW_PASSWORD = 'Admin@123456';

const run = async () => {
  try {
    await mongoose.connect(env.MONGODB_URI);
    console.log('✅ متصل بقاعدة البيانات');

    const user = await User.findOne({ email: EMAIL });
    if (!user) {
      console.error(`❌ المستخدم غير موجود: ${EMAIL}`);
      process.exit(1);
    }

    console.log('📋 حالة المستخدم الحالية:');
    console.log(`   - email: ${user.email}`);
    console.log(`   - isActive: ${user.isActive}`);
    console.log(`   - role: ${user.role}`);
    console.log(`   - hash (أول 20): ${String(user.password).slice(0, 20)}...`);
    console.log(`   - failedLoginAttempts: ${user.failedLoginAttempts ?? 0}`);
    console.log(`   - lockUntil: ${user.lockUntil ?? 'null'}`);

    const newHash = await bcrypt.hash(NEW_PASSWORD, 12);
    console.log(`   - hash جديد (أول 20): ${newHash.slice(0, 20)}...`);

    const ok = await bcrypt.compare(NEW_PASSWORD, newHash);
    console.log(`   - تحقّق compare: ${ok ? '✅ ناجح' : '❌ فاشل'}`);

    if (!ok) {
      console.error('❌ خطأ في التوليد — لن نحفظ');
      process.exit(1);
    }

    user.password = newHash;
    user.isActive = true;
    if ('failedLoginAttempts' in user) user.failedLoginAttempts = 0;
    if ('lockUntil' in user) user.lockUntil = null;
    if ('refreshTokens' in user) user.refreshTokens = [];

    await user.save();
    console.log('✅ تم تحديث كلمة المرور بنجاح');
  } catch (err) {
    console.error('❌ خطأ:', err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 تم قطع الاتصال');
  }
};

run();