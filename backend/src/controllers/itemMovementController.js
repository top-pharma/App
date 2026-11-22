/**
 * @file itemMovementController.js
 * @description
 * تقرير حركة صنف (batch-level traceability) — #5.
 *
 * ✅ جديد (2026-11-18).
 *
 * - GET /api/reports/item-movement/:itemId?format=json|pdf|xlsx
 * - يعرض كل حركات الصنف (in: purchase, out: invoice, adjustment, return)
 * - لكل حركة: batch, quantity, date, reference, counterparty (صيدلية/مورد)
 * - تجميع حسب batch (groupItemMovementsByBatch)
 * - يدعم فلتر: from/to, batch, type (in/out/adjustment)
 * - زر "بدء استعادة" — يُرجع قائمة الصيدليات (من Invoice.items)
 */

import mongoose from 'mongoose';

import Item from '../models/Item.js';
import Invoice, { INVOICE_STATUSES } from '../models/Invoice.js';
import CustomerReturn from '../models/CustomerReturn.js';
import PurchaseReceipt from '../models/PurchaseReceipt.js';

import exportService from '../services/exportService.js';
import {
  formatItemMovementRow,
  groupItemMovementsByBatch,
  makeExportMeta,
  round2,
} from '../services/reportService.js';

import { AppError } from '../middlewares/errorMiddleware.js';
import { logger } from '../utils/logger.js';

const { exportToExcel, exportToPdf } = exportService;

/* ─────────────────────────────────────────────────────────────
 * 1) Helper
 * ───────────────────────────────────────────────────────────── */

async function respond({ req, res, title, columns, rows, meta, summaryRows = [], jsonData }) {
  const format = req.query.format;
  if (!format) return res.status(200).json({ success: true, data: jsonData });

  try {
    if (format === 'pdf') {
      const buffer = await exportToPdf({ title, columns, rows, meta, summaryRows, watermark: 'TOP PHARMA' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(title)}.pdf"`);
      return res.send(buffer);
    }
    const buffer = await exportToExcel({ title, columns, rows, meta, summaryRows });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(title)}.xlsx"`);
    return res.send(buffer);
  } catch (err) {
    logger.error(`[itemMovement] فشل تصدير ${title}: ${err.message}`);
    throw err;
  }
}

/* ─────────────────────────────────────────────────────────────
 * 2) GET /api/reports/item-movement/:itemId
 * ───────────────────────────────────────────────────────────── */

