/**
 * seed-clean-start.js
 * يبدأ التطبيق من صفر بيانات: فقط الأدمن، التصنيفات، المخزن، الصندوق، البنك.
 * لا ينشئ موردين، عملاء، أصناف، أو دفعات.
 * 
 * الاستخدام:
 *   $env:NODE_ENV="development"
 *   node src/scripts/seed-clean-start.js
 */
import mongoose from 'mongoose';
import env from '../config/env.js';
import { hashPassword } from '../utils/password.js';

// استيراد الموديلات
import { User, USER_ROLES } from '../models/User.js';
import { Role, DEFAULT_ROLES } from '../models/Role.js';
import { Category, SYSTEM_CATEGORIES } from '../models/Category.js';
import { Warehouse, WAREHOUSE_TYPES } from '../models/Warehouse.js';
import { Settings } from '../models/Settings.js';
import { CashFund } from '../models/CashFund.js';
import { BankAccount } from '../models/BankAccount.js';

const ADMIN_EMAIL = 'admin@pharma-system.local';
const ADMIN_PASSWORD = 'Admin@123456';

const run = async () => {
  try {
    await mongoose.connect(env.MONGODB_URI);
    console.log(`🔗 متصل بـ: ${env.MONGODB_URI}\n`);
    const db = mongoose.connection.db;

    // 1. حذف كل الـ collections
    console.log('🗑️  جاري حذف كل البيانات...');
    const collections = await db.listCollections().toArray();
    for (const coll of collections) {
      await db.collection(coll.name).drop();
    }
    console.log(`   ✅ تم حذف ${collections.length} collection.\n`);

    // 2. إنشاء الأدوار
    console.log('🎭 إنشاء الأدوار...');
    for (const roleData of DEFAULT_ROLES) {
      await Role.create({
        code: roleData.code,
        name: roleData.name,
        description: roleData.description,
        permissions: roleData.permissions,
        isSystem: true,
      });
    }
    console.log(`   ✅ ${DEFAULT_ROLES.length} دور.\n`);

    // 3. إنشاء الأدمن
    console.log('👤 إنشاء الأدمن...');
    const passwordHash = await hashPassword(ADMIN_PASSWORD);
    const admin = await User.create({
      name: 'مدير النظام',
      email: ADMIN_EMAIL,
      password: passwordHash,
      role: USER_ROLES.ADMIN,
      isActive: true,
      mustChangePassword: false,
    });
    console.log(`   ✅ ${admin.email} / ${ADMIN_PASSWORD}\n`);

    // 4. إنشاء التصنيفات النظامية
    console.log('📁 إنشاء التصنيفات...');
    for (const cat of SYSTEM_CATEGORIES) {
      await Category.create({
        name: cat.name,
        label: cat.label,
        description: cat.description,
        isSystem: true,
        isActive: true,
      });
    }
    console.log(`   ✅ ${SYSTEM_CATEGORIES.length} تصنيف.\n`);

    // 5. إنشاء المخزن الافتراضي
    console.log('🏪 إنشاء المخزن...');
    await Warehouse.create({
      name: 'المخزن الرئيسي',
      code: 'WH-MAIN',
      type: WAREHOUSE_TYPES.MAIN,
      isActive: true,
      isDefault: true,
      city: 'الخرطوم',
      address: 'الخرطوم - السودان',
      createdBy: admin._id,
    });
    console.log('   ✅ WH-MAIN\n');

    // 6. إنشاء الإعدادات
    console.log('⚙️  إنشاء الإعدادات...');
    await Settings.create({
      key: 'system',
      company: {
        name: 'شركة توب فارما التجارية لتوزيع الأدوية',
        nameEn: 'TOP PHARMA MEDICAL COMPANY',
        subtitle: 'أدوية - مستلزمات طبية - كوزمتك',
      },
      currency: { code: 'SDG', symbol: 'ج.س', decimals: 2 },
      locale: { language: 'ar', direction: 'rtl', calendar: 'gregorian', numerals: 'latin', timezone: 'Africa/Khartoum' },
      sales: {
        prefixes: { invoice: 'INV', customerReturn: 'RET', purchaseReceipt: 'PR', supplierReturn: 'SRET', cashTransaction: 'CT', salesRepTransaction: 'SRT' },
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
    console.log('   ✅ Settings\n');

    // 7. إنشاء الصندوق والبنك
    console.log('💰 إنشاء الصندوق والبنك...');
    await CashFund.create({
      name: 'الصندوق الرئيسي', code: 'CF-MAIN',
      openingBalance: 0, currentBalance: 0, isDefault: true, isActive: true,
      createdBy: admin._id,
    });
    await BankAccount.create({
      name: 'الحساب البنكي الرئيسي', bankName: 'بنك الخرطوم', accountNumber: '1234567890',
      branchName: 'الفرع الرئيسي', currency: 'SDG', openingBalance: 0, currentBalance: 0,
      createdBy: admin._id,
    });
    console.log('   ✅ CF-MAIN + Bank\n');

    console.log('═══════════════════════════════════════════════');
    console.log('🎉 قاعدة البيانات جاهزة للبداية النظيفة!');
    console.log('═══════════════════════════════════════════════');
    console.log(`📧 ${ADMIN_EMAIL}`);
    console.log(`🔑 ${ADMIN_PASSWORD}`);
    console.log('\n📌 الخطوات التالية:');
    console.log('   1. سجّل دخول');
    console.log('   2. اذهب إلى /inventory/items وأنشئ صنفاً جديداً');
    console.log('   3. افتح الصنف وأضف كمية (دفعة جديدة)');
    console.log('   4. اختبر الحذف (دفعة / صنف)');
    
  } catch (error) {
    console.error('❌ خطأ:', error.message);
    console.error(error.stack);
  } finally {
    await mongoose.disconnect();
    console.log('\n🔌 تم قطع الاتصال.');
  }
};

run();