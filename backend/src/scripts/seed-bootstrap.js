/**
 * @file seed-bootstrap.js — v1.1 (مُصحح)
 * Seed موحّد للتشغيل الفعلي
 *
 * التغييرات عن v1.0:
 * - استخدام DEFAULT_ROLES من Role.js بدل ROLES_DATA
 * - معالجة الأدمن المفقود (إنشاء جديد)
 */
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import readline from 'node:readline';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env.production') });

const args = process.argv.slice(2);
const FLAGS = {
  dryRun: !args.includes('--confirm'),
  backup: args.includes('--backup'),
};

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) { console.error('❌ MONGODB_URI missing'); process.exit(1); }

const { User, USER_ROLES } = await import('../models/User.js');
const { Role, DEFAULT_ROLES } = await import('../models/Role.js');
const { Settings } = await import('../models/Settings.js');
const { Warehouse, WAREHOUSE_TYPES } = await import('../models/Warehouse.js');
const { Category, SYSTEM_CATEGORIES } = await import('../models/Category.js');
const { CashFund } = await import('../models/CashFund.js');
const { BankAccount } = await import('../models/BankAccount.js');
const { Supplier } = await import('../models/Supplier.js');
const { Item } = await import('../models/Item.js');

const itemsData = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'seed-data', 'items.json'), 'utf8')
);

const COMMON_PASSWORD = 'Pass@123456';

const COLLECTIONS_TO_DROP = [
  'auditlogs', 'stocks', 'notifications', 'cashtransactions',
  'accountingentries', 'salesreptransactions', 'items', 'invoices',
  'customers', 'customerreturns', 'users', 'categories',
  'purchasereceipts', 'roles', 'suppliers', 'supplierreturns',
  'stocktakes', 'commissions', 'stockadjustments', 'bankaccounts',
  'warehouses', 'cashfunds', 'settings', 'salesreptargets',
];

const NEW_USERS = [
  { name: 'مندوب 1', email: 'rep1@pharma-system.local', role: 'sales_rep', phone: '0120000001' },
  { name: 'مندوب 2', email: 'rep2@pharma-system.local', role: 'sales_rep', phone: '0120000002' },
  { name: 'أمين المخزن', email: 'storekeeper@pharma-system.local', role: 'storekeeper', phone: '0120000003' },
  { name: 'المحاسب', email: 'accountant@pharma-system.local', role: 'accountant', phone: '0120000004' },
];

async function askConfirmation(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'yes');
    });
  });
}

