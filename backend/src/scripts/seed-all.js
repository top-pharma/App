/**
 * @file seed-all.js
 * @description Seed شامل — ملف واحد يفعل كل شيء بالترتيب الصحيح.
 *
 * Replaces (5 ملفات سابقة):
 * - seed.js
 * - seed-test-users.js
 * - seed-master-data.js
 * - seed-phase3-finance.js
 * - seed-test-invoices.js
 *
 * Usage:
 *   npm run seed              → idempotent (آمن للتشغيل المتكرر)
 *   npm run seed -- --reset   → يحذف كل الـ collections ثم يزرع
 *
 * ✅ v11.0 (2026-11-21) — مدمج في ملف واحد.
 */

import mongoose from 'mongoose';

import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { logger } from '../utils/logger.js';
import { User, USER_ROLES } from '../models/User.js';
import { Role, DEFAULT_ROLES } from '../models/Role.js';
import { Category, SYSTEM_CATEGORIES } from '../models/Category.js';
import { Warehouse, WAREHOUSE_TYPES } from '../models/Warehouse.js';
import { Settings } from '../models/Settings.js';
import { Item, ITEM_CATEGORIES } from '../models/Item.js';
import { Customer } from '../models/Customer.js';
import { Stock } from '../models/Stock.js';
import { Commission } from '../models/Commission.js';
import { Supplier } from '../models/Supplier.js';
import { CashFund } from '../models/CashFund.js';
import { BankAccount } from '../models/BankAccount.js';
import { Invoice, INVOICE_STATUSES } from '../models/Invoice.js';
import {
  CustomerReturn,
  RETURN_STATUSES,
  SETTLEMENT_TYPES,
  RETURN_REASONS,
} from '../models/CustomerReturn.js';
import { AuditLog } from '../models/AuditLog.js';
import CashTransaction from '../models/CashTransaction.js';
import cashService from '../services/cashService.js';
import { hashPassword } from '../utils/password.js';

const RESET = process.argv.includes('--reset');

// ═══════════════════════════════════════════════
// البيانات الثابتة
// ═══════════════════════════════════════════════

const TEST_USERS = [
  { name: 'أمين المخزن', email: 'store@pharma.local', phone: '+249900000001', password: 'Store@123', role: USER_ROLES.STOREKEEPER, notes: 'حساب اختبار — دور أمين مخزن' },
  { name: 'المحاسب', email: 'account@pharma.local', phone: '+249900000002', password: 'Account@123', role: USER_ROLES.ACCOUNTANT, notes: 'حساب اختبار — دور محاسب' },
  { name: 'صيدلية النور (حساب)', email: 'pharmacy@pharma.local', phone: '+249900000004', password: 'Pharma@123', role: USER_ROLES.PHARMACY, linkedEntity: { type: null, id: null }, notes: 'حساب اختبار — دور صيدلية' },
  { name: 'محمد أحمد عثمان', email: 'rep@pharma.local', phone: '+249900000003', password: 'Rep@123456', role: USER_ROLES.SALES_REP, notes: 'مندوب المبيعات الرئيسي — الخرطوم' },
  { name: 'عثمان إبراهيم علي', email: 'rep2@pharma.local', phone: '+249900000005', password: 'Rep@123456', role: USER_ROLES.SALES_REP, notes: 'مندوب — أم درمان' },
  { name: 'خالد عبدالله محمود', email: 'rep3@pharma.local', phone: '+249900000006', password: 'Rep@123456', role: USER_ROLES.SALES_REP, notes: 'مندوب — بورتسودان' },
  { name: 'يوسف عمر الطيب', email: 'rep4@pharma.local', phone: '+249900000007', password: 'Rep@123456', role: USER_ROLES.SALES_REP, notes: 'مندوب — ود مدني' },
];

const SUPPLIERS = [
  { name: 'شركة الجزيرة للأدوية', code: 'SUP-GAZIRA', contactPerson: 'أحمد محمد', phone: '+249123000001', email: 'gazira@supplier.sd', address: 'الخرطوم - السوق العربي', city: 'الخرطوم', paymentTerms: 30, isActive: true },
  { name: 'شركة النيل الأزرق للاستيراد', code: 'SUP-NILE', contactPerson: 'سارة عثمان', phone: '+249123000002', email: 'nile@supplier.sd', address: 'الخرطوم - شارع القصر', city: 'الخرطوم', paymentTerms: 45, isActive: true },
  { name: 'دارفور فارما', code: 'SUP-DARFUR', contactPerson: 'خالد إبراهيم', phone: '+249123000003', email: 'darfur@supplier.sd', address: 'الفاشر - السوق الكبير', city: 'الفاشر', paymentTerms: 30, isActive: true },
  { name: 'الخرطوم الطبية للتوريدات', code: 'SUP-KMS', contactPerson: 'منى عبدالله', phone: '+249123000004', email: 'kms@supplier.sd', address: 'الخرطوم - الرياض', city: 'الخرطوم', paymentTerms: 60, isActive: true },
];

