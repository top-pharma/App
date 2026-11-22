/**
 * @file seed-admin-only.js
 * @description
 * ⚠️  يحذف كل الـ collections ثم ينشئ الحد الأدنى للتشغيل:
 *   - 6 Roles (DEFAULT_ROLES — مع كل الصلاحيات)
 *   - admin user واحد
 *   - Settings
 *   - Warehouse رئيسي
 *   - CashFund + BankAccount افتراضيان
 *   - Categories النظامية
 *
 * لا ينشئ: test users, suppliers, items, customers, stock, invoices.
 *
 * Usage:
 *   npm run seed:admin
 *
 * ✅ v11.0 (2026-11-21) — نظيف + مع مخرجات أوضح.
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://0.0.0.0:27017/Top-Pharma';
const ADMIN_EMAIL = 'admin@pharma-system.local';
const ADMIN_PASSWORD = 'Admin@123456';
const ADMIN_NAME = 'مدير النظام';

async function seedAdminOnly() {
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║  ⚠️  WARNING: يحذف كل البيانات                     ║');
  console.log('╚══════════════════════════════════════════════════╝');
  console.log(`📡 ${MONGODB_URI.replace(/:[^@]+@/, ':****@')}\n`);

  await mongoose.connect(MONGODB_URI);
  console.log('✅ متصل بقاعدة البيانات\n');

  const db = mongoose.connection.db;

  // 1) حذف كل الـ collections
  const collections = await db.listCollections().toArray();
  console.log(`🗑️  حذف ${collections.length} collection...`);
  for (const c of collections) {
    await db.collection(c.name).drop();
  }
  console.log('   ✅ تم.\n');

  // 2) Roles
  const { default: Role, ALL_PERMISSIONS, DEFAULT_ROLES } = await import('../models/Role.js');
  if (!ALL_PERMISSIONS || !DEFAULT_ROLES) throw new Error('Role.js ناقص');
  console.log(`🎭 إنشاء ${DEFAULT_ROLES.length} Roles...`);
  for (const roleData of DEFAULT_ROLES) {
    await Role.create({
      code: roleData.code, name: roleData.name,
      description: roleData.description,
      permissions: roleData.permissions, isSystem: true,
    });
    console.log(`   ✅ ${roleData.code} (${roleData.permissions.length} صلاحية)`);
  }

  // 3) Admin
  console.log('\n👤 إنشاء admin...');
  const { default: User } = await import('../models/User.js');
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const user = await User.create({
    name: ADMIN_NAME, email: ADMIN_EMAIL, password: passwordHash,
    role: 'admin', isActive: true, mustChangePassword: false,
    linkedEntity: { type: null, id: null },
  });
  console.log(`   ✅ ${user.email} / ${ADMIN_PASSWORD}`);

  // 4) Settings
  console.log('\n⚙️  إنشاء Settings...');
  const { default: Settings } = await import('../models/Settings.js');
  await Settings.create({
    key: 'system',
    company: { name: 'TOP PHARMA MEDICAL COMPANY', nameEn: 'TOP PHARMA MEDICAL COMPANY', phone: '+249 123 456 789', email: 'info@toppharma.sd', address: 'الخرطوم - السودان', taxNumber: '', registrationNumber: '' },
    currency: { code: 'SDG', symbol: 'ج.س', decimals: 2 },
    locale: { language: 'ar', direction: 'rtl', calendar: 'gregorian', numerals: 'latin', timezone: 'Africa/Khartoum' },
    sales: {
      prefixes: { invoice: 'INV', deliveryNote: 'DN', customerReturn: 'RET', purchaseReceipt: 'PR', supplierReturn: 'SRET', cashTransaction: 'CT', salesRepTransaction: 'SRT' },
      defaultTaxRate: 0, returnGracePeriodDays: 7, defaultPaymentTerms: 30,
      allowNegativeStock: false, minMarginPercent: 10, maxDiscountPercent: 15,
      allowPriceOverrides: true, nearExpiryThresholdDays: 30, nearExpiryMaxDiscountPercent: 30,
    },
    inventory: { issuePolicy: 'FEFO', expiryWarningDays: 90, reorderWarningEnabled: true },
    finance: { invoiceReminderDays: 3, remindersEnabled: true },
    security: { sessionHours: 8, idleTimeoutMinutes: 30, maxFailedLogins: 5, lockDurationMinutes: 15, passwordMinLength: 8 },
    audit: { retentionDays: 365 },
    print: { showLogoWatermark: true, watermarkOpacity: 0.08, invoiceHeader: '', invoiceFooter: 'شكراً لتعاملكم معنا' },
  });
  console.log('   ✅ Settings');

  // 5) Warehouse
  console.log('\n🏪 إنشاء Warehouse...');
  const { default: Warehouse, WAREHOUSE_TYPES } = await import('../models/Warehouse.js');
  await Warehouse.create({
    name: 'المخزن الرئيسي', code: 'WH-MAIN', type: WAREHOUSE_TYPES.MAIN,
    isActive: true, isDefault: true, city: 'الخرطوم',
    address: 'الخرطوم - السودان', notes: 'المخزن الرئيسي للشركة',
    createdBy: user._id,
  });
  console.log('   ✅ WH-MAIN');

  // 6) CashFund
  console.log('\n💰 إنشاء CashFund...');
  const { default: CashFund } = await import('../models/CashFund.js');
  await CashFund.create({
    name: 'الصندوق الرئيسي', code: 'CF-MAIN', notes: 'الصندوق الافتراضي',
    openingBalance: 0, currentBalance: 0, isDefault: true, isActive: true,
    createdBy: user._id,
  });
  console.log('   ✅ CF-MAIN');

  // 7) BankAccount
  console.log('\n🏦 إنشاء BankAccount...');
  const { default: BankAccount } = await import('../models/BankAccount.js');
  await BankAccount.create({
    name: 'الحساب البنكي الرئيسي', bankName: 'بنك الخرطوم', accountNumber: '1234567890',
    branchName: 'الفرع الرئيسي', currency: 'SDG', openingBalance: 0, currentBalance: 0,
    createdBy: user._id,
  });
  console.log('   ✅ 1234567890');

  // 8) Categories
  console.log('\n📁 إنشاء Categories...');
  const { default: Category, SYSTEM_CATEGORIES } = await import('../models/Category.js');
  for (const cat of SYSTEM_CATEGORIES) {
    await Category.updateOne(
      { name: cat.name },
      {
        $setOnInsert: { name: cat.name, isSystem: true, isActive: true },
        $set: { label: cat.label, description: cat.description },
      },
      { upsert: true }
    );
  }
  console.log(`   ✅ ${SYSTEM_CATEGORIES.length} تصنيف.`);

  // 9) التحقق
  console.log('\n🔍 التحقق:');
  console.log(`   Users: ${await User.countDocuments()}`);
  console.log(`   Roles: ${await Role.countDocuments()}`);
  console.log(`   Settings: ${await Settings.countDocuments()}`);
  console.log(`   Warehouses: ${await Warehouse.countDocuments()}`);
  console.log(`   CashFunds: ${await CashFund.countDocuments()}`);
  console.log(`   BankAccounts: ${await BankAccount.countDocuments()}`);
  console.log(`   Categories: ${await Category.countDocuments()}`);

  const testUser = await User.findOne({ email: ADMIN_EMAIL }).select('+password');
  const isMatch = testUser && (await bcrypt.compare(ADMIN_PASSWORD, testUser.password));

  console.log('\n═══════════════════════════════════════════════');
  console.log('✅ قاعدة البيانات جاهزة — admin فقط');
  console.log('═══════════════════════════════════════════════');
  console.log(`📧 ${ADMIN_EMAIL}`);
  console.log(`🔑 ${ADMIN_PASSWORD}`);
  console.log(`🧪 Password match: ${isMatch ? '✅' : '❌'}`);
  console.log('\n📌 الخطوة التالية:');
  console.log('   1. سجّل دخول');
  console.log('   2. اذهب إلى /users وأضف بقية المستخدمين يدوياً');
  console.log('   3. أو شغّل: npm run seed (لإنشاء بيانات كاملة)');
  console.log('');

  await mongoose.disconnect();
}

seedAdminOnly().catch((err) => {
  console.error('\n❌ فشل:', err.message);
  console.error(err.stack);
  process.exit(1);
});