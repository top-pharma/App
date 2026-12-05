/**
 * @file itemController.js
 * @description Ù…Ù†Ø·Ù‚ Ø¥Ø¯Ø§Ø±Ø© Ø§Ù„Ø£ØµÙ†Ø§Ù (CRUD + Ø§Ù„Ø¨Ø­Ø« Ø¨Ø§Ù„Ø¨Ø§Ø±ÙƒÙˆØ¯ + ØªØ­Øª Ø­Ø¯ Ø§Ù„Ø·Ù„Ø¨).
 *
 * âœ… v10.21 (2026-11-21):
 * - Ø¥ØµÙ„Ø§Ø­ 409 Ø¹Ù„Ù‰ units.base.barcode:
 *   sparse:true Ù„Ø§ ÙŠØªØ¬Ø§Ù‡Ù„ '' (ÙÙ‚Ø· Ø§Ù„Ø­Ù‚Ù„ Ø§Ù„ØºØ§Ø¦Ø¨)ØŒ Ù„Ø°Ù„Ùƒ Ù†ÙÙ†Ø¸Ù‘Ù
 *   barcode Ù…Ù† ÙƒÙ„ unit Ù‚Ø¨Ù„ Ø§Ù„Ø­ÙØ¸ (sanitizeUnitBarcodes).
 */

import { AUDIT_ACTIONS } from '../models/AuditLog.js';
import { Category } from '../models/Category.js';
import { Item } from '../models/Item.js';
import { Stock } from '../models/Stock.js';
import { Warehouse } from '../models/Warehouse.js';
import { AppError, asyncHandler } from '../middlewares/errorMiddleware.js';
import { logAuditEvent } from '../middlewares/auditLogMiddleware.js';
import accountingService from '../services/accountingService.js';
// ============================================================
// Helpers
// ============================================================