const ITEMS = [
  { scientificName: 'Paracetamol 500mg', tradeName: 'Panadol 500', tradeNameEn: 'Panadol', manufacturer: 'GSK', originCountry: 'UK', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '500mg', baseCost: 10, basePrice: 18, reorderLevel: 200 },
  { scientificName: 'Ibuprofen 400mg', tradeName: 'Brufen 400', tradeNameEn: 'Brufen', manufacturer: 'Abbott', originCountry: 'Germany', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '400mg', baseCost: 15, basePrice: 25, reorderLevel: 150 },
  { scientificName: 'Aspirin 100mg', tradeName: 'Aspocid 100', tradeNameEn: 'Aspocid', manufacturer: 'Amipharma', originCountry: 'Sudan', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '100mg', baseCost: 8, basePrice: 15, reorderLevel: 300 },
  { scientificName: 'Amoxicillin 500mg', tradeName: 'Amoxil 500', tradeNameEn: 'Amoxil', manufacturer: 'GSK', originCountry: 'UK', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'كبسولات', strength: '500mg', baseCost: 35, basePrice: 60, reorderLevel: 100 },
  { scientificName: 'Azithromycin 500mg', tradeName: 'Zithromax 500', tradeNameEn: 'Zithromax', manufacturer: 'Pfizer', originCountry: 'USA', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '500mg', baseCost: 80, basePrice: 130, reorderLevel: 50 },
  { scientificName: 'Ceftriaxone 1g', tradeName: 'Rocephin 1g', tradeNameEn: 'Rocephin', manufacturer: 'Roche', originCountry: 'Switzerland', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'فيال', strength: '1g', baseCost: 220, basePrice: 340, reorderLevel: 40 },
  { scientificName: 'Metformin 500mg', tradeName: 'Glucophage 500', tradeNameEn: 'Glucophage', manufacturer: 'Merck', originCountry: 'Germany', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '500mg', baseCost: 12, basePrice: 20, reorderLevel: 250 },
  { scientificName: 'Insulin Aspart 100IU', tradeName: 'NovoRapid', tradeNameEn: 'NovoRapid', manufacturer: 'Novo Nordisk', originCountry: 'Denmark', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'قلم', strength: '100IU/ml', baseCost: 1800, basePrice: 2400, reorderLevel: 20 },
  { scientificName: 'Atorvastatin 20mg', tradeName: 'Lipitor 20', tradeNameEn: 'Lipitor', manufacturer: 'Pfizer', originCountry: 'USA', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '20mg', baseCost: 45, basePrice: 75, reorderLevel: 80 },
  { scientificName: 'Losartan 50mg', tradeName: 'Cozaar 50', tradeNameEn: 'Cozaar', manufacturer: 'MSD', originCountry: 'USA', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '50mg', baseCost: 25, basePrice: 45, reorderLevel: 120 },
  { scientificName: 'Amlodipine 5mg', tradeName: 'Norvasc 5', tradeNameEn: 'Norvasc', manufacturer: 'Pfizer', originCountry: 'USA', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '5mg', baseCost: 20, basePrice: 35, reorderLevel: 150 },
  { scientificName: 'Warfarin 5mg', tradeName: 'Coumadin 5', tradeNameEn: 'Coumadin', manufacturer: 'BMS', originCountry: 'USA', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '5mg', baseCost: 30, basePrice: 50, reorderLevel: 60 },
  { scientificName: 'Omeprazole 20mg', tradeName: 'Losec 20', tradeNameEn: 'Losec', manufacturer: 'AstraZeneca', originCountry: 'Sweden', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'كبسولات', strength: '20mg', baseCost: 28, basePrice: 48, reorderLevel: 100 },
  { scientificName: 'Salbutamol 100mcg', tradeName: 'Ventolin Inhaler', tradeNameEn: 'Ventolin', manufacturer: 'GSK', originCountry: 'UK', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'بخاخ', strength: '100mcg', baseCost: 350, basePrice: 550, reorderLevel: 30 },
  { scientificName: 'Montelukast 10mg', tradeName: 'Singulair 10', tradeNameEn: 'Singulair', manufacturer: 'MSD', originCountry: 'USA', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '10mg', baseCost: 90, basePrice: 145, reorderLevel: 40 },
  { scientificName: 'Cetirizine 10mg', tradeName: 'Zyrtec 10', tradeNameEn: 'Zyrtec', manufacturer: 'UCB', originCountry: 'Belgium', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '10mg', baseCost: 18, basePrice: 30, reorderLevel: 120 },
  { scientificName: 'Levothyroxine 50mcg', tradeName: 'Euthyrox 50', tradeNameEn: 'Euthyrox', manufacturer: 'Merck', originCountry: 'Germany', category: ITEM_CATEGORIES.MEDICINE, dosageForm: 'أقراص', strength: '50mcg', baseCost: 22, basePrice: 38, reorderLevel: 80 },
  { scientificName: 'Vitamin D3 50000IU', tradeName: 'Vidrop D3', tradeNameEn: 'Vidrop', manufacturer: 'Julphar', originCountry: 'UAE', category: ITEM_CATEGORIES.SUPPLEMENTS, dosageForm: 'أمبول فموي', strength: '50000IU', baseCost: 40, basePrice: 65, reorderLevel: 100 },
  { scientificName: 'Vitamin C 1000mg', tradeName: 'Redoxon C', tradeNameEn: 'Redoxon', manufacturer: 'Bayer', originCountry: 'Germany', category: ITEM_CATEGORIES.SUPPLEMENTS, dosageForm: 'أقراص فوارة', strength: '1000mg', baseCost: 55, basePrice: 90, reorderLevel: 80 },
  { scientificName: 'Surgical Gloves Sterile', tradeName: 'Latex Gloves (100)', tradeNameEn: 'Latex Gloves', manufacturer: 'Ansell', originCountry: 'Thailand', category: ITEM_CATEGORIES.MEDICAL_SUPPLIES, dosageForm: 'علبة 100', strength: '—', baseCost: 800, basePrice: 1200, reorderLevel: 15 },
];

