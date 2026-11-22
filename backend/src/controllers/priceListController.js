/**
 * @file priceListController.js
 * @description
 * تقرير قائمة أسعار الأصناف — #1.
 *
 * ✅ جديد (2026-11-18).
 *
 * - GET /api/reports/price-list?format=json|pdf|xlsx
 * - يدعم: تصنيف، مورد، بحث، نشط فقط
 * - إخفاء التكلفة (baseCost) — لأن التقرير للمندوب/العميل
 * - تاريخ إصدار في الترويسة
 */

import Item from '../models/Item.js';
import exportService from '../services/exportService.js';
import { formatPriceListRows, makeExportMeta, round2, ITEM_CATEGORY_LABELS } from '../services/reportService.js';
import { AppError } from '../middlewares/errorMiddleware.js';
import { logger } from '../utils/logger.js';

const { exportToExcel, exportToPdf } = exportService;

/* ─────────────────────────────────────────────────────────────
 * 1) Helper
 * ───────────────────────────────────────────────────────────── */

async function respond({ req, res, title, columns, rows, meta, summaryRows = [], jsonData }) {
  const format = req.query.format;

  if (!format) {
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
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(title)}.pdf"`);
      return res.send(buffer);
    }

    const buffer = await exportToExcel({ title, columns, rows, meta, summaryRows });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(title)}.xlsx"`);
    return res.send(buffer);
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
      isActive = 'true',
    } = req.query;

    const filter = {};
    if (category) filter.category = category;
    if (manufacturer) filter.manufacturer = { $regex: manufacturer, $options: 'i' };
    if (isActive === 'true') filter.isActive = true;
    else if (isActive === 'false') filter.isActive = false;

    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { tradeName: rx },
        { tradeNameEn: rx },
        { scientificName: rx },
        { barcode: rx },
      ];
    }

    const items = await Item.find(filter)
      .sort({ category: 1, tradeName: 1 })
      .lean();

    const lines = formatPriceListRows(items);

    const totals = {
      itemsCount: lines.length,
      categoriesCount: new Set(lines.map((l) => l.category)).size,
    };

    const meta = makeExportMeta({
      title: 'قائمة أسعار الأصناف',
    });

    // ⚠️ #1: التكلفة مخفية — التقرير للمندوب/العميل
    const columns = [
      'الصنف',
      'الاسم العلمي',
      'التصنيف',
      'الشركة',
      'التركيز',
      'الوحدة الأساسية',
      'السعر (SDG)',
    ];

    const rowsForExport = lines.map((l) => [
      l.tradeName,
      l.scientificName,
      l.categoryLabel,
      l.manufacturer,
      l.strength,
      l.units?.base?.name || '',
      l.basePrice,
    ]);

    return respond({
      req,
      res,
      title: 'قائمة أسعار الأصناف',
      columns,
      rows: rowsForExport,
      meta,
      summaryRows: [
        ['', '', '', '', '', 'عدد الأصناف', totals.itemsCount],
      ],
      jsonData: {
        lines,
        totals,
        generatedAt: new Date(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export default { getPriceListReport };