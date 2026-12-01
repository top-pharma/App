/**
 * @file seed-full.js — v1.0 (2026-12-01)
 * Seed شامل مع dry-run، نسخة احتياطية، تأكيد، وحفظ الأدمن.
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

const args = process.argv.slice(2);
const FLAGS = {
  dryRun: !args.includes('--confirm'),
  backup: args.includes('--backup'),
  keepAdmin: args.includes('--keep-admin'),
};

dotenv.config({ path: path.resolve(__dirname, '../../.env.production') });

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI غير موجود في .env.production');
  process.exit(1);
}

const { Item } = await import('../models/Item.js');
const { Supplier } = await import('../models/Supplier.js');
const { Category, SYSTEM_CATEGORIES } = await import('../models/Category.js');
const { Warehouse, WAREHOUSE_TYPES } = await import('../models/Warehouse.js');
const { User, USER_ROLES } = await import('../models/User.js');

const suppliersData = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'seed-data', 'suppliers.json'), 'utf8')
);
const itemsData = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'seed-data', 'items.json'), 'utf8')
);

const COLLECTIONS_TO_DROP = [
  'auditlogs', 'stocks', 'notifications', 'cashtransactions',
  'accountingentries', 'salesreptransactions', 'items', 'invoices',
  'customers', 'customerreturns', 'users', 'categories',
  'purchasereceipts', 'roles', 'suppliers', 'supplierreturns',
  'stocktakes', 'commissions', 'stockadjustments', 'bankaccounts',
  'warehouses', 'cashfunds', 'settings', 'salesreptargets',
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

function categorizeItem(supplierName, tradeName, scientificName) {
  const text = `${supplierName} ${tradeName} ${scientificName}`.toLowerCase();
  if (supplierName === 'Cosmetics Section') return 'cosmetics';
  if (supplierName === 'Baby Park' || supplierName === 'Leetalia Company') return 'medical_supplies';
  if (supplierName === 'TAHA Group') return 'supplements';
  if (/cannula|gauze|plaster|cotton|swab|syringe|needle/i.test(text)) return 'medical_supplies';
  if (/vitamin|omega|multivit|calcium|iron|folic|zinc|d3/i.test(text)) return 'supplements';
  if (/soap|cream|lotion|shampoo|perfume|spray|deodorant|serum/i.test(text)) return 'cosmetics';
  return 'medicine';
}

async function main() {
  console.log('\n═══════════════════════════════════════════');
  console.log('  Pharma System — Seed Full');
  console.log('═══════════════════════════════════════════');
  console.log(`Mode: ${FLAGS.dryRun ? '🔍 DRY-RUN' : '🔥 EXECUTE'}`);
  console.log(`Keep Admin: ${FLAGS.keepAdmin ? '✅ yes' : '❌ no'}`);
  console.log(`Backup: ${FLAGS.backup ? '✅ yes' : '❌ no'}`);
  console.log('═══════════════════════════════════════════\n');

  await mongoose.connect(MONGODB_URI);
  console.log(`✅ Connected: ${mongoose.connection.name}\n`);

  if (FLAGS.backup && !FLAGS.dryRun) {
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    const backupDir = `E:\\Work\\Top-Pharma 0.2\\backups\\auto-seed-${ts}`;
    console.log(`💾 Backup: ${backupDir}`);
    try {
      execSync(`mongodump --uri="${MONGODB_URI}" --out="${backupDir}"`, { stdio: 'inherit' });
      console.log('✅ Backup complete\n');
    } catch (e) {
      console.error('❌ Backup failed. Aborting.');
      process.exit(1);
    }
  }

  let currentAdmin = null;
  if (FLAGS.keepAdmin) {
    currentAdmin = await User.findOne({ role: 'admin' }).select('+password');
    if (currentAdmin) console.log(`👤 Preserve admin: ${currentAdmin.email}\n`);
    else console.warn('⚠️  No admin found. Will create new.\n');
  }

  console.log('📋 Plan:');
  console.log(`   - Drop ${COLLECTIONS_TO_DROP.length} collections`);
  console.log(`   - Insert ${suppliersData.length} suppliers`);
  console.log(`   - Insert ${SYSTEM_CATEGORIES.length} categories`);
  console.log(`   - Insert ${itemsData.length} items`);
  console.log(`   - Create 1 main warehouse`);
  console.log(`   - ${currentAdmin ? 'Preserve' : 'Create'} 1 admin\n`);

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
    try {
      await db.collection(coll).drop();
      console.log(`   ✓ ${coll}`);
    } catch (e) {
      if (e.code === 26) console.log(`   - ${coll} (not exists)`);
      else console.warn(`   ⚠️  ${coll}: ${e.message}`);
    }
  }

  // 2) Admin
  console.log('\n👤 Admin...');
  let admin;
  if (currentAdmin) {
    const data = currentAdmin.toObject();
    delete data._id;
    admin = await User.create(data);
    console.log(`   ✓ Restored: ${admin.email}`);
  } else {
    const password = 'Admin@123456';
    const hash = await bcrypt.hash(password, 12);
    admin = await User.create({
      name: 'مدير النظام',
      email: 'admin@pharma-system.local',
      password: hash,
      role: USER_ROLES.ADMIN,
      isActive: true,
      mustChangePassword: true,
    });
    console.log(`   ✓ Created: ${admin.email} / ${password}`);
  }

  // 3) Categories
  console.log('\n🏷️  Categories...');
  for (const cat of SYSTEM_CATEGORIES) {
    await Category.create({ ...cat, isSystem: true, isActive: true });
    console.log(`   ✓ ${cat.label}`);
  }

  // 4) Suppliers
  console.log('\n🏢 Suppliers...');
  const supplierMap = new Map();
  for (const s of suppliersData) {
    const doc = await Supplier.create({
      name: s.name,
      phone: '0000000000',
      country: s.country || 'السودان',
      notes: s.nameAr ? `الاسم العربي: ${s.nameAr}` : '',
      isActive: true,
      createdBy: admin._id,
    });
    supplierMap.set(s.name, doc._id);
    console.log(`   ✓ ${s.name}`);
  }

  // 5) Warehouse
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

  // 6) Items
  console.log('\n💊 Items...');
  let count = 0, failed = 0;
  for (const it of itemsData) {
    try {
      const supplierId = supplierMap.get(it.supplier);
      if (!supplierId) {
        console.warn(`   ⚠️  Unknown supplier: ${it.supplier}`);
        failed++;
        continue;
      }
      await Item.create({
        scientificName: it.scientificName && it.scientificName !== '-' ? it.scientificName : it.tradeName,
        tradeName: it.tradeName,
        tradeNameEn: it.tradeName,
        manufacturer: it.supplier,
        category: it.category || categorizeItem(it.supplier, it.tradeName, it.scientificName),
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

  // 7) Summary
  console.log('\n═══════════════════════════════════════════');
  console.log(`✅ SEED COMPLETE`);
  console.log(`   Suppliers: ${supplierMap.size}`);
  console.log(`   Items: ${count}`);
  console.log(`   Admin: ${admin.email}`);
  console.log('═══════════════════════════════════════════\n');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('❌ Fatal:', err);
  process.exit(1);
});