const CUSTOMERS = [
  { name: 'صيدلية النور', phone: '+249911100001', city: 'الخرطوم', address: 'الخرطوم - شارع النيل', creditLimit: 50000, paymentTerms: 30 },
  { name: 'صيدلية الشفاء', phone: '+249911100002', city: 'الخرطوم', address: 'الخرطوم - الرياض', creditLimit: 80000, paymentTerms: 30 },
  { name: 'صيدلية الحياة', phone: '+249911100003', city: 'أم درمان', address: 'أم درمان - السوق الشعبي', creditLimit: 30000, paymentTerms: 30 },
  { name: 'صيدلية الرحمة', phone: '+249911100004', city: 'الخرطوم بحري', address: 'الخرطوم بحري - كرري', creditLimit: 40000, paymentTerms: 45 },
  { name: 'صيدلية الوفاء', phone: '+249911100005', city: 'بورتسودان', address: 'بورتسودان - حي الترابي', creditLimit: 25000, paymentTerms: 30 },
  { name: 'صيدلية الأمل', phone: '+249911100006', city: 'ود مدني', address: 'ود مدني - السوق الكبير', creditLimit: 35000, paymentTerms: 30 },
  { name: 'صيدلية السلام', phone: '+249911100007', city: 'كسلا', address: 'كسلا - السوق المركزي', creditLimit: 20000, paymentTerms: 30 },
  { name: 'صيدلية الفجر', phone: '+249911100008', city: 'الخرطوم', address: 'الخرطوم - الطائف', creditLimit: 60000, paymentTerms: 30 },
];

// ═══════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════

const makeBarcode = (prefix, idx) => `${prefix}${String(idx + 1).padStart(6, '0')}`;
const daysFromNow = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

function buildBatchesForItem(itemIdx) {
  const baseQuantity = 500 + itemIdx * 50;
  const batches = [
    { label: 'A', months: 3, qty: baseQuantity },
    { label: 'B', months: 8, qty: baseQuantity * 1.5 },
    { label: 'C', months: 15, qty: baseQuantity * 2 },
  ];
  if (itemIdx % 4 === 0) batches.push({ label: 'NEAR', days: 20, qty: 80 });
  if (itemIdx % 7 === 0) batches.push({ label: 'EXPIRED', days: -10, qty: 50 });
  if (itemIdx === 0) {
    batches[0].qty = 15; batches[1].qty = 5; batches[2].qty = 3;
  }
  return batches;
}

const computeExpiry = (b) =>
  b.months ? daysFromNow(b.months * 30) : b.days ? daysFromNow(b.days) : daysFromNow(180);