const buildItemPayload = (item) => ({
  id: item._id,
  scientificName: item.scientificName,
  tradeName: item.tradeName,
  tradeNameEn: item.tradeNameEn || '',
  manufacturer: item.manufacturer || '',
  originCountry: item.originCountry || '',
  category: item.category,
  barcode: item.barcode || '',
  registrationNumber: item.registrationNumber || '',
  dosageForm: item.dosageForm || '',
  strength: item.strength || '',
  units: item.units || {
    base: { name: '', contains: 1, barcode: '', price: 0, cost: 0 },
    packaging: { name: '', contains: 1, barcode: '', price: 0, cost: 0 },
    smallest: { name: '', contains: 1, barcode: '', price: 0, cost: 0 },
  },
  supportedUnits: item.supportedUnits || [],
  defaultSaleUnit: item.defaultSaleUnit || '',
  reorderLevel: item.reorderLevel || 0,
  warehouse: item.warehouse || null,
  prescriptionRequired: Boolean(item.prescriptionRequired),
  storageConditions: item.storageConditions || '',
  isActive: Boolean(item.isActive),
  notes: item.notes || '',
  minMarginPercent: item.minMarginPercent ?? null,
  maxDiscountPercent: item.maxDiscountPercent ?? null,
  // âœ… #6: Ø­Ø§Ù„Ø© Ø§Ù„ØªÙˆÙØ±
  isAvailable: item.isAvailable !== undefined ? Boolean(item.isAvailable) : true,
  availableQuantity: item.availableQuantity !== undefined ? Number(item.availableQuantity) : null,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

const ensureCategoryExists = async (categoryName) => {
  const exists = await Category.findOne({
    name: categoryName,
    isActive: true,
  })
    .select('_id')
    .lean();
  if (!exists) {
    throw new AppError(
      `Ø§Ù„ØªØµÙ†ÙŠÙ "${categoryName}" ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯ Ø£Ùˆ Ù…Ø¹Ø·Ù‘Ù„.`,
      400,
      'CATEGORY_NOT_FOUND'
    );
  }
};

const ensureWarehouseExists = async (warehouseId) => {
  if (!warehouseId) return;
  const exists = await Warehouse.findOne({
    _id: warehouseId,
    isActive: true,
  })
    .select('_id')
    .lean();
  if (!exists) {
    throw new AppError('Ø§Ù„Ù…Ø®Ø²Ù† ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯ Ø£Ùˆ Ù…Ø¹Ø·Ù‘Ù„.', 400, 'WAREHOUSE_NOT_FOUND');
  }
};

const ensureBarcodeUnique = async (barcode, excludeId = null) => {
  if (!barcode) return;
  const query = { barcode };
  if (excludeId) query._id = { $ne: excludeId };
  const existing = await Item.findOne(query).select('_id').lean();
  if (existing) {
    throw new AppError('Ø§Ù„Ø¨Ø§Ø±ÙƒÙˆØ¯ Ù…Ø³ØªØ®Ø¯Ù… ÙÙŠ ØµÙ†Ù Ø¢Ø®Ø±.', 409, 'BARCODE_TAKEN');
  }
};

/**
 * âœ… Ø¥ØµÙ„Ø§Ø­ 409: sparse:true Ù„Ø§ ÙŠØªØ¬Ø§Ù‡Ù„ '' â€” ÙÙ‚Ø· Ø§Ù„Ø­Ù‚Ù„ Ø§Ù„ØºØ§Ø¦Ø¨.
 * Ù†Ø­Ø°Ù barcode Ø¥Ø°Ø§ ÙƒØ§Ù† '' Ø£Ùˆ null Ù…Ù† ÙƒÙ„ Ø§Ù„ÙˆØ­Ø¯Ø§Øª Ù‚Ø¨Ù„ Ø§Ù„Ø­ÙØ¸.
 *
 * @param {Object} units â€” units.base / units.packaging / units.smallest
 * @returns {Object} units Ù…ÙÙ†Ø¸ÙŽÙ‘Ù (Ø¨Ø¯ÙˆÙ† barcode Ø¥Ø°Ø§ ÙƒØ§Ù† ÙØ§Ø±ØºØ§Ù‹)
 */
const sanitizeUnitBarcodes = (units) => {
  if (!units || typeof units !== 'object') return units;
  const clean = {};
  for (const key of ['base', 'packaging', 'smallest']) {
    if (!units[key] || typeof units[key] !== 'object') continue;
    const u = { ...units[key] };
    if (u.barcode === '' || u.barcode === null) {
      delete u.barcode;
    } else if (typeof u.barcode === 'string') {
      u.barcode = u.barcode.trim();
      if (!u.barcode) delete u.barcode;
    }
    clean[key] = u;
  }
  return clean;
};

// ============================================================
// 1) Ø§Ù„Ù‚Ø±Ø§Ø¡Ø©
// ============================================================

export const listItems = asyncHandler(async (req, res) => {
  const { page, limit, search, category, isActive, lowStock, available, sortBy, sortOrder } =
    req.validatedQuery || req.query;

  const filter = {};

  if (category) filter.category = category;
  if (typeof isActive === 'boolean') filter.isActive = isActive;

  // âœ… #6: ÙÙ„ØªØ± available â€” ÙŠØ³ØªØ¨Ø¹Ø¯ Ø§Ù„Ø£ØµÙ†Ø§Ù Ø§Ù„ØªÙŠ ÙƒÙ„ Ø¯ÙØ¹Ø§ØªÙ‡Ø§ Ù…Ù†ØªÙ‡ÙŠØ© Ø£Ùˆ Ù†ÙØ¯Øª
  if (available === true) {
    const now = new Date();

    const allActiveItems = await Item.find({
      ...filter,
      isActive: true,
    }).select('_id').lean();

    if (allActiveItems.length === 0) {
      return res.status(200).json({
        success: true,
        data: {
          items: [],
          pagination: { page, limit, total: 0, totalPages: 0, hasNext: false, hasPrev: false },
        },
      });
    }

    const allIds = allActiveItems.map((i) => i._id);

    const validItemIds = await Stock.distinct('item', {
      item: { $in: allIds },
      quantity: { $gt: 0 },
      isQuarantined: false,
      expiry: { $gt: now },
    });

    const validSet = new Set(validItemIds.map((id) => String(id)));
    const availableIds = allIds.filter((id) => validSet.has(String(id)));

    filter._id = { $in: availableIds };
  }
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { scientificName: rx },
      { tradeName: rx },
      { tradeNameEn: rx },
      { barcode: rx },
      { manufacturer: rx },
      { registrationNumber: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  if (!lowStock) {
    const [items, total] = await Promise.all([
      Item.find(filter).sort({ [sortBy]: sortDirection }).skip(skip).limit(limit),
      Item.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        items: items.map(buildItemPayload),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNext: skip + items.length < total,
          hasPrev: page > 1,
        },
      },
    });
  }

  // lowStock = true: Ù†Ø­Ø³Ø¨ Ø¥Ø¬Ù…Ø§Ù„ÙŠ Stock Ù„ÙƒÙ„ ØµÙ†Ù Ù…Ø·Ø§Ø¨Ù‚.
  const matchingItems = await Item.find(filter).select('_id reorderLevel');

  const totals = await Stock.aggregate([
    { $match: { item: { $in: matchingItems.map((i) => i._id) } } },
    { $group: { _id: '$item', totalQty: { $sum: '$quantity' } } },
  ]);

  const totalByItem = new Map(totals.map((t) => [String(t._id), t.totalQty]));

  const lowStockIds = matchingItems
    .filter((item) => {
      const totalQty = totalByItem.get(String(item._id)) || 0;
      return totalQty <= (item.reorderLevel || 0);
    })
    .map((i) => i._id);

  const [items, total] = await Promise.all([
    Item.find({ _id: { $in: lowStockIds } })
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(limit),
    Promise.resolve(lowStockIds.length),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      items: items.map(buildItemPayload),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNext: skip + items.length < total,
        hasPrev: page > 1,
      },
    },
  });
});

