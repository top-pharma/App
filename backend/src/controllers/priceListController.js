/**
 * @file priceListController.js
 * @description
 * تقرير قائمة أسعار الأصناف — #1.
 *
 * ✅ جديد (2026-11-18).
 * ✅ v10.22 (2026-11-22) — فلاتر احترافية:
 *   - hideTest / hideZeroPrice / hideUnsold / hideNoStock
 *   - includeCost / showPackaging / showSmallest
 *   - totals محسّنة (avgBasePrice, itemsWithZeroPrice)
 *
 * - GET /api/reports/price-list?format=json|pdf|xlsx
 * - يدعم: تصنيف، شركة مصنعة، بحث، نشط فقط
 * - التكلفة مخفية افتراضياً (للمندوب/العميل)
 * - تاريخ إصدار في الترويسة
 */

import Item from '../models/Item.js';
import Invoice from '../models/Invoice.js';
import Stock from '../models/Stock.js';
import exportService from '../services/exportService.js';
import {
  formatPriceListRows,
  makeExportMeta,
  round2,
  ITEM_CATEGORY_LABELS,
} from '../services/reportService.js';
import { AppError } from '../middlewares/errorMiddleware.js';
import { logger } from '../utils/logger.js';

const { exportToExcel, exportToPdf } = exportService;

/* ─────────────────────────────────────────────────────────────
 * 1) Helpers
 * ───────────────────────────────────────────────────────────── */

function parseBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') return defaultValue;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return defaultValue;
}

function buildDynamicColumns({ includeCost, showPackaging, showSmallest }) {
  const cols = [
    'الصنف',
    'الاسم العلمي',
    'التصنيف',
    'الشركة',
    'التركيز',
    'الوحدة الأساسية',
    'السعر (SDG)',
  ];

  if (showPackaging) {
    cols.push('سعر العلبة (SDG)');
  }
  if (showSmallest) {
    cols.push('سعر أصغر وحدة (SDG)');
  }
  if (includeCost) {
    cols.push('التكلفة (SDG)');
  }

  return cols;
}

function buildDynamicRow(line, { includeCost, showPackaging, showSmallest }) {
  const row = [
    line.tradeName,
    line.scientificName,
    line.categoryLabel,
    line.manufacturer,
    line.strength,
    line.units?.base?.name || '',
    line.basePrice,
  ];

  if (showPackaging) {
    row.push(line.packagingPrice ?? '—');
  }
  if (showSmallest) {
    row.push(line.smallestPrice ?? '—');
  }
  if (includeCost) {
    row.push(line.baseCost ?? '—');
  }

  return row;
}

async function respond({ req, res, title, columns, rows, meta, summaryRows = [], jsonData }) {
  const format = req.query.format;

  if (!format || format === 'json') {
    return res.status(200).json({ success: true, data: jsonData });
  }

  try {
    if (format === 'pdf') {
      const buffer = await exportToPdf({
        title,
        columns,
        rows,
        meta,
        summaryRows,
        watermark: 'TOP PHARMA',
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(title)}.pdf"`
      );
      return res.send(buffer);
    }

    if (format === 'xlsx' || format === 'excel') {
      const buffer = await exportToExcel({ title, columns, rows, meta, summaryRows });
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(title)}.xlsx"`
      );
      return res.send(buffer);
    }

    throw new AppError(
      `صيغة التصدير غير مدعومة: ${format}. استخدم json|pdf|xlsx.`,
      400,
      'UNSUPPORTED_FORMAT'
    );
  } catch (err) {
    logger.error(`[priceList] فشل تصدير ${title}: ${err.message}`);
    throw err;
  }
}

/* ─────────────────────────────────────────────────────────────
 * 2) GET /api/reports/price-list
 * ───────────────────────────────────────────────────────────── */