async function resetDatabase() {
  logger.warn('🗑️  --reset: حذف كل الـ collections...');
  const db = mongoose.connection.db;
  const collections = await db.listCollections().toArray();
  for (const c of collections) {
    await db.collection(c.name).drop().catch(() => {});
  }
  logger.info(`   ✅ حُذف ${collections.length} collection.`);
}

// ═══════════════════════════════════════════════
// 1) Roles + Admin
// ═══════════════════════════════════════════════

async function seedRolesAndAdmin() {
  logger.info('🔐 [1/10] Roles + Admin...');
  let created = 0, updated = 0;
  for (const roleData of DEFAULT_ROLES) {
    const existing = await Role.findOne({ code: roleData.code });
    if (existing) {
      Object.assign(existing, {
        name: roleData.name,
        permissions: roleData.permissions,
        description: roleData.description,
        isSystem: true,
      });
      await existing.save();
      updated++;
    } else {
      await Role.create(roleData);
      created++;
    }
  }
  logger.info(`   ✅ Roles: ${created} جديد، ${updated} محدَّث.`);

  const adminEmail = 'admin@pharma-system.local';
  const existing = await User.findOne({ email: adminEmail });
  if (!existing) {
    await User.create({
      name: 'مدير النظام',
      email: adminEmail,
      password: await hashPassword('Admin@123456'),
      role: USER_ROLES.ADMIN,
      isActive: true,
      mustChangePassword: false,
      notes: 'حساب مُنشأ بواسطة Seed',
    });
    logger.info(`   ✅ Admin: ${adminEmail} / Admin@123456`);
  } else {
    logger.info(`   ℹ️  Admin موجود.`);
  }
}

// ═══════════════════════════════════════════════
// 2) Categories + Warehouse + Settings
// ═══════════════════════════════════════════════

async function seedCategoriesWarehouseSettings() {
  logger.info('📁 [2/10] Categories + Warehouse + Settings...');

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
  logger.info(`   ✅ ${SYSTEM_CATEGORIES.length} تصنيف.`);

  let mainWarehouse = await Warehouse.findOne({ type: WAREHOUSE_TYPES.MAIN, isActive: true });
  if (!mainWarehouse) {
    mainWarehouse = await Warehouse.create({
      name: 'المخزن الرئيسي', code: 'WH-MAIN', type: WAREHOUSE_TYPES.MAIN,
      isActive: true, isDefault: true, city: 'الخرطوم',
      address: 'الخرطوم - السودان', notes: 'المخزن الرئيسي للشركة',
    });
    logger.info(`   ✅ Warehouse: WH-MAIN`);
  } else {
    logger.info(`   ℹ️  Warehouse موجود.`);
  }

  const existingSettings = await Settings.findOne({ key: 'system' });
  if (!existingSettings) {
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
    logger.info(`   ✅ Settings جديدة.`);
  } else {
    logger.info(`   ℹ️  Settings موجودة.`);
  }
  return mainWarehouse;
}

// ═══════════════════════════════════════════════
// 3) Test Users
// ═══════════════════════════════════════════════

async function seedTestUsers() {
  logger.info('👥 [3/10] Test Users...');
  let created = 0, updated = 0;
  for (const u of TEST_USERS) {
    const roleExists = await Role.findOne({ code: u.role }).select('_id').lean();
    if (!roleExists) throw new Error(`الدور ${u.role} غير موجود.`);

    const existing = await User.findOne({ email: u.email });
    if (existing) {
      existing.name = u.name; existing.phone = u.phone; existing.role = u.role;
      existing.password = await hashPassword(u.password);
      existing.isActive = true; existing.mustChangePassword = false;
      if (u.role === USER_ROLES.PHARMACY) existing.linkedEntity = u.linkedEntity || { type: null, id: null };
      existing.notes = u.notes || '';
      if (typeof existing.resetLoginAttempts === 'function') existing.resetLoginAttempts();
      await existing.save();
      updated++;
    } else {
      await User.create({
        name: u.name, email: u.email, phone: u.phone,
        password: await hashPassword(u.password), role: u.role,
        isActive: true, mustChangePassword: false,
        linkedEntity: u.linkedEntity || { type: null, id: null },
        notes: u.notes || '',
      });
      created++;
    }
  }
  logger.info(`   ✅ Users: ${created} جديد، ${updated} محدَّث.`);
}

// ═══════════════════════════════════════════════
// 4) Suppliers + Items
// ═══════════════════════════════════════════════