export const getItem = asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id);
  if (!item) throw new AppError('Ø§Ù„ØµÙ†Ù ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯.', 404, 'ITEM_NOT_FOUND');
  return res.status(200).json({ success: true, data: buildItemPayload(item) });
});

export const getItemByBarcode = asyncHandler(async (req, res) => {
  const { barcode } = req.params;
  const item = await Item.findOne({ barcode, isActive: true });
  if (!item) throw new AppError('Ù„Ø§ ÙŠÙˆØ¬Ø¯ ØµÙ†Ù Ø¨Ù‡Ø°Ø§ Ø§Ù„Ø¨Ø§Ø±ÙƒÙˆØ¯.', 404, 'ITEM_NOT_FOUND');
  return res.status(200).json({ success: true, data: buildItemPayload(item) });
});

// ============================================================
// 2) Ø§Ù„Ø¥Ù†Ø´Ø§Ø¡
// ============================================================

export const createItem = asyncHandler(async (req, res) => {
  const data = req.body;

  await ensureCategoryExists(data.category);
  await ensureWarehouseExists(data.warehouse);
  await ensureBarcodeUnique(data.barcode);

  const item = await Item.create({
    scientificName: data.scientificName,
    tradeName: data.tradeName,
    tradeNameEn: data.tradeNameEn || '',
    manufacturer: data.manufacturer || '',
    originCountry: data.originCountry || '',
    category: data.category,
    barcode: data.barcode || undefined,
    registrationNumber: data.registrationNumber || '',
    dosageForm: data.dosageForm || '',
    strength: data.strength || '',
    units: sanitizeUnitBarcodes(data.units),   // âœ… Ø¥ØµÙ„Ø§Ø­ 409
    supportedUnits: data.supportedUnits || [],
    defaultSaleUnit: data.defaultSaleUnit || '',
    reorderLevel: data.reorderLevel || 0,
    warehouse: data.warehouse || null,
    prescriptionRequired: Boolean(data.prescriptionRequired),
    storageConditions: data.storageConditions || '',
    notes: data.notes || '',
    minMarginPercent: data.minMarginPercent ?? null,   // âœ… Phase 2.5
    maxDiscountPercent: data.maxDiscountPercent ?? null, // âœ… Phase 2.5
    isActive: true,
    createdBy: req.user._id,
  });

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.CREATE,
    resource: 'Item',
    resourceId: item._id,
    description: `Ø¥Ù†Ø´Ø§Ø¡ ØµÙ†Ù: ${item.tradeName} (${item.scientificName})`,
    success: true,
    meta: {
      after: {
        tradeName: item.tradeName,
        scientificName: item.scientificName,
        category: item.category,
        barcode: item.barcode,
      },
    },
  });

  return res.status(201).json({ success: true, data: buildItemPayload(item) });
});