export async function getPriceListReport(req, res, next) {
  try {
    const {
      category,
      manufacturer,
      search,
      isActive,
      sortBy,
    } = req.query;

    // ✅ خيارات الفلترة المتقدمة (كلها off by default)
    const hideTest = parseBool(req.query.hideTest, false);
    const hideZeroPrice = parseBool(req.query.hideZeroPrice, false);
    const hideUnsold = parseBool(req.query.hideUnsold, false);
    const hideNoStock = parseBool(req.query.hideNoStock, false);
    const includeCost = parseBool(req.query.includeCost, false);
    const showPackaging = parseBool(req.query.showPackaging, false);
    const showSmallest = parseBool(req.query.showSmallest, false);

    // ── بناء الفلتر الأساسي ──
    const filter = {};

    if (category) filter.category = category;

    if (manufacturer) {
      const rx = new RegExp(
        String(manufacturer).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      );
      filter.manufacturer = rx;
    }

    // isActive: 'true' | 'false' | undefined (الكل)
    if (isActive === 'true') filter.isActive = true;
    else if (isActive === 'false') filter.isActive = false;

    // بحث عام
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { tradeName: rx },
        { tradeNameEn: rx },
        { scientificName: rx },
        { barcode: rx },
      ];
    }

    // ✅ hideTest: استبعاد بيانات seed (barcode يبدأ بـ ITM00)
    if (hideTest) {
      const testRx = /^ITM00/;
      // إذا كان هناك barcode موجود، نستبعده
      filter.barcode = { $not: testRx };
    }

    // ✅ hideZeroPrice: استبعاد الأصناف بسعر صفر
    if (hideZeroPrice) {
      filter['units.base.price'] = { $gt: 0 };
    }

    // ✅ hideUnsold: استبعاد ما لم يُبع (لا يوجد في أي فاتورة non-draft/cancelled)
    if (hideUnsold) {
      const soldIds = await Invoice.distinct('items.item', {
        status: { $nin: ['draft', 'cancelled'] },
      });
      // نجمع مع أي فلتر _id موجود
      if (filter._id?.$in) {
        const set = new Set(soldIds.map((x) => String(x)));
        filter._id = { $in: filter._id.$in.filter((x) => set.has(String(x))) };
      } else {
        filter._id = { $in: soldIds };
      }
    }

    // ✅ hideNoStock: استبعاد ما لا مخزون صالح له
    if (hideNoStock) {
      const now = new Date();
      const stockedIds = await Stock.distinct('item', {
        quantity: { $gt: 0 },
        isQuarantined: false,
        expiry: { $gt: now },
      });
      if (filter._id?.$in) {
        const set = new Set(stockedIds.map((x) => String(x)));
        filter._id = { $in: filter._id.$in.filter((x) => set.has(String(x))) };
      } else {
        filter._id = { $in: stockedIds };
      }
    }

    // ── جلب البيانات ──
    // ✅ الترتيب الافتراضي: حسب الشركة ثم اسم الصنف (أبجدياً)
    let sortOption = { manufacturer: 1, tradeName: 1 };
    
    // إذا اختار المستخدم ترتيباً آخر من الواجهة
    if (sortBy === 'category') {
      sortOption = { category: 1, tradeName: 1 };
    } else if (sortBy === 'tradeName') {
      sortOption = { tradeName: 1 };
    }

    const items = await Item.find(filter)
      .collation({ locale: 'ar', strength: 1 }) // ✅ يتجاهل حالة الأحرف (A = a)
      .sort(sortOption)
      .lean();

    const lines = formatPriceListRows(items);

    // ── إحصاءات محسّنة ──
    const totalPrice = lines.reduce((acc, l) => acc + (Number(l.basePrice) || 0), 0);
    const avgBasePrice = lines.length > 0 ? round2(totalPrice / lines.length) : 0;
    const itemsWithZeroPrice = lines.filter(
      (l) => !Number(l.basePrice) || Number(l.basePrice) <= 0
    ).length;

    const totals = {
      itemsCount: lines.length,
      categoriesCount: new Set(lines.map((l) => l.category).filter(Boolean)).size,
      manufacturersCount: new Set(lines.map((l) => l.manufacturer).filter(Boolean)).size,
      avgBasePrice,
      itemsWithZeroPrice,
    };

    const meta = makeExportMeta({ title: 'قائمة أسعار الأصناف' });

    const columns = buildDynamicColumns({ includeCost, showPackaging, showSmallest });

    const rowsForExport = lines.map((l) =>
      buildDynamicRow(l, { includeCost, showPackaging, showSmallest })
    );

    // ── summary rows (في التصدير) ──
    const summaryRows = [
      ['', '', '', '', '', 'عدد الأصناف', totals.itemsCount],
      ['', '', '', '', '', 'متوسط السعر', avgBasePrice],
    ];

    const appliedFilters = {
      category: category || null,
      manufacturer: manufacturer || null,
      search: search || null,
      isActive: isActive ?? null,
      hideTest,
      hideZeroPrice,
      hideUnsold,
      hideNoStock,
      includeCost,
      showPackaging,
      showSmallest,
    };

    return respond({
      req,
      res,
      title: 'قائمة أسعار الأصناف',
      columns,
      rows: rowsForExport,
      meta,
      summaryRows,
      jsonData: {
        lines,
        totals,
        filters: appliedFilters,
        generatedAt: new Date(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export default { getPriceListReport };