async function seedSuppliers(adminId) {
  logger.info('🚚 [4/10] Suppliers...');
  let created = 0, updated = 0;
  for (const s of SUPPLIERS) {
    const existing = await Supplier.findOne({ code: s.code });
    if (existing) {
      Object.assign(existing, { ...s, createdBy: existing.createdBy || adminId });
      await existing.save();
      updated++;
    } else {
      await Supplier.create({ ...s, createdBy: adminId });
      created++;
    }
  }
  logger.info(`   ✅ ${created} جديد، ${updated} محدَّث.`);
}

async function seedItems(adminId) {
  logger.info('💊 [5/10] Items...');
  let created = 0, updated = 0;
  const items = [];
  for (let i = 0; i < ITEMS.length; i++) {
    const def = ITEMS[i];
    const barcode = makeBarcode('ITM', i);
    const existing = await Item.findOne({ tradeName: def.tradeName });
    if (existing) {
      items.push(existing);
      updated++;
      continue;
    }
    const item = await Item.create({
      scientificName: def.scientificName, tradeName: def.tradeName, tradeNameEn: def.tradeNameEn,
      manufacturer: def.manufacturer, originCountry: def.originCountry, category: def.category,
      barcode, registrationNumber: `SD-${Date.now()}-${i}`,
      dosageForm: def.dosageForm, strength: def.strength,
      units: {
        base: { name: 'وحدة', contains: 1, price: def.basePrice, cost: def.baseCost },
        packaging: { name: 'علبة', contains: 10, price: def.basePrice * 10, cost: def.baseCost * 10, barcode: `${barcode}P` },
        smallest: { name: 'وحدة', contains: 1, price: def.basePrice, cost: def.baseCost },
      },
      supportedUnits: ['وحدة', 'علبة'], defaultSaleUnit: 'وحدة',
      reorderLevel: def.reorderLevel,
      prescriptionRequired: ['Amoxil 500', 'Zithromax 500', 'Rocephin 1g', 'NovoRapid', 'Coumadin 5'].includes(def.tradeName),
      isActive: true, createdBy: adminId,
    });
    items.push(item);
    created++;
  }
  logger.info(`   ✅ ${created} جديد، ${updated} موجود.`);
  return items;
}

// ═══════════════════════════════════════════════
// 5) Customers + Stock + Commissions
// ═══════════════════════════════════════════════

async function seedCustomers(salesReps, adminId) {
  logger.info('🏥 [6/10] Customers...');
  if (salesReps.length === 0) throw new Error('لا يوجد sales_reps.');
  let created = 0, updated = 0;
  const customers = [];
  for (let i = 0; i < CUSTOMERS.length; i++) {
    const def = CUSTOMERS[i];
    const salesRep = salesReps[i % salesReps.length];
    const existing = await Customer.findOne({ phone: def.phone });
    if (existing) {
      existing.assignedSalesRep = salesRep._id;
      existing.isActive = true;
      await existing.save();
      customers.push(existing);
      updated++;
      continue;
    }
    const c = await Customer.create({
      ...def, type: 'pharmacy', currentBalance: 0, returnGracePeriod: 7,
      assignedSalesRep: salesRep._id, isActive: true, isBlocked: false, createdBy: adminId,
    });
    customers.push(c);
    created++;
  }
  logger.info(`   ✅ ${created} جديد، ${updated} موجود.`);
  return customers;
}

async function seedStock({ items, mainWarehouse, suppliers, adminId }) {
  logger.info('📦 [7/10] Stock Batches...');
  let upserted = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const supplier = suppliers[i % suppliers.length];
    const batches = buildBatchesForItem(i);
    const itemDef = ITEMS.find((x) => x.tradeName === item.tradeName);
    const baseCost = itemDef ? itemDef.baseCost : 10;
    const basePrice = itemDef ? itemDef.basePrice : 20;
    for (const b of batches) {
      const batchCode = `BATCH-${item.tradeName.replace(/\s+/g, '-').toUpperCase()}-${b.label}`;
      await Stock.findOneAndUpdate(
        { item: item._id, batch: batchCode, warehouse: mainWarehouse._id },
        {
          $setOnInsert: {
            item: item._id, batch: batchCode,
            productionDate: daysFromNow(-180), expiry: computeExpiry(b),
            warehouse: mainWarehouse._id, quantity: b.qty,
            unitCost: Math.round(baseCost * (0.9 + Math.random() * 0.2)),
            unitPrice: Math.round(basePrice * (0.9 + Math.random() * 0.2)),
            supplier: supplier._id, isQuarantined: false,
            lastReceivedAt: new Date(), createdBy: adminId,
          },
        },
        { upsert: true, new: true }
      );
      upserted++;
    }
  }
  logger.info(`   ✅ ${upserted} دفعة.`);
}