// ============================================================
// 3) Ø§Ù„ØªØ¹Ø¯ÙŠÙ„
// ============================================================

export const updateItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updates = req.body;

  const item = await Item.findById(id);
  if (!item) throw new AppError('Ø§Ù„ØµÙ†Ù ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯.', 404, 'ITEM_NOT_FOUND');

  const before = {
    tradeName: item.tradeName,
    scientificName: item.scientificName,
    category: item.category,
    barcode: item.barcode,
    isActive: item.isActive,
  };

  if (updates.category && updates.category !== item.category) {
    await ensureCategoryExists(updates.category);
  }
  if (updates.warehouse !== undefined) {
    await ensureWarehouseExists(updates.warehouse || null);
  }
  if (updates.barcode !== undefined && updates.barcode !== item.barcode) {
    await ensureBarcodeUnique(updates.barcode || null, item._id);
  }

  const allowedFields = [
    'scientificName', 'tradeName', 'tradeNameEn', 'manufacturer', 'originCountry',
    'category', 'barcode', 'registrationNumber', 'dosageForm', 'strength',
    'units', 'supportedUnits', 'defaultSaleUnit', 'reorderLevel', 'warehouse',
    'prescriptionRequired', 'storageConditions', 'notes', 'isActive',
    'minMarginPercent', 'maxDiscountPercent',   // âœ… Phase 2.5
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      if (field === 'barcode' && updates[field] === '') {
        item[field] = undefined;
      } else if (field === 'warehouse' && updates[field] === '') {
        item[field] = null;
      } else if (field === 'units') {
        item[field] = sanitizeUnitBarcodes(updates[field]);   // âœ… Ø¥ØµÙ„Ø§Ø­ 409
      } else {
        item[field] = updates[field];
      }
    }
  }

  await item.save();

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Item',
    resourceId: item._id,
    description: `ØªØ¹Ø¯ÙŠÙ„ ØµÙ†Ù: ${item.tradeName}`,
    success: true,
    meta: {
      before,
      after: {
        tradeName: item.tradeName,
        scientificName: item.scientificName,
        category: item.category,
        barcode: item.barcode,
        isActive: item.isActive,
      },
    },
  });

  return res.status(200).json({ success: true, data: buildItemPayload(item) });
});

// ============================================================
// 4) Ø§Ù„Ø­Ø°Ù (Soft Delete)
// ============================================================

export const deleteItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const item = await Item.findById(id);
  if (!item) throw new AppError('Ø§Ù„ØµÙ†Ù ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯.', 404, 'ITEM_NOT_FOUND');

  if (!item.isActive) {
    return res.status(200).json({
      success: true,
      data: { message: 'Ø§Ù„ØµÙ†Ù Ù…Ø¹Ø·Ù‘Ù„ Ø¨Ø§Ù„ÙØ¹Ù„.' },
    });
  }

  const stockCount = await Stock.countDocuments({
    item: item._id,
    quantity: { $gt: 0 },
  });
  if (stockCount > 0) {
    throw new AppError(
    `لا يمكن تعطيل الصنف — يوجد رصيد في ${stockCount} دفعة.`,
      'ITEM_HAS_STOCK'
    );
  }

  item.isActive = false;
  await item.save();

  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.DELETE,
    resource: 'Item',
    resourceId: item._id,
    description: `ØªØ¹Ø·ÙŠÙ„ ØµÙ†Ù: ${item.tradeName}`,
    success: true,
    meta: {
      before: { tradeName: item.tradeName, isActive: true },
      after: { isActive: false },
    },
  });

  return res.status(200).json({
    success: true,
    data: { message: 'ØªÙ… ØªØ¹Ø·ÙŠÙ„ Ø§Ù„ØµÙ†Ù.' },
  });
});

// ============================================================
// 5) Ø¥Ø¶Ø§ÙØ© ÙƒÙ…ÙŠØ© Ù„ØµÙ†Ù (Ø¥Ù†Ø´Ø§Ø¡ Ø¯ÙØ¹Ø© Ø¬Ø¯ÙŠØ¯Ø©)
// ============================================================