async function main() {
  console.log('\n═══════════════════════════════════════════');
  console.log('  Pharma System — Bootstrap Seed v1.1');
  console.log('═══════════════════════════════════════════');
  console.log(`Mode: ${FLAGS.dryRun ? '🔍 DRY-RUN' : '🔥 EXECUTE'}`);
  console.log(`Backup: ${FLAGS.backup ? '✅ yes' : '❌ no'}`);
  console.log('═══════════════════════════════════════════\n');

  await mongoose.connect(MONGODB_URI);
  console.log(`✅ Connected: ${mongoose.connection.name}\n`);

  if (FLAGS.backup && !FLAGS.dryRun) {
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    const backupDir = `E:\\Work\\Top-Pharma 0.2\\backups\\bootstrap-${ts}`;
    console.log(`💾 Backup: ${backupDir}`);
    try {
      execSync(`mongodump --uri="${MONGODB_URI}" --out="${backupDir}"`, { stdio: 'inherit' });
      console.log('✅ Backup complete\n');
    } catch {
      console.error('❌ Backup failed. Aborting.');
      process.exit(1);
    }
  }

  // احفظ الأدمن الحالي (إن وُجد)
  const existingAdmin = await User.findOne({ role: 'admin' }).select('+password');
  if (existingAdmin) {
    console.log(`👤 Preserve admin: ${existingAdmin.email}\n`);
  } else {
    console.log('⚠️  No admin found. Will create new admin (Admin@123456)\n');
  }

  console.log('📋 Plan:');
  console.log(`   - Drop ${COLLECTIONS_TO_DROP.length} collections`);
  console.log(`   - Insert ${DEFAULT_ROLES.length} Roles (from DEFAULT_ROLES)`);
  console.log(`   - Insert Settings`);
  console.log(`   - Insert ${SYSTEM_CATEGORIES.length} Categories`);
  console.log(`   - Insert 1 Warehouse`);
  console.log(`   - Insert 1 CashFund (1000) + 1 BankAccount (2000)`);
  console.log(`   - ${existingAdmin ? 'Restore' : 'Create'} 1 Admin + Insert 4 Users`);
  console.log(`   - Insert 2 Suppliers`);
  console.log(`   - Insert ${itemsData.length} Items\n`);

  if (!FLAGS.dryRun) {
    const ok = await askConfirmation('⚠️  DESTRUCTIVE. Type "yes" to continue: ');
    if (!ok) { console.log('❌ Aborted.'); process.exit(0); }
  }

  if (FLAGS.dryRun) {
    console.log('🔍 DRY-RUN: no changes made.\n');
    await mongoose.disconnect();
    return;
  }

  // 1) Drop
  console.log('\n🗑️  Dropping collections...');
  const db = mongoose.connection.db;
  for (const coll of COLLECTIONS_TO_DROP) {
    try { await db.collection(coll).drop(); console.log(`   ✓ ${coll}`); }
    catch (e) { if (e.code !== 26) console.warn(`   ⚠️  ${coll}: ${e.message}`); }
  }

  // 2) Roles — من DEFAULT_ROLES
  console.log('\n🔑 Roles...');
  for (const roleData of DEFAULT_ROLES) {
    await Role.create(roleData);
    console.log(`   ✓ ${roleData.code} (${roleData.name})`);
  }

  // 3) Settings
  console.log('\n⚙️  Settings...');
  await Settings.create({});
  console.log('   ✓ Default settings');

  // 4) Admin
  console.log('\n👤 Admin...');
  let admin;
  if (existingAdmin) {
    const adminData = existingAdmin.toObject();
    delete adminData._id;
    admin = await User.create(adminData);
    console.log(`   ✓ Restored: ${admin.email}`);
  } else {
    const adminHash = await bcrypt.hash('Admin@123456', 12);
    admin = await User.create({
      name: 'مدير النظام',
      email: 'admin@pharma-system.local',
      password: adminHash,
      role: 'admin',
      isActive: true,
      mustChangePassword: true,
      createdBy: null,
    });
    console.log(`   ✓ Created: ${admin.email} / Admin@123456`);
  }

  // 5) Users
  console.log('\n👥 Users...');
  const passwordHash = await bcrypt.hash(COMMON_PASSWORD, 12);
  for (const u of NEW_USERS) {
    await User.create({
      name: u.name,
      email: u.email,
      phone: u.phone,
      password: passwordHash,
      role: u.role,
      isActive: true,
      mustChangePassword: true,
      createdBy: admin._id,
    });
    console.log(`   ✓ ${u.email} (${u.role})`);
  }

  // 6) Categories
  console.log('\n🏷️  Categories...');
  for (const cat of SYSTEM_CATEGORIES) {
    await Category.create({ ...cat, isSystem: true, isActive: true });
    console.log(`   ✓ ${cat.label}`);
  }

  // 7) Warehouse
  console.log('\n🏭 Warehouse...');
  const warehouse = await Warehouse.create({
    name: 'المخزن الرئيسي — الخرطوم',
    code: 'MAIN-WH',
    type: WAREHOUSE_TYPES.MAIN,
    city: 'الخرطوم',
    isActive: true,
    isDefault: true,
    createdBy: admin._id,
  });
  console.log(`   ✓ ${warehouse.name} (${warehouse.code})`);

  // 8) CashFund + BankAccount
  console.log('\n💰 Financial...');
  await CashFund.create({
    name: 'الصندوق الرئيسي',
    code: 'CASH-MAIN',
    balance: 1000,
    isActive: true,
    createdBy: admin._id,
  });
  console.log('   ✓ CashFund: 1000 SDG');

  await BankAccount.create({
    name: 'الحساب البنكي الرئيسي',
    bankName: 'البنك الرئيسي',
    accountNumber: '0000000000',
    balance: 2000,
    isActive: true,
    createdBy: admin._id,
  });
  console.log('   ✓ BankAccount: 2000 SDG');

  // 9) Suppliers
  console.log('\n🏢 Suppliers...');
  for (let i = 1; i <= 2; i++) {
    await Supplier.create({
      name: `مورد ${i}`,
      phone: '0000000000',
      country: 'السودان',
      isActive: true,
      createdBy: admin._id,
    });
    console.log(`   ✓ مورد ${i}`);
  }

  // 10) Items
  console.log('\n💊 Items...');
  let count = 0, failed = 0;
  for (const it of itemsData) {
    try {
      await Item.create({
        scientificName: it.scientificName && it.scientificName !== '-' ? it.scientificName : it.tradeName,
        tradeName: it.tradeName,
        tradeNameEn: it.tradeName,
        manufacturer: it.supplier,
        category: it.category || 'medicine',
        units: {
          base: {
            name: it.unit || 'Box',
            contains: 1,
            price: Number(it.price) || 0,
            cost: 0,
          },
        },
        defaultSaleUnit: it.unit || 'Box',
        supportedUnits: [it.unit || 'Box'],
        isActive: true,
        createdBy: admin._id,
      });
      count++;
      if (count % 50 === 0) console.log(`   ... ${count}/${itemsData.length}`);
    } catch (e) {
      console.warn(`   ❌ ${it.tradeName}: ${e.message}`);
      failed++;
    }
  }
  console.log(`\n✅ ${count} items created, ${failed} failed`);

  // Summary
  console.log('\n═══════════════════════════════════════════');
  console.log('✅ BOOTSTRAP COMPLETE');
  console.log('═══════════════════════════════════════════');
  console.log('🔑 Users & Password:');
  console.log(`   Admin:        ${admin.email}  ${existingAdmin ? '(password unchanged)' : '/ Admin@123456'}`);
  for (const u of NEW_USERS) {
    console.log(`   ${u.name.padEnd(12)} ${u.email.padEnd(38)} ${COMMON_PASSWORD}`);
  }
  console.log('\n⚠️  يجب تغيير كلمات المرور فور أول دخول.');
  console.log('═══════════════════════════════════════════\n');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('❌ Fatal:', err);
  process.exit(1);
});