async function seedCommissions(salesReps, adminId) {
  logger.info('💰 [8/10] Commissions...');
  let created = 0, skipped = 0;
  for (const rep of salesReps) {
    const existing = await Commission.findOne({ salesRep: rep._id, isActive: true });
    if (existing) { skipped++; continue; }
    await Commission.create({
      salesRep: rep._id, isActive: true, baseCommission: 'percentage', baseRate: 2,
      tiers: [
        { minSales: 0, maxSales: 50000, bonusRate: 0 },
        { minSales: 50001, maxSales: 200000, bonusRate: 0.5 },
        { minSales: 200001, maxSales: 999999999, bonusRate: 1 },
      ],
      notes: 'عمولة 2% + حوافز متدرجة', createdBy: adminId,
    });
    created++;
  }
  logger.info(`   ✅ ${created} جديد، ${skipped} موجود.`);
}

// ═══════════════════════════════════════════════
// 6) Finance
// ═══════════════════════════════════════════════

async function seedFinance(adminId) {
  logger.info('💵 [9/10] Finance (CashFund + BankAccount)...');
  let cashFund = await CashFund.findOne({ isDefault: true });
  if (!cashFund) {
    cashFund = await CashFund.create({
      name: 'الصندوق الرئيسي', code: 'CF-MAIN', notes: 'الصندوق الافتراضي للشركة',
      openingBalance: 0, currentBalance: 0, isDefault: true, isActive: true, createdBy: adminId,
    });
    logger.info(`   ✅ CashFund.`);
  } else {
    logger.info(`   ℹ️  CashFund موجود.`);
  }
  let bankAccount = await BankAccount.findOne({ accountNumber: '1234567890' });
  if (!bankAccount) {
    bankAccount = await BankAccount.create({
      name: 'الحساب البنكي الرئيسي', bankName: 'بنك الخرطوم', accountNumber: '1234567890',
      branchName: 'الفرع الرئيسي', currency: 'SDG', openingBalance: 0, currentBalance: 0,
      createdBy: adminId,
    });
    logger.info(`   ✅ BankAccount.`);
  } else {
    logger.info(`   ℹ️  BankAccount موجود.`);
  }
  return cashFund;
}

// ═══════════════════════════════════════════════
// 7) Test Invoices
// ═══════════════════════════════════════════════

async function cleanupTestInvoices() {
  try {
    await CashTransaction.collection.dropIndex('transactionNumber_1');
  } catch (err) {
    if (err.code !== 27 && err.codeName !== 'IndexNotFound') { /* ignore */ }
  }
  const testInvoices = await Invoice.find({ invoiceNumber: /^TEST-/ })
    .select('_id pharmacy status paymentType remainingAmount').lean();
  const ids = testInvoices.map((i) => i._id);
  if (ids.length === 0) return;
  await CustomerReturn.deleteMany({ originalInvoice: { $in: ids } });
  await CashTransaction.deleteMany({ referenceType: 'invoice', referenceId: { $in: ids } });
  for (const inv of testInvoices) {
    if (!inv.pharmacy || inv.status === 'draft' || inv.status === 'cancelled') continue;
    if (inv.paymentType === 'cash') continue;
    if ((inv.remainingAmount || 0) <= 0) continue;
    await Customer.updateOne({ _id: inv.pharmacy }, { $inc: { currentBalance: -inv.remainingAmount } });
  }
  await Invoice.deleteMany({ _id: { $in: ids } });
  await AuditLog.deleteMany({ resource: 'Invoice', resourceId: { $in: ids } });
}

function buildInvoiceItem(stock, quantity, unitPrice) {
  return {
    item: stock.item._id || stock.item,
    batch: stock.batch,
    expiry: stock.expiry,
    quantity, unit: 'وحدة', unitPrice,
    total: Math.round(quantity * unitPrice * 100) / 100,
    unitCost: stock.unitCost || 0,
  };
}