export const addStockToItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { quantity, unitCost, expiryDate, productionDate, supplierId } = req.body;

  const item = await Item.findById(id);
  if (!item) throw new AppError('Ø§Ù„ØµÙ†Ù ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯.', 404, 'ITEM_NOT_FOUND');

  // 1. ØªÙˆÙ„ÙŠØ¯ Ø±Ù‚Ù… Ø¯ÙØ¹Ø© ØªÙ„Ù‚Ø§Ø¦ÙŠ ÙØ±ÙŠØ¯
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  const batchNumber = `BATCH-MANUAL-${dateStr}-${random}`;

  // 2. Ø§Ø®ØªÙŠØ§Ø± Ø§Ù„Ù…Ø®Ø²Ù† (Ø§Ù„Ø§ÙØªØ±Ø§Ø¶ÙŠ Ø¥Ù† Ù„Ù… ÙŠØ­Ø¯Ø¯)
  let warehouseId = item.warehouse;
  if (!warehouseId) {
    const defaultWarehouse = await Warehouse.findOne({ isDefault: true, isActive: true }).lean();
    warehouseId = defaultWarehouse ? defaultWarehouse._id : null;
  }

  // 3. Ø¥Ù†Ø´Ø§Ø¡ Ø³Ø¬Ù„ Ø§Ù„Ù…Ø®Ø²ÙˆÙ† (Stock)
  const newStock = await Stock.create({
    item: item._id,
    batch: batchNumber,
    warehouse: warehouseId,
    quantity: Number(quantity),
    unitCost: Number(unitCost),
    unitPrice: Number(unitCost) * 1.2, // Ø³Ø¹Ø± Ø¨ÙŠØ¹ Ø§ÙØªØ±Ø§Ø¶ÙŠ Ù…Ø¨Ø¯Ø¦ÙŠ (Ù‡Ø§Ù…Ø´ 20%)
    expiry: new Date(expiryDate),
    productionDate: productionDate ? new Date(productionDate) : null,
    supplier: supplierId || null,
    createdBy: req.user._id,
    notes: 'Ø¥Ø¶Ø§ÙØ© ÙƒÙ…ÙŠØ© ÙŠØ¯ÙˆÙŠØ© (Manual Stock Addition)',
    lastReceivedAt: new Date(),
  });

  // 4. Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù‚ÙŠØ¯ Ø§Ù„Ù…Ø­Ø§Ø³Ø¨ÙŠ
  try {
    const totalCost = Number(quantity) * Number(unitCost);
    
    await accountingService.createEntry({
      entryType: 'STOCK_ADJUSTMENT',
      entryDate: new Date(),
      description: `Ø¥Ø¶Ø§ÙØ© ÙƒÙ…ÙŠØ© ÙŠØ¯ÙˆÙŠØ© Ù„Ù„ØµÙ†Ù ${item.tradeName} - Ø¯ÙØ¹Ø© ${batchNumber}`,
      lines: [
        {
          accountCode: accountingService.ACCOUNT_CODES.INVENTORY, // Ù…Ø¯ÙŠÙ†: Ø§Ù„Ù…Ø®Ø²ÙˆÙ†
          accountName: 'Ø§Ù„Ù…Ø®Ø²ÙˆÙ†',
          debit: totalCost,
          credit: 0,
          description: 'Ø¥Ø¯Ø®Ø§Ù„ Ù…Ø®Ø²ÙˆÙ† ÙŠØ¯ÙˆÙŠ',
        },
        {
          accountCode: accountingService.ACCOUNT_CODES.OPENING_EQUITY, // Ø¯Ø§Ø¦Ù†: Ø­Ù‚ÙˆÙ‚ Ù…Ù„ÙƒÙŠØ© / ØªØ³ÙˆÙŠØ©
          accountName: 'ØªØ³ÙˆÙŠØ§Øª Ø§Ù„Ù…Ø®Ø²ÙˆÙ†',
          debit: 0,
          credit: totalCost,
          description: 'Ù‚ÙŠØ¯ Ø¥Ø¶Ø§ÙØ© ÙƒÙ…ÙŠØ©',
        }
      ],
      sourceType: 'Stock',
      sourceId: newStock._id,
      user: req.user,
    });
  } catch (err) {
    console.error('âŒ ÙØ´Ù„ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ù‚ÙŠØ¯ Ø§Ù„Ù…Ø­Ø§Ø³Ø¨ÙŠ:', err.message);
  }

  // 5. ØªØ³Ø¬ÙŠÙ„ ÙÙŠ Ø³Ø¬Ù„ Ø§Ù„ØªØ¯Ù‚ÙŠÙ‚ (Audit Log)
  await logAuditEvent({
    req,
    action: AUDIT_ACTIONS.UPDATE,
    resource: 'Item',
    resourceId: item._id,
    description: `Ø¥Ø¶Ø§ÙØ© ÙƒÙ…ÙŠØ© ${quantity} Ù„Ù„ØµÙ†Ù ${item.tradeName} (Ø¯ÙØ¹Ø© ${batchNumber})`,
    success: true,
    meta: { batch: batchNumber, quantity, unitCost },
  });

  return res.status(201).json({
    success: true,
    message: 'ØªÙ…Øª Ø¥Ø¶Ø§ÙØ© Ø§Ù„ÙƒÙ…ÙŠØ© Ø¨Ù†Ø¬Ø§Ø­',
    data: { stock: newStock, itemId: item._id },
  });
});