export async function getItemMovementReport(req, res, next) {
  try {
    const { itemId } = req.params;
    const { from, to, batch, type } = req.query;

    const item = await Item.findById(itemId).lean();
    if (!item) throw new AppError('الصنف غير موجود.', 404, 'ITEM_NOT_FOUND');

    const fromDate = from ? new Date(from) : new Date(0);
    const toDate = to ? new Date(to) : new Date();

    const movements = [];

    // ─── 1) IN: PurchaseReceipt (استلام من المورد) ───
    if (!type || type === 'in') {
      const receiptFilter = {
        'items.item': item._id,
        status: 'received',
        receiptDate: { $gte: fromDate, $lte: toDate },
      };
      if (batch) receiptFilter['items.batch'] = String(batch).toUpperCase();

      const receipts = await PurchaseReceipt.find(receiptFilter)
        .populate('supplier', 'name')
        .populate('receivedBy', 'name')
        .lean();

      for (const r of receipts) {
        for (const it of r.items) {
          if (String(it.item) !== String(item._id)) continue;
          if (batch && String(it.batch).toUpperCase() !== String(batch).toUpperCase()) continue;
          movements.push(formatItemMovementRow({
            date: r.receiptDate,
            type: 'in',
            referenceNumber: r.receiptNumber,
            referenceType: 'PurchaseReceipt',
            batch: it.batch,
            quantity: it.quantity,
            unitCost: it.unitCost,
            unitPrice: it.unitPrice,
            counterparty: r.supplier?.name || '',
            counterpartyType: 'supplier',
            user: r.receivedBy?.name || '',
            notes: r.notes || '',
          }));
        }
      }
    }

    // ─── 2) OUT: Invoice (بيع لصيدلية) ───
    if (!type || type === 'out') {
      const invoiceFilter = {
        'items.item': item._id,
        status: { $nin: [INVOICE_STATUSES.DRAFT, INVOICE_STATUSES.CANCELLED] },
        invoiceDate: { $gte: fromDate, $lte: toDate },
      };
      if (batch) invoiceFilter['items.batch'] = String(batch).toUpperCase();

      const invoices = await Invoice.find(invoiceFilter)
        .populate('pharmacy', 'name')
        .populate('salesRep', 'name')
        .lean();

      for (const inv of invoices) {
        for (const it of inv.items) {
          if (String(it.item) !== String(item._id)) continue;
          if (batch && String(it.batch).toUpperCase() !== String(batch).toUpperCase()) continue;
          movements.push(formatItemMovementRow({
            date: inv.invoiceDate,
            type: 'out',
            referenceNumber: inv.invoiceNumber,
            referenceType: 'Invoice',
            batch: it.batch,
            quantity: it.quantity,
            unitCost: it.unitCost,
            unitPrice: it.unitPrice,
            counterparty: inv.pharmacy?.name || '',
            counterpartyType: 'pharmacy',
            user: inv.salesRep?.name || '',
            notes: '',
          }));
        }
      }
    }

    // ─── 3) IN: CustomerReturn (مرتجع عميل) ───
    if (!type || type === 'in') {
      const returnFilter = {
        'items.item': item._id,
        status: 'confirmed',
        returnDate: { $gte: fromDate, $lte: toDate },
      };
      if (batch) returnFilter['items.batch'] = String(batch).toUpperCase();

      const returns = await CustomerReturn.find(returnFilter)
        .populate('pharmacy', 'name')
        .lean();

      for (const r of returns) {
        for (const it of r.items) {
          if (String(it.item) !== String(item._id)) continue;
          if (batch && String(it.batch).toUpperCase() !== String(batch).toUpperCase()) continue;
          movements.push(formatItemMovementRow({
            date: r.returnDate,
            type: 'in',
            referenceNumber: r.returnNumber,
            referenceType: 'CustomerReturn',
            batch: it.batch,
            quantity: it.quantity,
            unitCost: 0,
            unitPrice: it.unitPrice,
            counterparty: r.pharmacy?.name || '',
            counterpartyType: 'pharmacy',
            user: '',
            notes: `مرتجع: ${r.settlementType || ''}`,
          }));
        }
      }
    }

    // ترتيب حسب التاريخ (الأحدث أولاً)
    movements.sort((a, b) => new Date(b.date) - new Date(a.date));

    // تجميع حسب batch
    const byBatch = groupItemMovementsByBatch(movements);

    // حساب المستهلك لكل batch (اختياري)
    const batchesSummary = byBatch.map((b) => ({
      batch: b.batch,
      movementsCount: b.movements.length,
      totalIn: round2(b.totalIn),
      totalOut: round2(b.totalOut),
      net: round2(b.net),
    }));

    // ⚠️ #5: "من استلم batch X" — قائمة الصيدليات التي استلمت
    const pharmaciesReceived = {};
    for (const m of movements) {
      if (m.type === 'out' && m.counterpartyType === 'pharmacy') {
        if (!pharmaciesReceived[m.batch]) pharmaciesReceived[m.batch] = new Set();
        pharmaciesReceived[m.batch].add(m.counterparty);
      }
    }
    const batchPharmacies = Object.entries(pharmaciesReceived).map(([b, set]) => ({
      batch: b,
      pharmacies: Array.from(set),
    }));

    const meta = makeExportMeta({
      title: `حركة الصنف: ${item.tradeName}`,
      from: fromDate,
      to: toDate,
    });

    const columns = [
      'التاريخ',
      'النوع',
      'المرجع',
      'الدفعة',
      'الكمية',
      'التكلفة',
      'السعر',
      'الطرف الآخر',
      'المستخدم',
    ];

    const rowsForExport = movements.map((m) => [
      m.dateLabel,
      m.typeLabel,
      m.referenceNumber,
      m.batch,
      m.quantityLabel,
      m.unitCost,
      m.unitPrice,
      m.counterparty,
      m.user,
    ]);

    return respond({
      req,
      res,
      title: `حركة الصنف: ${item.tradeName}`,
      columns,
      rows: rowsForExport,
      meta,
      summaryRows: [
        ['', '', '', 'إجمالي الحركات', movements.length, '', '', '', ''],
      ],
      jsonData: {
        item: {
          id: item._id,
          tradeName: item.tradeName,
          scientificName: item.scientificName,
          barcode: item.barcode,
        },
        period: { from: fromDate, to: toDate },
        filters: { batch, type },
        movements,
        byBatch: batchesSummary,
        batchPharmacies, // ⚠️ #5: للاستعادة
        totals: {
          movementsCount: movements.length,
          batchesCount: batchesSummary.length,
          totalIn: round2(batchesSummary.reduce((s, b) => s + b.totalIn, 0)),
          totalOut: round2(batchesSummary.reduce((s, b) => s + b.totalOut, 0)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export default { getItemMovementReport };