async function seedTestInvoices({ admin, cashFund }) {
  logger.info('🧾 [10/10] Test Invoices...');
  await cleanupTestInvoices();

  const salesRep = await User.findOne({ role: USER_ROLES.SALES_REP, isActive: true });
  const warehouse = await Warehouse.findOne({ isDefault: true, isActive: true });
  const customer = await Customer.findOne({ isActive: true });
  const stocks = await Stock.find({ quantity: { $gt: 0 }, isQuarantined: false, expiry: { $gt: new Date() } })
    .populate('item', 'tradeName scientificName').sort({ expiry: 1 }).limit(10).lean();

  if (!salesRep || !warehouse || !customer || stocks.length < 3) {
    logger.warn('   ⚠️ تخطي: بيانات ناقصة (rep/warehouse/customer/stocks).');
    return;
  }

  const createCash = (amount, desc, invId) => cashService.createCashTransaction({
    direction: 'in', amount, method: 'cash', cashFundId: cashFund._id,
    transactionDate: new Date(), description: desc,
    referenceType: 'invoice', referenceId: invId, user: admin, skipEntry: true,
  });

  // 1) نقدية
  const s1 = stocks[0]; const q1 = Math.min(5, s1.quantity); const p1 = s1.unitPrice || 100;
  const it1 = buildInvoiceItem(s1, q1, p1);
  const inv1 = await Invoice.create({
    invoiceNumber: 'TEST-INV-0001', pharmacy: customer._id, salesRep: salesRep._id,
    warehouse: warehouse._id, invoiceDate: daysAgo(5), items: [it1],
    subtotal: it1.total, total: it1.total, paymentType: 'cash', dueDate: null,
    totalInstallments: 0, paidAmount: it1.total, remainingAmount: 0,
    paidAt: daysAgo(5), paymentMethod: 'cash', status: INVOICE_STATUSES.PAID,
    discount: { type: null, value: 0, reason: '', approvedBy: null, approvedAt: null, computedAmount: 0, freeItems: [] },
    taxRate: 0, taxAmount: 0, commission: { rate: 0, amount: 0, isPaid: false },
    notes: 'فاتورة اختبار نقدية', createdBy: admin._id, finalizedBy: admin._id, finalizedAt: daysAgo(5),
  });
  await createCash(it1.total, `دفعة ${inv1.invoiceNumber}`, inv1._id);

  // 2) آجلة
  const s2 = stocks[1]; const q2 = Math.min(3, s2.quantity); const p2 = s2.unitPrice || 80;
  const it2 = buildInvoiceItem(s2, q2, p2);
  const disc2 = Math.round(it2.total * 0.05 * 100) / 100;
  const tot2 = Math.round((it2.total - disc2) * 100) / 100;
  const inv2 = await Invoice.create({
    invoiceNumber: 'TEST-INV-0002', pharmacy: customer._id, salesRep: salesRep._id,
    warehouse: warehouse._id, invoiceDate: daysAgo(2), items: [it2],
    subtotal: it2.total, total: tot2, paymentType: 'credit', dueDate: daysFromNow(30),
    totalInstallments: 0, paidAmount: 0, remainingAmount: tot2, paymentMethod: '',
    status: INVOICE_STATUSES.PENDING,
    discount: { type: 'percentage', value: 5, reason: 'عميل دائم', approvedBy: admin._id, approvedAt: daysAgo(2), computedAmount: disc2, freeItems: [] },
    taxRate: 0, taxAmount: 0, commission: { rate: 0, amount: 0, isPaid: false },
    notes: 'فاتورة اختبار آجلة', createdBy: admin._id, finalizedBy: admin._id, finalizedAt: daysAgo(2),
  });
  await Customer.updateOne({ _id: customer._id }, { $inc: { currentBalance: tot2 } });

  // 3) أقساط
  const s3 = stocks[2]; const q3 = Math.min(4, s3.quantity); const p3 = s3.unitPrice || 120;
  const it3 = buildInvoiceItem(s3, q3, p3);
  const first3 = Math.round(it3.total * 0.25 * 100) / 100;
  const rem3 = Math.round((it3.total - first3) * 100) / 100;
  const inv3 = await Invoice.create({
    invoiceNumber: 'TEST-INV-0003', pharmacy: customer._id, salesRep: salesRep._id,
    warehouse: warehouse._id, invoiceDate: daysAgo(10), items: [it3],
    subtotal: it3.total, total: it3.total, paymentType: 'installments', dueDate: daysFromNow(20),
    totalInstallments: 4, paidAmount: first3, remainingAmount: rem3,
    paidAt: daysAgo(10), paymentMethod: 'cash', status: INVOICE_STATUSES.PARTIAL,
    discount: { type: null, value: 0, reason: '', approvedBy: null, approvedAt: null, computedAmount: 0, freeItems: [] },
    taxRate: 0, taxAmount: 0, commission: { rate: 0, amount: 0, isPaid: false },
    notes: 'فاتورة اختبار بالأقساط', createdBy: admin._id, finalizedBy: admin._id, finalizedAt: daysAgo(10),
  });
  await createCash(first3, `القسط الأول ${inv3.invoiceNumber}`, inv3._id);
  await Customer.updateOne({ _id: customer._id }, { $inc: { currentBalance: rem3 } });

  // 4) مسودة
  const s4 = stocks[0]; const q4 = Math.min(2, s4.quantity); const p4 = s4.unitPrice || 100;
  const it4 = buildInvoiceItem(s4, q4, p4);
  await Invoice.create({
    invoiceNumber: 'TEST-INV-0004', pharmacy: customer._id, salesRep: salesRep._id,
    warehouse: warehouse._id, invoiceDate: daysAgo(0), items: [it4],
    subtotal: it4.total, total: it4.total, paymentType: null, dueDate: null,
    totalInstallments: 0, paidAmount: 0, remainingAmount: it4.total, paymentMethod: '',
    status: INVOICE_STATUSES.DRAFT,
    discount: { type: null, value: 0, reason: '', approvedBy: null, approvedAt: null, computedAmount: 0, freeItems: [] },
    taxRate: 0, taxAmount: 0, commission: { rate: 0, amount: 0, isPaid: false },
    notes: 'مسودة اختبارية', createdBy: admin._id,
  });

  // 5) مرتجع
  const returnedItem = inv1.items[0];
  await CustomerReturn.create({
    returnNumber: 'TEST-RET-0001', originalInvoice: inv1._id, pharmacy: customer._id,
    items: [{
      item: returnedItem.item, batch: returnedItem.batch, quantity: 1, unit: 'وحدة',
      unitPrice: returnedItem.unitPrice,
      total: Math.round(returnedItem.unitPrice * 100) / 100,
      reason: RETURN_REASONS.DAMAGED, note: 'تلف أثناء النقل',
    }],
    total: Math.round(returnedItem.unitPrice * 100) / 100,
    returnDate: daysAgo(1), invoiceDate: inv1.invoiceDate,
    gracePeriodDays: 7, isWithinGracePeriod: true,
    status: RETURN_STATUSES.PENDING,
    settlementType: SETTLEMENT_TYPES.BALANCE_DEDUCTION, settledAmount: 0,
    notes: 'مرتجع اختباري', createdBy: admin._id,
  });

  logger.info(`   ✅ 4 فواتير + 1 مرتجع.`);
}