// ✅ حذف صنف نهائياً (Hard Delete) مع ضوابط أمان
export const deleteItemPermanently = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const item = await Item.findById(id);

  if (!item) {
    return res.status(404).json({ success: false, message: 'الصنف غير موجود.' });
  }

  // 1) التحقق من الدفعات التي بها رصيد فعلي (> 0)
  const activeStockCount = await Stock.countDocuments({
    item: item._id,
    quantity: { $gt: 0 },
  });

  if (activeStockCount > 0) {
    return res.status(400).json({
      success: false,
      message: `لا يمكن حذف الصنف "${item.tradeName}" نهائياً لأنه مرتبط بـ ${activeStockCount} دفعة بها رصيد في المخزون. يجب تصفية هذه الدفعات أولاً.`,
    });
  }

  // 2) حذف الدفعات الفارغة (اليتيمة) تلقائياً
  const deleteResult = await Stock.deleteMany({
    item: item._id,
    quantity: { $lte: 0 },
  });

  // 3) حذف الصنف نفسه
  await Item.findByIdAndDelete(id);

  // 4) تسجيل في سجل التدقيق (اختياري، إذا كان AuditLog مستخدماً)
  try {
    await AuditLog.create({
      action: 'ITEM_DELETE_PERMANENT',
      userId: req.user._id,
      details: {
        itemId: id,
        tradeName: item.tradeName,
        deletedStocksCount: deleteResult.deletedCount,
      },
    });
  } catch (e) {
    console.error('Failed to log audit:', e);
  }

  res.status(200).json({
    success: true,
    message: `تم حذف الصنف "${item.tradeName}" نهائياً، وتم تنظيف ${deleteResult.deletedCount} دفعة فارغة.`,
  });
});

// ============================================================
// ✅ v25.3: Lookup Items — قائمة مبسّطة للفلاتر
// ============================================================

/**
 * GET /api/items/lookup
 * قائمة مبسّطة بالأصناف (id + tradeName + scientificName + barcode).
 * للفلاتر والقوائم المنسدلة — بدون pagination.
 *
 * @type {import('express').RequestHandler}
 */
export const lookupItems = asyncHandler(async (req, res) => {
  const { search, isActive, limit = 1000 } = req.validatedQuery || req.query;

  const filter = {};
  if (typeof isActive === 'boolean') filter.isActive = isActive;

  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { tradeName: rx },
      { scientificName: rx },
      { barcode: rx },
    ];
  }

  const items = await Item.find(filter)
    .select('_id tradeName scientificName barcode isActive')
    .sort({ tradeName: 1 })
    .limit(Number(limit))
    .lean();

  return res.status(200).json({
    success: true,
    data: {
      items: items.map((it) => ({
        id: it._id,
        tradeName: it.tradeName,
        scientificName: it.scientificName,
        barcode: it.barcode || '',
        isActive: Boolean(it.isActive),
      })),
      total: items.length,
    },
  });
});

export default {
  listItems,
  lookupItems,
  getItem,
  getItemByBarcode,
  createItem,
  updateItem,
  deleteItem,
  deleteItemPermanently,
  addStockToItem,
};