// ═══════════════════════════════════════════════
// Main
// ═══════════════════════════════════════════════

async function main() {
  const t0 = Date.now();
  logger.info('═══════════════════════════════════════════════');
  logger.info(`🌱 Pharma System — Seed ALL${RESET ? ' (RESET)' : ''}`);
  logger.info('═══════════════════════════════════════════════');

  await connectDatabase();
  try {
    if (RESET) await resetDatabase();

    await seedRolesAndAdmin();
    const mainWarehouse = await seedCategoriesWarehouseSettings();
    await seedTestUsers();
    await seedSuppliers((await User.findOne({ role: USER_ROLES.ADMIN }))._id);

    const admin = await User.findOne({ role: USER_ROLES.ADMIN });
    const items = await seedItems(admin._id);
    const salesReps = await User.find({ role: USER_ROLES.SALES_REP, isActive: true }).sort({ email: 1 });
    await seedCustomers(salesReps, admin._id);

    const allSuppliers = await Supplier.find({ isActive: true }).lean();
    await seedStock({ items, mainWarehouse, suppliers: allSuppliers, adminId: admin._id });
    await seedCommissions(salesReps, admin._id);
    const cashFund = await seedFinance(admin._id);
    await seedTestInvoices({ admin, cashFund });

    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    logger.info('');
    logger.info('═══════════════════════════════════════════════');
    logger.info(`🎉 اكتمل Seed في ${elapsed}s`);
    logger.info('═══════════════════════════════════════════════');
    logger.info('🔐 بيانات الدخول:');
    logger.info('   admin     → admin@pharma-system.local / Admin@123456');
    logger.info('   store     → store@pharma.local / Store@123');
    logger.info('   account   → account@pharma.local / Account@123');
    logger.info('   pharmacy  → pharmacy@pharma.local / Pharma@123');
    logger.info('   rep 1-4   → rep{1..4}@pharma.local / Rep@123456');
  } catch (error) {
    logger.error(`❌ فشل: ${error.message}`);
    logger.error(error.stack || '');
    throw error;
  } finally {
    await disconnectDatabase();
  }
}

main().then(() => process.exit(0)).catch(() => process.exit(1));