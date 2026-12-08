// /**
//  * @file InvoicePrint.jsx
//  * @description معاينة وطباعة الفاتورة على A4 مع توزيع ديناميكي للأصناف متعدد الصفحات.
//  *
//  * الإصدار الجديد:
//  * - لا يعتمد على عدد ثابت للأصناف في الصفحة.
//  * - يقيس ارتفاع الصفوف بعد تحميل الصور والخطوط ثم يوزعها على صفحات A4.
//  * - يكرر رأس الشركة ورؤوس أعمدة جدول الأصناف في كل صفحة.
//  * - يعرض بيانات العميل في الصفحة الأولى فقط لتوفير المساحة.
//  * - يعرض الإجماليات والشروط وQR وبيانات الشركة في الصفحة الأخيرة فقط.
//  * - يحسب ترقيم الصفحات بعد إنشاء الصفحات فعلياً.
//  * - ينتظر تحميل الصور والخطوط قبل القياس والطباعة.
//  * - يهرب النصوص القادمة من قاعدة البيانات قبل إدخالها إلى HTML.
//  */

// import { useEffect, useMemo, useState } from 'react';
// import { Printer, X } from 'lucide-react';
// import Button from '../UI/Button.jsx';
// import { formatCurrency, formatDate } from '../../utils/formatters.js';
// import * as cashTransactionsAPI from '../../api/cashTransactionsAPI.js';

// const COMPANY_NAME = 'شركة توب فارما التجارية لتوزيع الأدوية';
// const FALLBACK_QR = '/icons/bankak_qr.png';
// const FALLBACK_LOGO = '/logo.png';
// const FALLBACK_TERMS =
//   'لا تُقبل رد البضاعة بعد أسبوع من تاريخ استلام الفاتورة.\nأي تحويل لحساب غير حساب الشركة غير معتمد.';

// const A4 = {
//   widthMm: 210,
//   heightMm: 297,
//   horizontalPaddingMm: 10,
//   topPaddingMm: 10,
//   bottomPaddingMm: 12,
//   pageNumberHeightMm: 5,
//   headerGapMm: 3,
//   metaGapMm: 3,
//   footerGapMm: 3,
// };

// function clampNumber(value, fallback, min, max) {
//   const parsed = Number(value);
//   if (!Number.isFinite(parsed)) return fallback;
//   return Math.min(max, Math.max(min, parsed));
// }

// function escapeHtml(value) {
//   return String(value ?? '')
//     .replace(/&/g, '&amp;')
//     .replace(/</g, '&lt;')
//     .replace(/>/g, '&gt;')
//     .replace(/"/g, '&quot;')
//     .replace(/'/g, '&#39;');
// }

// function textOrDash(value) {
//   return escapeHtml(value === null || value === undefined || value === '' ? '—' : value);
// }

// function safeImageUrl(path, fallback = '') {
//   if (typeof window === 'undefined') return fallback;
//   const candidate = path || fallback;
//   try {
//     const url = new URL(candidate, window.location.origin);
//     if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
//     return url.href;
//   } catch {
//     return '';
//   }
// }

// function getItemName(item) {
//   if (typeof item === 'string' || typeof item === 'number') return String(item);
//   if (!item || typeof item !== 'object') return '—';
//   return item.tradeName || item.name || item.productName || item.genericName || '—';
// }

// function money(value) {
//   return escapeHtml(formatCurrency(Number(value) || 0, false));
// }

// function dateText(value) {
//   if (!value) return '—';
//   return escapeHtml(formatDate(value));
// }

// function getInstallmentStatus(installment) {
//   if (installment?.status === 'paid') return '✓ مدفوع';
//   if (installment?.status === 'partial') return '◐ جزئي';

//   const dueDate = installment?.dueDate ? new Date(installment.dueDate) : null;
//   if (dueDate && !Number.isNaN(dueDate.getTime())) {
//     const today = new Date();
//     today.setHours(0, 0, 0, 0);
//     dueDate.setHours(0, 0, 0, 0);
//     if (dueDate < today) return '✗ متأخر';
//   }
//   return '○ معلق';
// }

// function buildItemsRows(items = []) {
//   return items
//     .map((item, index) => `
//       <tr class="item-row">
//         <td class="cell-number">${index + 1}</td>
//         <td class="cell-name">${textOrDash(getItemName(item.item))}</td>
//         <td>${textOrDash(item.quantity)}</td>
//         <td>${money(item.unitPrice)}</td>
//         <td>${textOrDash(item.unit)}</td>
//         <td>${dateText(item.expiry)}</td>
//         <td class="cell-total">${money(item.total)}</td>
//       </tr>
//     `)
//     .join('');
// }

// function buildInstallmentsRows(installments = []) {
//   return installments
//     .map((installment) => {
//       const amount = Number(installment.amount) || 0;
//       const paidAmount = Number(installment.paidAmount) || 0;
//       return `
//         <tr class="installment-row">
//           <td>${textOrDash(installment.index)}</td>
//           <td>${dateText(installment.dueDate)}</td>
//           <td>${money(amount)}</td>
//           <td class="paid-value">${money(paidAmount)}</td>
//           <td class="remaining-value">${money(amount - paidAmount)}</td>
//           <td>${escapeHtml(getInstallmentStatus(installment))}</td>
//         </tr>
//       `;
//     })
//     .join('');
// }

// function getInvoiceMetaHtml(invoice) {
//   return `
//     <section class="invoice-meta">
//       <div class="meta-cell meta-label">العميل</div>
//       <div class="meta-cell">${textOrDash(invoice.pharmacy?.name)}</div>
//       <div class="meta-cell meta-label">تاريخ الفاتورة</div>
//       <div class="meta-cell">${dateText(invoice.invoiceDate)}</div>

//       <div class="meta-cell meta-label">العنوان</div>
//       <div class="meta-cell">${textOrDash(invoice.pharmacy?.address)}</div>
//       <div class="meta-cell meta-label">نوع الفاتورة</div>
//       <div class="meta-cell">مبيعات</div>

//       <div class="meta-cell meta-label">المندوب</div>
//       <div class="meta-cell">${textOrDash(invoice.salesRep?.name)}</div>
//       <div class="meta-cell meta-label">رقم الفاتورة</div>
//       <div class="meta-cell meta-invoice-number">${textOrDash(invoice.invoiceNumber)}</div>
//     </section>
//   `;
// }

// function getItemsTableHeadHtml() {
//   return `
//     <thead>
//       <tr>
//         <th>م</th>
//         <th>البيان</th>
//         <th>الكمية</th>
//         <th>سعر الوحدة</th>
//         <th>الوحدة</th>
//         <th>الصلاحية</th>
//         <th>الجملة</th>
//       </tr>
//     </thead>
//   `;
// }

// function getItemsColGroupHtml() {
//   return `
//     <colgroup>
//       <col style="width:5%" />
//       <col style="width:27%" />
//       <col style="width:9%" />
//       <col style="width:16%" />
//       <col style="width:10%" />
//       <col style="width:14%" />
//       <col style="width:19%" />
//     </colgroup>
//   `;
// }

// function getCompanyHeaderHtml(company, logoUrl, fontSizeBase, logoSize) {
//   return `
//     <header class="company-header">
//       <div class="header-logo" style="width:${logoSize}px;height:${Math.round(logoSize * 0.7)}px">
//         ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="شعار الشركة" />` : ''}
//       </div>
//       <div class="header-center">
//         <h1>${textOrDash(company.name || COMPANY_NAME)}</h1>
//         <p>${textOrDash(company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك')}</p>
//         <div class="header-contact">
//           هاتف: ${textOrDash(company.phone)} <span class="separator">|</span>
//           بريد: ${textOrDash(company.email)}
//         </div>
//       </div>
//       <div class="header-logo" style="width:${logoSize}px;height:${Math.round(logoSize * 0.7)}px">
//         ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="شعار الشركة" />` : ''}
//       </div>
//     </header>
//   `;
// }

// function getFinalStackHtml({ invoice, company, termsLines, qrUrl, bankLine, cashPaid, bankPaid, installmentsHtml }) {
//   return `
//     <div class="final-stack">
//       ${installmentsHtml}
//       <section class="footer-section">
//         <div class="totals-and-terms">
//           <div class="terms">
//             <div class="terms-title">شروط:</div>
//             ${termsLines.map((line) => `<div class="term-line">${escapeHtml(line)}</div>`).join('')}
//             ${invoice.notes ? `<div class="invoice-notes"><strong>ملاحظات:</strong> ${textOrDash(invoice.notes)}</div>` : ''}
//           </div>

//           <div class="totals">
//             <div class="totals-row"><div class="totals-label">خصم</div><div class="totals-value">${money(invoice.discount?.computedAmount || 0)}</div></div>
//             <div class="totals-row"><div class="totals-label">صافي الفاتورة</div><div class="totals-value">${money(invoice.total)}</div></div>
//             <div class="totals-row"><div class="totals-label">مستلم نقداً</div><div class="totals-value">${money(cashPaid)}</div></div>
//             <div class="totals-row"><div class="totals-label">مستلم بالبنك</div><div class="totals-value">${money(bankPaid)}</div></div>
//             <div class="totals-row"><div class="totals-label">آجل الفاتورة</div><div class="totals-value final-remaining">${money(invoice.remainingAmount)}</div></div>
//           </div>
//         </div>

//         <div class="qr-and-company">
//           <div class="qr-block">
//             <div class="qr-text">
//               <div class="qr-title">امسح للدفع</div>
//               <div class="qr-subtitle">عبر تطبيق بنكك</div>
//               <div class="qr-invoice-number">${textOrDash(invoice.invoiceNumber)}</div>
//             </div>
//             ${qrUrl ? `<img class="qr-img" src="${escapeHtml(qrUrl)}" alt="QR للدفع عبر بنكك" />` : ''}
//           </div>
//           <div class="company-info">
//             <div class="company-info-name">${textOrDash(company.name || COMPANY_NAME)}</div>
//             <div>${bankLine}</div>
//             <div>للاتصال: ${textOrDash(company.phone)} <span class="separator">|</span> ${textOrDash(company.address)}</div>
//             ${company.email ? `<div>${textOrDash(company.email)}</div>` : ''}
//           </div>
//         </div>
//       </section>
//     </div>
//   `;
// }

// function buildPrintDocument({
//   invoice,
//   company,
//   settings,
//   termsLines,
//   qrUrl,
//   logoUrl,
//   cashPaid,
//   bankPaid,
// }) {
//   const items = Array.isArray(invoice.items) ? invoice.items : [];
//   const installments =
//     invoice.paymentType === 'installments' && Array.isArray(invoice.installments)
//       ? invoice.installments
//       : [];

//   const itemsRowsHtml = buildItemsRows(items);
//   const installmentsRowsHtml = buildInstallmentsRows(installments);
//   const itemsHeadHtml = getItemsTableHeadHtml();
//   const colGroupHtml = getItemsColGroupHtml();
//   const companyHeaderHtml = getCompanyHeaderHtml(company, logoUrl, settings.fontSizeBase, settings.logoSize);
//   const invoiceMetaHtml = getInvoiceMetaHtml(invoice);
//   const termsSafe = termsLines.filter(Boolean);

//   const installmentsHtml = installments.length
//     ? `
//       <section class="installments-section">
//         <div class="installments-title">
//           جدول الأقساط — إجمالي: ${escapeHtml(invoice.totalInstallments || installments.length)} قسط
//         </div>
//         <table class="installments-table">
//           <thead>
//             <tr>
//               <th>#</th><th>تاريخ الاستحقاق</th><th>المبلغ</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th>
//             </tr>
//           </thead>
//           <tbody>${installmentsRowsHtml}</tbody>
//         </table>
//       </section>
//     `
//     : '';

//   const bankLine = `حساب الشركة (بنك): ${textOrDash(company.bankName)} - ${textOrDash(company.bankAccountNumber)} باسم: ${textOrDash(company.bankAccountName || company.name || COMPANY_NAME)}`;
//   const finalStackHtml = getFinalStackHtml({
//     invoice,
//     company,
//     termsLines: termsSafe,
//     qrUrl,
//     bankLine,
//     cashPaid,
//     bankPaid,
//     installmentsHtml,
//   });

//   const watermarkHtml = settings.showWatermark && logoUrl
//     ? `<img class="watermark" src="${escapeHtml(logoUrl)}" alt="" />`
//     : '';

//   const itemTableHtml = (rows) => `
//     <table class="items-table">
//       ${colGroupHtml}
//       ${itemsHeadHtml}
//       <tbody>${rows}</tbody>
//     </table>
//   `;

//   const printScript = `
//     <script>
//       (function () {
//         const MM_TO_PX = 96 / 25.4;
//         const CONTENT_HEIGHT_MM = ${A4.heightMm - A4.topPaddingMm - A4.bottomPaddingMm};
//         const HEADER_GAP_MM = ${A4.headerGapMm};
//         const META_GAP_MM = ${A4.metaGapMm};
//         const FOOTER_GAP_MM = ${A4.footerGapMm};

//         const mm = (value) => value * MM_TO_PX;
//         const number = (value) => Number.isFinite(value) ? value : 0;
//         const outerHeight = (element) => {
//           if (!element) return 0;
//           const rect = element.getBoundingClientRect();
//           const style = window.getComputedStyle(element);
//           return rect.height + number(parseFloat(style.marginTop)) + number(parseFloat(style.marginBottom));
//         };

//         function waitForImage(image) {
//           if (image.complete) {
//             if (typeof image.decode === 'function') return image.decode().catch(() => undefined);
//             return Promise.resolve();
//           }
//           return new Promise((resolve) => {
//             image.addEventListener('load', resolve, { once: true });
//             image.addEventListener('error', resolve, { once: true });
//           });
//         }

//         async function waitForAssets() {
//           if (document.fonts && document.fonts.ready) {
//             try { await document.fonts.ready; } catch (_) { /* fallback font */ }
//           }
//           await Promise.all(Array.from(document.images).map(waitForImage));
//         }

//         function getRowsThatFit(rows, heights, startIndex, capacity) {
//           let used = 0;
//           let endIndex = startIndex;
//           while (endIndex < rows.length) {
//             const rowHeight = heights[endIndex];
//             if (endIndex > startIndex && used + rowHeight > capacity) break;
//             if (endIndex === startIndex && rowHeight > capacity) {
//               // لا نقسم الصنف الواحد؛ نسمح له بصفحة مستقلة إذا كان أكبر من المساحة المتاحة.
//               used += rowHeight;
//               endIndex += 1;
//               break;
//             }
//             used += rowHeight;
//             endIndex += 1;
//           }
//           return endIndex;
//         }

//         function makePage({ rows, index, total, includeMeta, includeFooter, headerHtml, metaHtml, headHtml, colGroupHtml, footerHtml, watermarkHtml }) {
//           const tableHtml = rows.length
//             ? '<table class="items-table">' + colGroupHtml + headHtml + '<tbody>' + rows.join('') + '</tbody></table>'
//             : '';
//           return '<section class="page">' + watermarkHtml +
//             '<div class="page-content">' +
//               headerHtml +
//               (includeMeta ? metaHtml : '') +
//               tableHtml +
//               (includeFooter ? footerHtml : '') +
//             '</div>' +
//             '<div class="page-number">' + (index + 1) + ' / ' + total + '</div>' +
//           '</section>';
//         }

//         async function paginateAndPrint() {
//           await waitForAssets();

//           const measurement = document.getElementById('measurement');
//           const root = document.getElementById('print-root');
//           const measureHeader = measurement.querySelector('.company-header');
//           const measureMeta = measurement.querySelector('.invoice-meta');
//           const measureTable = measurement.querySelector('.items-table');
//           const measureFooter = measurement.querySelector('.final-stack');
//           const rowElements = measureTable ? Array.from(measureTable.querySelectorAll('tbody .item-row')) : [];
//           const rows = rowElements.map((row) => row.outerHTML);
//           const rowHeights = rowElements.map((row) => row.getBoundingClientRect().height);

//           const headerHeight = outerHeight(measureHeader);
//           const metaHeight = outerHeight(measureMeta);
//           const tableHeadHeight = measureTable
//             ? measureTable.querySelector('thead').getBoundingClientRect().height
//             : 0;
//           const footerHeight = outerHeight(measureFooter);
//           const contentHeight = mm(CONTENT_HEIGHT_MM);
//           const headerGap = mm(HEADER_GAP_MM);
//           const metaGap = mm(META_GAP_MM);
//           const footerGap = mm(FOOTER_GAP_MM);

//           const firstPageFixed = headerHeight + headerGap + (measureMeta ? metaHeight + metaGap : 0);
//           const laterPageFixed = headerHeight + headerGap;
//           const hasItems = rows.length > 0;
//           const singlePageCapacity = contentHeight - firstPageFixed - (hasItems ? tableHeadHeight : 0) - (hasItems ? footerGap : 0) - footerHeight;
//           const firstPageCapacity = contentHeight - firstPageFixed - tableHeadHeight;
//           const normalPageCapacity = contentHeight - laterPageFixed - tableHeadHeight;
//           const lastPageCapacity = contentHeight - laterPageFixed - tableHeadHeight - footerGap - footerHeight;

//           const pagePlans = [];
//           const totalRowsHeight = rowHeights.reduce((sum, height) => sum + height, 0);

//           if (!hasItems || totalRowsHeight <= singlePageCapacity) {
//             pagePlans.push({ rows, includeMeta: true, includeFooter: true });
//           } else {
//             // نحجز مساحة الفوتر أولاً في الصفحة الأخيرة، ثم نوزع بقية الصفوف على الصفحات السابقة.
//             let lastStart = rows.length;
//             let lastHeight = 0;
//             while (lastStart > 0) {
//               const candidateHeight = rowHeights[lastStart - 1];
//               if (lastHeight + candidateHeight > lastPageCapacity && lastStart < rows.length) break;
//               if (candidateHeight > lastPageCapacity && lastStart === rows.length) break;
//               lastHeight += candidateHeight;
//               lastStart -= 1;
//             }

//             // إذا كانت الأصناف كلها تتسع في مساحة الصفحة الأخيرة من دون بيانات العميل،
//             // لكنها لا تتسع مع بيانات العميل والفوتر في صفحة واحدة، نقسمها إلى صفحتين
//             // بدلاً من إسقاط بيانات العميل أو إنشاء صفحة أخيرة فارغة.
//             if (lastStart === 0 && rows.length > 0) {
//               const firstEnd = getRowsThatFit(rows, rowHeights, 0, firstPageCapacity);
//               const splitAt = Math.max(1, Math.min(rows.length - 1, firstEnd));
//               pagePlans.push({ rows: rows.slice(0, splitAt), includeMeta: true, includeFooter: false });
//               pagePlans.push({ rows: rows.slice(splitAt), includeMeta: false, includeFooter: true });
//             } else {
//               const lastRows = rows.slice(lastStart);
//               const remainingRows = rows.slice(0, lastStart);
//               let cursor = 0;

//               if (remainingRows.length) {
//               const firstEnd = getRowsThatFit(remainingRows, rowHeights, 0, firstPageCapacity);
//               const safeFirstEnd = Math.max(1, firstEnd);
//               pagePlans.push({ rows: remainingRows.slice(0, safeFirstEnd), includeMeta: true, includeFooter: false });
//               cursor = safeFirstEnd;

//               while (cursor < remainingRows.length) {
//                 const nextEnd = getRowsThatFit(remainingRows, rowHeights, cursor, normalPageCapacity);
//                 const safeNextEnd = Math.max(cursor + 1, nextEnd);
//                 pagePlans.push({ rows: remainingRows.slice(cursor, safeNextEnd), includeMeta: false, includeFooter: false });
//                 cursor = safeNextEnd;
//               }
//             }

//               // قد تصبح الصفحة الأخيرة مخصصة للفوتر فقط إذا كان الفوتر أكبر من المساحة التي تسمح بوجود صنف معه.
//               pagePlans.push({ rows: lastRows, includeMeta: false, includeFooter: true });
//             }
//           }

//           const pagesHtml = pagePlans.map((plan, index) => makePage({
//             rows: plan.rows,
//             index,
//             total: pagePlans.length,
//             includeMeta: plan.includeMeta,
//             includeFooter: plan.includeFooter,
//             headerHtml: document.getElementById('template-header').innerHTML,
//             metaHtml: document.getElementById('template-meta').innerHTML,
//             headHtml: document.getElementById('template-head').innerHTML,
//             colGroupHtml: document.getElementById('template-colgroup').innerHTML,
//             footerHtml: document.getElementById('template-footer').innerHTML,
//             watermarkHtml: document.getElementById('template-watermark').innerHTML,
//           })).join('');

//           root.innerHTML = pagesHtml;
//           measurement.remove();

//           // انتظر إعادة تدفق الصفحات وتحميل أي صور أُعيد إنشاؤها قبل فتح نافذة الطباعة.
//           await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
//           await Promise.all(Array.from(document.images).map(waitForImage));
//           window.focus();
//           window.print();
//         }

//         window.addEventListener('load', function () {
//           paginateAndPrint().catch((error) => {
//             console.error('Invoice pagination failed:', error);
//             const status = document.getElementById('print-status');
//             if (status) status.textContent = 'تعذر تجهيز صفحات الطباعة. يرجى إعادة المحاولة.';
//           });
//         }, { once: true });
//       })();
//     </script>
//   `;

//   return `
//     <!DOCTYPE html>
//     <html dir="rtl" lang="ar">
//       <head>
//         <meta charset="UTF-8" />
//         <meta name="viewport" content="width=device-width, initial-scale=1" />
//         <title>فاتورة ${textOrDash(invoice.invoiceNumber)}</title>
//         <style>
//           :root {
//             --font-size-base: ${settings.fontSizeBase}px;
//             --logo-size: ${settings.logoSize}px;
//             --qr-size: ${settings.qrSize}px;
//             --watermark-size: ${settings.watermarkSizeMm}mm;
//             --watermark-opacity: ${settings.watermarkOpacity};
//           }

//           * { box-sizing: border-box; }
//           html, body { margin: 0; padding: 0; }
//           body {
//             direction: rtl;
//             color: #111;
//             background: #e5e7eb;
//             font-family: 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
//             font-size: var(--font-size-base);
//             -webkit-print-color-adjust: exact;
//             print-color-adjust: exact;
//           }

//           @page { size: A4 portrait; margin: 0; }

//           .page {
//             position: relative;
//             width: 210mm;
//             height: 297mm;
//             margin: 0 auto 8mm;
//             overflow: hidden;
//             background: #fff;
//             page-break-after: always;
//             break-after: page;
//           }
//           .page:last-child { page-break-after: auto; break-after: auto; }
//           .page-content {
//             position: absolute;
//             top: ${A4.topPaddingMm}mm;
//             right: ${A4.horizontalPaddingMm}mm;
//             left: ${A4.horizontalPaddingMm}mm;
//             bottom: ${A4.bottomPaddingMm}mm;
//             display: flex;
//             flex-direction: column;
//             min-height: 0;
//           }
//           .watermark {
//             position: absolute;
//             z-index: 0;
//             top: 50%;
//             left: 50%;
//             width: var(--watermark-size);
//             height: var(--watermark-size);
//             max-width: 80%;
//             max-height: 80%;
//             object-fit: contain;
//             opacity: var(--watermark-opacity);
//             filter: grayscale(100%);
//             transform: translate(-50%, -50%);
//             pointer-events: none;
//           }
//           .page-content { z-index: 1; }

//           .company-header {
//             display: flex;
//             align-items: center;
//             justify-content: space-between;
//             gap: 8px;
//             flex: 0 0 auto;
//             min-height: 22mm;
//             padding-bottom: 5px;
//             margin-bottom: ${A4.headerGapMm}mm;
//             border-bottom: 2px solid #111;
//           }
//           .header-logo {
//             display: flex;
//             flex: 0 0 auto;
//             align-items: center;
//             justify-content: center;
//           }
//           .header-logo img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
//           .header-center { flex: 1 1 auto; min-width: 0; text-align: center; }
//           .header-center h1 {
//             margin: 0 0 2px;
//             font-size: calc(var(--font-size-base) + 7px);
//             line-height: 1.25;
//             font-weight: 900;
//           }
//           .header-center p { margin: 0; color: #444; font-size: calc(var(--font-size-base) - 1px); font-weight: 700; }
//           .header-contact { margin-top: 2px; color: #555; font-size: calc(var(--font-size-base) - 2px); font-weight: 700; }
//           .separator { padding: 0 3px; color: #777; }

//           .invoice-meta {
//             display: grid;
//             grid-template-columns: 13% 37% 16% 34%;
//             flex: 0 0 auto;
//             margin-bottom: ${A4.metaGapMm}mm;
//             overflow: hidden;
//             border: 1px solid #111;
//             border-radius: 2px;
//             font-size: calc(var(--font-size-base) - 1px);
//           }
//           .meta-cell {
//             min-width: 0;
//             padding: 5px 6px;
//             border-left: 1px solid #111;
//             border-bottom: 1px solid #111;
//             font-weight: 700;
//             overflow-wrap: anywhere;
//           }
//           .meta-cell:nth-child(4n) { border-left: 0; }
//           .meta-cell:nth-last-child(-n+4) { border-bottom: 0; }
//           .meta-label { background: #f3f4f6; font-weight: 900; }
//           .meta-invoice-number { font-family: Arial, sans-serif; direction: ltr; text-align: right; }

//           .items-table, .installments-table {
//             width: 100%;
//             border-collapse: collapse;
//             table-layout: fixed;
//             font-size: calc(var(--font-size-base) - 1px);
//           }
//           .items-table { flex: 0 0 auto; }
//           .items-table th, .installments-table th {
//             padding: 6px 4px;
//             border: 1px solid #111;
//             background: #f3f4f6;
//             text-align: center;
//             vertical-align: middle;
//             font-weight: 900;
//           }
//           .items-table td, .installments-table td {
//             padding: 5px 4px;
//             border: 1px solid #111;
//             text-align: center;
//             vertical-align: middle;
//             overflow-wrap: anywhere;
//           }
//           .items-table .item-row, .installments-table tr { break-inside: avoid; page-break-inside: avoid; }
//           .items-table .cell-name { text-align: right; padding-right: 7px; font-weight: 700; line-height: 1.3; }
//           .items-table .cell-number, .items-table .cell-total { font-weight: 800; }
//           .items-table td:not(.cell-name) { white-space: normal; }

//           .final-stack {
//             flex: 0 0 auto;
//             margin-top: auto;
//             padding-top: ${A4.footerGapMm}mm;
//           }
//           .installments-section {
//             margin-bottom: 3mm;
//             break-inside: avoid;
//             page-break-inside: avoid;
//           }
//           .installments-title { margin-bottom: 4px; font-weight: 900; font-size: calc(var(--font-size-base) + 1px); }
//           .installments-table { font-size: calc(var(--font-size-base) - 2px); }
//           .installments-table th, .installments-table td { padding: 4px 3px; }
//           .paid-value { color: #15803d; font-weight: 800; }
//           .remaining-value { font-weight: 800; }

//           .footer-section {
//             padding-top: 7px;
//             border-top: 2px solid #111;
//             font-size: calc(var(--font-size-base) - 1px);
//           }
//           .totals-and-terms {
//             display: grid;
//             grid-template-columns: minmax(0, 1fr) 65mm;
//             align-items: start;
//             gap: 4mm;
//             margin-bottom: 7px;
//           }
//           .terms { min-width: 0; line-height: 1.45; }
//           .terms-title { margin-bottom: 3px; font-weight: 900; }
//           .term-line { font-weight: 600; overflow-wrap: anywhere; }
//           .invoice-notes { margin-top: 4px; color: #444; overflow-wrap: anywhere; }
//           .totals { width: 65mm; border: 1px solid #111; }
//           .totals-row { display: flex; min-height: 22px; border-bottom: 1px solid #111; }
//           .totals-row:last-child { border-bottom: 0; }
//           .totals-label {
//             display: flex;
//             align-items: center;
//             justify-content: center;
//             width: 50%;
//             padding: 3px;
//             border-left: 1px solid #111;
//             background: #f3f4f6;
//             text-align: center;
//             font-weight: 900;
//           }
//           .totals-value { display: flex; align-items: center; justify-content: center; width: 50%; padding: 3px; text-align: center; font-weight: 700; }
//           .final-remaining { font-weight: 900; }

//           .qr-and-company {
//             display: grid;
//             grid-template-columns: minmax(0, 1fr) 78mm;
//             align-items: center;
//             gap: 4mm;
//             padding-top: 7px;
//             border-top: 1px solid #777;
//           }
//           .qr-block { display: flex; align-items: center; justify-content: flex-start; gap: 8px; min-width: 0; }
//           .qr-text { line-height: 1.4; min-width: 0; }
//           .qr-title { font-size: calc(var(--font-size-base) + 2px); font-weight: 900; }
//           .qr-subtitle { color: #555; font-weight: 700; }
//           .qr-invoice-number { margin-top: 3px; font-family: Arial, sans-serif; font-weight: 900; direction: ltr; }
//           .qr-img {
//             display: block;
//             flex: 0 0 auto;
//             width: var(--qr-size);
//             height: var(--qr-size);
//             max-width: 34mm;
//             max-height: 34mm;
//             padding: 3px;
//             border: 1px solid #ccc;
//             object-fit: contain;
//           }
//           .company-info { text-align: center; font-size: calc(var(--font-size-base) - 2px); line-height: 1.45; font-weight: 700; overflow-wrap: anywhere; }
//           .company-info-name { margin-bottom: 2px; font-size: calc(var(--font-size-base) + 1px); font-weight: 900; }
//           .page-number {
//             position: absolute;
//             right: 10mm;
//             bottom: 4mm;
//             left: 10mm;
//             height: ${A4.pageNumberHeightMm}mm;
//             color: #555;
//             text-align: center;
//             font-size: 10px;
//             font-weight: 700;
//           }

//           #measurement {
//             position: absolute;
//             top: 0;
//             left: -10000px;
//             width: ${A4.widthMm - (A4.horizontalPaddingMm * 2)}mm;
//             visibility: hidden;
//             pointer-events: none;
//           }
//           #measurement .measure-content { width: 100%; }
//           #measurement .final-stack { margin-top: 0; }
//           #print-root { width: 210mm; }
//           #print-status { padding: 8px; text-align: center; color: #333; }

//           @media screen {
//             .page { box-shadow: 0 2px 12px rgba(0,0,0,.18); }
//           }
//           @media print {
//             html, body { width: 210mm; background: #fff; }
//             .page { margin: 0; box-shadow: none; }
//             #measurement, #print-status { display: none !important; }
//           }
//         </style>
//       </head>
//       <body>
//         <div id="print-status">جارٍ تجهيز صفحات الفاتورة للطباعة...</div>
//         <main id="print-root"></main>

//         <div id="measurement" aria-hidden="true">
//           <div class="measure-content">
//             ${companyHeaderHtml}
//             ${invoiceMetaHtml}
//             ${items.length ? itemTableHtml(itemsRowsHtml) : ''}
//             ${finalStackHtml}
//           </div>
//         </div>

//         <div id="template-header" hidden>${companyHeaderHtml}</div>
//         <div id="template-meta" hidden>${invoiceMetaHtml}</div>
//         <div id="template-head" hidden>${itemsHeadHtml}</div>
//         <div id="template-colgroup" hidden>${colGroupHtml}</div>
//         <div id="template-footer" hidden>${finalStackHtml}</div>
//         <div id="template-watermark" hidden>${watermarkHtml}</div>
//         ${printScript}
//       </body>
//     </html>
//   `;
// }

// function InvoicePrint({ invoice, company, print = {}, onClose }) {
//   const [payments, setPayments] = useState([]);
//   const [paymentsLoading, setPaymentsLoading] = useState(true);
//   const [paymentsError, setPaymentsError] = useState(false);

//   const invoiceData = invoice || {};
//   const companyData = company || {};
//   const invoiceId = invoiceData._id || invoiceData.id || null;

//   const settings = useMemo(() => ({
//     showWatermark: print.showLogoWatermark !== false,
//     watermarkOpacity: clampNumber(print.watermarkOpacity, 0.05, 0, 0.3),
//     fontSizeBase: clampNumber(print.fontSizeBase, 12, 9, 16),
//     logoSize: clampNumber(print.logoSize, 95, 45, 150),
//     qrSize: clampNumber(print.qrSize, 120, 60, 150),
//     watermarkSizeMm: clampNumber(print.watermarkSize, 120, 40, 180),
//   }), [print]);

//   useEffect(() => {
//     let isActive = true;

//     async function loadPayments() {
//       setPayments([]);
//       setPaymentsError(false);
//       setPaymentsLoading(true);

//       if (!invoiceId) {
//         setPaymentsLoading(false);
//         return;
//       }

//       try {
//         const result = await cashTransactionsAPI.getCashTransactions({
//           referenceType: 'invoice',
//           referenceId: invoiceId,
//           limit: 100,
//         });

//         const list = Array.isArray(result?.data)
//           ? result.data
//           : Array.isArray(result?.data?.data)
//             ? result.data.data
//             : Array.isArray(result)
//               ? result
//               : [];

//         if (isActive) setPayments(list);
//       } catch (error) {
//         console.error('Unable to load invoice payments:', error);
//         if (isActive) {
//           setPayments([]);
//           setPaymentsError(true);
//         }
//       } finally {
//         if (isActive) setPaymentsLoading(false);
//       }
//     }

//     loadPayments();
//     return () => { isActive = false; };
//   }, [invoiceId]);

//   useEffect(() => {
//     const originalOverflow = document.body.style.overflow;
//     document.body.style.overflow = 'hidden';
//     return () => { document.body.style.overflow = originalOverflow; };
//   }, []);

//   const { cashPaid, bankPaid } = useMemo(() => {
//     // توافق خلفي: إذا لم توجد حركات نقدية مسجلة، نعرض paidAmount ضمن النقدي كما كان في الإصدار السابق.
//     if (!payments.length) {
//       return {
//         cashPaid: Number(invoiceData.paidAmount) || 0,
//         bankPaid: 0,
//       };
//     }

//     let cash = 0;
//     let bank = 0;
//     for (const payment of payments) {
//       if (payment?.isReversed) continue;
//       const amount = Number(payment?.amount) || 0;
//       if (payment?.method === 'cash') cash += amount;
//       else if (payment?.method === 'bank') bank += amount;
//     }

//     return {
//       cashPaid: Math.round(cash * 100) / 100,
//       bankPaid: Math.round(bank * 100) / 100,
//     };
//   }, [payments, invoiceData.paidAmount]);

//   const qrPath = companyData.qrCodeUrl || FALLBACK_QR;
//   const termsText = companyData.terms || FALLBACK_TERMS;
//   const termsLines = String(termsText).split('\n').map((line) => line.trim()).filter(Boolean);
//   const bankLine = `حساب الشركة (بنك): ${companyData.bankName || '—'} - ${companyData.bankAccountNumber || '—'} باسم: ${companyData.bankAccountName || companyData.name || COMPANY_NAME}`;
//   const items = Array.isArray(invoiceData.items) ? invoiceData.items : [];
//   const installments = invoiceData.paymentType === 'installments' && Array.isArray(invoiceData.installments)
//     ? invoiceData.installments
//     : [];

//       const handlePrint = () => {
//     // ✅ إصلاح الخطأ: تعريف المتغيرات من الـ settings
//     const { fontSizeBase = 12, logoSize = 95, qrSize = 120 } = settings || {};

//     const logoUrl = company.logoUrl || '/logo.png';
//     const absoluteLogoUrl = logoUrl.startsWith('http') ? logoUrl : `${window.location.origin}${logoUrl}`;
//     const qrUrl = qrPath.startsWith('http') ? qrPath : `${window.location.origin}${qrPath}`;
//     const termsHtml = termsLines.map((t) => `<div class="term-line">${t}</div>`).join('');

//     const itemsRows = (invoice.items || []).map((item, idx) => `
//       <tr>
//         <td>${idx + 1}</td>
//         <td class="text-right font-bold">${item.item?.tradeName || item.item || '—'}</td>
//         <td>${item.quantity}</td>
//         <td>${formatCurrency(item.unitPrice, false)}</td>
//         <td>${item.unit || '—'}</td>
//         <td>${formatDate(item.expiry)}</td>
//         <td class="font-bold">${formatCurrency(item.total, false)}</td>
//       </tr>
//     `).join('');

//     const installmentsHtml = (invoice.paymentType === 'installments' && Array.isArray(invoice.installments) && invoice.installments.length > 0) ? `
//       <div class="installments-section">
//         <div class="installments-title">جدول الأقساط — إجمالي: ${invoice.totalInstallments} قسط</div>
//         <table class="installments-table">
//           <thead>
//             <tr><th>#</th><th>تاريخ الاستحقاق</th><th>المبلغ</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th></tr>
//           </thead>
//           <tbody>
//             ${invoice.installments.map((inst) => `
//               <tr>
//                 <td>${inst.index}</td>
//                 <td>${formatDate(inst.dueDate)}</td>
//                 <td>${formatCurrency(inst.amount, false)}</td>
//                 <td style="color:#15803d;">${formatCurrency(inst.paidAmount || 0, false)}</td>
//                 <td style="font-weight:700;">${formatCurrency((inst.amount || 0) - (inst.paidAmount || 0), false)}</td>
//                 <td>${inst.status === 'paid' ? '✓ مدفوع' : inst.status === 'partial' ? '◐ جزئي' : new Date(inst.dueDate) < new Date() ? '✗ متأخر' : '○ معلق'}</td>
//               </tr>
//             `).join('')}
//           </tbody>
//         </table>
//       </div>
//     ` : '';

//     const html = `
//       <!DOCTYPE html>
//       <html dir="rtl" lang="ar">
//         <head>
//           <meta charset="UTF-8" />
//           <title>فاتورة ${invoice.invoiceNumber}</title>
//           <style>
//             :root {
//               --font-size-base: ${fontSizeBase}px;
//               --qr-size: ${qrSize}px;
//             }
//             * { box-sizing: border-box; margin: 0; padding: 0; }
            
//             /* ✅ إعدادات الصفحة: مساحة 35مم للهيدر و 45مم للفوتر */
//             @page {
//               size: A4 portrait;
//               margin: 35mm 10mm 45mm 10mm; 
//             }

//             html, body {
//               font-family: 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
//               font-size: var(--font-size-base);
//               color: #000; background: #fff;
//               direction: rtl;
//               -webkit-print-color-adjust: exact; print-color-adjust: exact;
//             }

//             /* ✅ الهيدر الثابت */
//             .print-header {
//               position: fixed;
//               top: -32mm; /* سحبه لأعلى داخل مساحة الهامش */
//               left: 0; right: 0;
//               height: 32mm;
//               display: flex;
//               justify-content: space-between;
//               align-items: center;
//               border-bottom: 2px solid #000;
//               background: #fff;
//               z-index: 1000;
//             }
//             .header-logo { width: ${logoSize}px; height: ${logoSize * 0.7}px; }
//             .header-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
//             .header-center { text-align: center; flex: 1; }
//             .header-center h1 { font-size: calc(var(--font-size-base) + 8px); font-weight: 900; margin-bottom: 2px; }
//             .header-center p { font-size: calc(var(--font-size-base) - 1px); color: #444; font-weight: 700; }
            
//             /* ✅ الفوتر الثابت */
//             .print-footer {
//               position: fixed;
//               bottom: -43mm; /* سحبه لأسفل داخل مساحة الهامش */
//               left: 0; right: 0;
//               height: 43mm;
//               background: #fff;
//               z-index: 1000;
//               display: flex;
//               flex-direction: column;
//               justify-content: flex-end; /* محاذاة المحتوى لأسفل الفوتر */
//             }
            
//             /* ✅ خط فاصل بين الجدول والفوتر */
//             .footer-divider { 
//               border-top: 2px solid #000; 
//               margin-bottom: 8px; 
//               width: 100%;
//             }
            
//             .totals-and-terms { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
//             .terms { flex: 1; font-size: calc(var(--font-size-base) - 1px); line-height: 1.4; }
//             .terms-title { font-weight: 900; margin-bottom: 2px; }
//             .term-line { font-weight: 600; }
            
//             .totals { width: 65mm; border: 1px solid #000; font-size: calc(var(--font-size-base) - 1px); }
//             .totals-row { display: flex; border-bottom: 1px solid #000; }
//             .totals-row:last-child { border-bottom: none; }
//             .totals-label { width: 50%; padding: 3px; border-left: 1px solid #000; background: #f3f4f6; font-weight: 900; text-align: center; }
//             .totals-value { width: 50%; padding: 3px; text-align: center; font-weight: 700; }

//             .qr-and-company { display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #000; padding-top: 8px; }
//             .qr-block { display: flex; align-items: center; gap: 10px; }
//             .qr-img { width: var(--qr-size); height: var(--qr-size); border: 1px solid #ccc; padding: 2px; }
//             .qr-text { text-align: right; font-size: calc(var(--font-size-base) - 1px); font-weight: 700; line-height: 1.4; }
//             .qr-title { font-size: calc(var(--font-size-base) + 2px); font-weight: 900; }
            
//             .company-info { text-align: center; flex: 1; font-size: calc(var(--font-size-base) - 1px); font-weight: 700; line-height: 1.4; }
//             .company-name { font-size: calc(var(--font-size-base) + 1px); font-weight: 900; margin-bottom: 2px; }

//             /* ✅ محتوى الصفحة (الجدول) */
//             .content { width: 100%; }
//             .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: calc(var(--font-size-base) - 1px); }
//             .meta-table td { border: 1px solid #000; padding: 4px 6px; font-weight: 700; }
//             .meta-table .label { background: #f3f4f6; font-weight: 900; width: 15%; }

//             .items-table { width: 100%; border-collapse: collapse; font-size: calc(var(--font-size-base) - 1px); table-layout: fixed; }
//             .items-table th { background: #f3f4f6; font-weight: 900; border: 1px solid #000; padding: 6px 4px; text-align: center; }
//             .items-table td { border: 1px solid #000; padding: 6px 4px; text-align: center; vertical-align: middle; }
//             .items-table td.text-right { text-align: right; }
            
//             /* ✅ منع انقسام الصفوف بين الصفحات */
//             .items-table tr { page-break-inside: avoid; break-inside: avoid; }
            
//             /* توزيع عرض الأعمدة */
//             .items-table th:nth-child(1) { width: 30px; }
//             .items-table th:nth-child(2) { width: auto; }
//             .items-table th:nth-child(3) { width: 50px; }
//             .items-table th:nth-child(4) { width: 75px; }
//             .items-table th:nth-child(5) { width: 50px; }
//             .items-table th:nth-child(6) { width: 75px; }
//             .items-table th:nth-child(7) { width: 90px; }

//             .installments-section { margin-top: 15px; page-break-inside: avoid; }
//             .installments-title { font-weight: 900; margin-bottom: 5px; font-size: calc(var(--font-size-base) + 1px); }
//             .installments-table { width: 100%; border-collapse: collapse; font-size: calc(var(--font-size-base) - 2px); }
//             .installments-table th, .installments-table td { border: 1px solid #000; padding: 4px; text-align: center; }
//           </style>
//         </head>
//         <body>
//           <!-- ✅ الهيدر الثابت -->
//           <div class="print-header">
//             <div class="header-logo"><img src="${absoluteLogoUrl}" alt="Logo" /></div>
//             <div class="header-center">
//               <h1>${company.name || COMPANY_NAME}</h1>
//               <p>${company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك'}</p>
//               <div class="contact">هاتف: ${company.phone || '—'} | بريد: ${company.email || '—'}</div>
//             </div>
//             <div class="header-logo"><img src="${absoluteLogoUrl}" alt="Logo" /></div>
//           </div>

//           <!-- ✅ الفوتر الثابت -->
//           <div class="print-footer">
//             <div class="footer-divider"></div>
//             <div class="totals-and-terms">
//               <div class="terms">
//                 <div class="terms-title">شروط:</div>
//                 ${termsHtml}
//                 ${invoice.notes ? `<div class="term-line" style="color:#555; margin-top:4px;"><strong>ملاحظات:</strong> ${invoice.notes}</div>` : ''}
//               </div>
//               <div class="totals">
//                 <div class="totals-row"><div class="totals-label">خصم</div><div class="totals-value">${formatCurrency(invoice.discount?.computedAmount || 0, false)}</div></div>
//                 <div class="totals-row"><div class="totals-label">صافي الفاتورة</div><div class="totals-value">${formatCurrency(invoice.total, false)}</div></div>
//                 <div class="totals-row"><div class="totals-label">مستلم نقداً</div><div class="totals-value">${formatCurrency(cashPaid, false)}</div></div>
//                 <div class="totals-row"><div class="totals-label">مستلم بالبنك</div><div class="totals-value">${formatCurrency(bankPaid, false)}</div></div>
//                 <div class="totals-row"><div class="totals-label">آجل الفاتورة</div><div class="totals-value" style="font-weight:900;">${formatCurrency(invoice.remainingAmount, false)}</div></div>
//               </div>
//             </div>
//             <div class="qr-and-company">
//               <div class="qr-block">
//                 <img class="qr-img" src="${qrUrl}" alt="QR" />
//                 <div class="qr-text">
//                   <div class="qr-title">امسح للدفع</div>
//                   <div>عبر تطبيق بنكك</div>
//                   <div style="font-family:monospace; margin-top:2px;">${invoice.invoiceNumber}</div>
//                 </div>
//               </div>
//               <div class="company-info">
//                 <div class="company-name">${company.name || COMPANY_NAME}</div>
//                 <div>${bankLine}</div>
//                 <div>للاتصال: ${company.phone || '—'} | ${company.address || '—'}</div>
//               </div>
//             </div>
//           </div>

//           <!-- ✅ محتوى الصفحة -->
//           <div class="content">
//             <table class="meta-table">
//               <tr>
//                 <td class="label">العميل</td><td>${invoice.pharmacy?.name || '—'}</td>
//                 <td class="label">تاريخ الفاتورة</td><td>${formatDate(invoice.invoiceDate)}</td>
//               </tr>
//               <tr>
//                 <td class="label">العنوان</td><td>${invoice.pharmacy?.address || '—'}</td>
//                 <td class="label">نوع الفاتورة</td><td>مبيعات</td>
//               </tr>
//               <tr>
//                 <td class="label">المندوب</td><td>${invoice.salesRep?.name || '—'}</td>
//                 <td class="label">رقم الفاتورة</td><td style="font-family:monospace;">${invoice.invoiceNumber}</td>
//               </tr>
//             </table>

//             <table class="items-table">
//               <thead>
//                 <tr>
//                   <th>م</th><th>البيان</th><th>الكمية</th><th>سعر الوحدة</th><th>الوحدة</th><th>الصلاحية</th><th>الجملة</th>
//                 </tr>
//               </thead>
//               <tbody>
//                 ${itemsRows}
//               </tbody>
//             </table>

//             ${installmentsHtml}
//           </div>
          
//           <script>
//             window.onload = function() { setTimeout(function() { window.print(); }, 300); };
//           </script>
//         </body>
//       </html>
//     `;

//     const printWindow = window.open('', '_blank');
//     if (!printWindow) { alert('يرجى السماح بالنوافذ المنبثقة للطباعة.'); return; }
//     printWindow.document.write(html);
//     printWindow.document.close();
//   };

//   const formattedBankLine = `حساب الشركة (بنك): ${companyData.bankName || '—'} - ${companyData.bankAccountNumber || '—'} باسم: ${companyData.bankAccountName || companyData.name || COMPANY_NAME}`;

//   return (
//     <div
//       className="fixed inset-0 z-50 overflow-y-auto bg-black/60"
//       onClick={(event) => {
//         if (event.target === event.currentTarget && onClose) onClose();
//       }}
//     >
//       <div className="flex min-h-full flex-col items-center px-2 py-4">
//         <div className="sticky top-0 z-10 mb-2 flex w-full max-w-[210mm] items-center justify-between rounded-t-lg bg-white p-3 shadow-md print:hidden">
//           <div>
//             <h3 className="text-lg font-bold text-neutral-900">معاينة الفاتورة</h3>
//             {paymentsLoading && <p className="mt-1 text-xs text-neutral-500">جارٍ تحميل المدفوعات...</p>}
//             {!paymentsLoading && paymentsError && <p className="mt-1 text-xs text-amber-700">تعذر جلب تفاصيل الحركات؛ سيُستخدم المبلغ المسجل بالفاتورة كمدفوع نقداً.</p>}
//           </div>
//           <div className="flex gap-2">
//             <Button variant="primary" onClick={handlePrint} icon={Printer} disabled={paymentsLoading}>
//               {paymentsLoading ? 'يرجى الانتظار' : 'طباعة'}
//             </Button>
//             {onClose && <Button variant="ghost" onClick={onClose} icon={X}>إغلاق</Button>}
//           </div>
//         </div>

//         <div
//           className="relative flex w-full max-w-[210mm] flex-col bg-white p-6 text-black shadow-xl"
//           dir="rtl"
//           style={{ minHeight: '297mm', fontSize: `${settings.fontSizeBase}px` }}
//         >
//           {settings.showWatermark && (
//             <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
//               <img
//                 src={companyData.logoUrl || FALLBACK_LOGO}
//                 alt=""
//                 style={{
//                   width: `${settings.watermarkSizeMm * 3.779}px`,
//                   height: `${settings.watermarkSizeMm * 3.779}px`,
//                   objectFit: 'contain',
//                   opacity: settings.watermarkOpacity,
//                   filter: 'grayscale(100%)',
//                 }}
//                 onError={(event) => { event.currentTarget.style.display = 'none'; }}
//               />
//             </div>
//           )}

//           <div className="relative z-10 flex flex-1 flex-col">
//             <div className="mb-3 flex items-center justify-between gap-2 border-b-2 border-black pb-2">
//               <div style={{ width: `${settings.logoSize}px`, height: `${settings.logoSize * 0.7}px` }} className="flex items-center justify-center">
//                 <img src={companyData.logoUrl || FALLBACK_LOGO} alt="شعار الشركة" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} onError={(event) => { event.currentTarget.style.display = 'none'; }} />
//               </div>
//               <div className="flex-1 text-center">
//                 <h1 className="text-[22px] font-black leading-tight">{companyData.name || COMPANY_NAME}</h1>
//                 <p className="text-[11px] font-bold text-neutral-700">{companyData.subtitle || 'أدوية - مستلزمات طبية - كوزمتك'}</p>
//                 <div className="mt-0.5 text-[10px] font-bold text-neutral-700">
//                   هاتف: {companyData.phone || '—'} | بريد: {companyData.email || '—'}
//                 </div>
//               </div>
//               <div style={{ width: `${settings.logoSize}px`, height: `${settings.logoSize * 0.7}px` }} className="flex items-center justify-center">
//                 <img src={companyData.logoUrl || FALLBACK_LOGO} alt="شعار الشركة" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} onError={(event) => { event.currentTarget.style.display = 'none'; }} />
//               </div>
//             </div>

//             <div className="mb-3 overflow-hidden rounded border border-black text-[12px]">
//               <div className="grid grid-cols-4 border-b border-black">
//                 <div className="border-l border-black bg-neutral-100 p-1.5 font-extrabold">العميل</div>
//                 <div className="border-l border-black p-1.5 font-bold">{invoiceData.pharmacy?.name || '—'}</div>
//                 <div className="border-l border-black bg-neutral-100 p-1.5 font-extrabold">تاريخ الفاتورة</div>
//                 <div className="p-1.5 font-bold">{formatDate(invoiceData.invoiceDate)}</div>
//               </div>
//               <div className="grid grid-cols-4 border-b border-black">
//                 <div className="border-l border-black bg-neutral-100 p-1.5 font-extrabold">العنوان</div>
//                 <div className="border-l border-black p-1.5 font-bold">{invoiceData.pharmacy?.address || '—'}</div>
//                 <div className="border-l border-black bg-neutral-100 p-1.5 font-extrabold">نوع الفاتورة</div>
//                 <div className="p-1.5 font-bold">مبيعات</div>
//               </div>
//               <div className="grid grid-cols-4">
//                 <div className="border-l border-black bg-neutral-100 p-1.5 font-extrabold">المندوب</div>
//                 <div className="border-l border-black p-1.5 font-bold">{invoiceData.salesRep?.name || '—'}</div>
//                 <div className="border-l border-black bg-neutral-100 p-1.5 font-extrabold">رقم الفاتورة</div>
//                 <div className="p-1.5 font-mono font-bold">{invoiceData.invoiceNumber || '—'}</div>
//               </div>
//             </div>

//             <table className="mb-3 w-full border-collapse border border-black text-[12px]">
//               <thead>
//                 <tr className="bg-neutral-100">
//                   <th className="w-8 border border-black p-1 font-extrabold">م</th>
//                   <th className="border border-black p-1 font-extrabold">البيان</th>
//                   <th className="w-14 border border-black p-1 font-extrabold">الكمية</th>
//                   <th className="w-20 border border-black p-1 font-extrabold">سعر الوحدة</th>
//                   <th className="w-14 border border-black p-1 font-extrabold">الوحدة</th>
//                   <th className="w-20 border border-black p-1 font-extrabold">الصلاحية</th>
//                   <th className="w-20 border border-black p-1 font-extrabold">الجملة</th>
//                 </tr>
//               </thead>
//               <tbody>
//                 {items.map((item, index) => (
//                   <tr key={item._id || item.id || index}>
//                     <td className="border border-black p-1 text-center font-bold">{index + 1}</td>
//                     <td className="border border-black p-1 pr-2 text-right font-bold">{getItemName(item.item)}</td>
//                     <td className="border border-black p-1 text-center font-bold">{item.quantity}</td>
//                     <td className="border border-black p-1 text-center font-bold">{formatCurrency(item.unitPrice, false)}</td>
//                     <td className="border border-black p-1 text-center font-bold">{item.unit || '—'}</td>
//                     <td className="border border-black p-1 text-center font-bold">{formatDate(item.expiry)}</td>
//                     <td className="border border-black p-1 text-center font-bold">{formatCurrency(item.total, false)}</td>
//                   </tr>
//                 ))}
//                 {items.length === 0 && (
//                   <tr><td colSpan={7} className="border border-black p-3 text-center text-neutral-500">لا توجد أصناف في هذه الفاتورة</td></tr>
//                 )}
//               </tbody>
//             </table>

//             {installments.length > 0 && (
//               <div className="mb-3">
//                 <p className="mb-1 font-extrabold">جدول الأقساط — إجمالي: {invoiceData.totalInstallments || installments.length} قسط</p>
//                 <table className="w-full border-collapse text-[11px]">
//                   <thead>
//                     <tr className="bg-neutral-100">
//                       {['#', 'تاريخ الاستحقاق', 'المبلغ', 'المدفوع', 'المتبقي', 'الحالة'].map((label) => (
//                         <th key={label} className="border border-black p-1">{label}</th>
//                       ))}
//                     </tr>
//                   </thead>
//                   <tbody>
//                     {installments.map((installment, index) => (
//                       <tr key={installment._id || installment.id || index}>
//                         <td className="border border-black p-1 text-center">{installment.index}</td>
//                         <td className="border border-black p-1 text-center">{formatDate(installment.dueDate)}</td>
//                         <td className="border border-black p-1 text-center">{formatCurrency(installment.amount, false)}</td>
//                         <td className="border border-black p-1 text-center text-green-700">{formatCurrency(installment.paidAmount || 0, false)}</td>
//                         <td className="border border-black p-1 text-center font-bold">{formatCurrency((installment.amount || 0) - (installment.paidAmount || 0), false)}</td>
//                         <td className="border border-black p-1 text-center">{getInstallmentStatus(installment)}</td>
//                       </tr>
//                     ))}
//                   </tbody>
//                 </table>
//               </div>
//             )}

//             <div className="mt-auto border-t-2 border-black pt-2">
//               <div className="mb-3 flex items-start justify-between gap-3">
//                 <div className="flex-1 space-y-1 text-[12px]">
//                   <p className="font-extrabold">شروط:</p>
//                   {termsLines.map((line, index) => <p key={index} className="text-[11px] font-bold">{line}</p>)}
//                   {invoiceData.notes && <p className="mt-1 text-[11px] font-bold text-neutral-700"><strong>ملاحظات:</strong> {invoiceData.notes}</p>}
//                 </div>
//                 <div className="w-64 border border-black text-[12px]">
//                   <div className="flex border-b border-black"><div className="w-1/2 border-l border-black bg-neutral-100 p-1 text-center font-extrabold">خصم</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(invoiceData.discount?.computedAmount || 0, false)}</div></div>
//                   <div className="flex border-b border-black"><div className="w-1/2 border-l border-black bg-neutral-100 p-1 text-center font-extrabold">صافي الفاتورة</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(invoiceData.total, false)}</div></div>
//                   <div className="flex border-b border-black"><div className="w-1/2 border-l border-black bg-neutral-100 p-1 text-center font-extrabold">مستلم نقداً</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(cashPaid, false)}</div></div>
//                   <div className="flex border-b border-black"><div className="w-1/2 border-l border-black bg-neutral-100 p-1 text-center font-extrabold">مستلم بالبنك</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(bankPaid, false)}</div></div>
//                   <div className="flex"><div className="w-1/2 border-l border-black bg-neutral-100 p-1 text-center font-extrabold">آجل الفاتورة</div><div className="w-1/2 p-1 text-center font-black">{formatCurrency(invoiceData.remainingAmount, false)}</div></div>
//                 </div>
//               </div>

//               <div className="flex items-center justify-between gap-3 border-t border-black pt-2">
//                 <div className="flex flex-shrink-0 items-center gap-2">
//                   <div className="text-[13px] leading-tight">
//                     <p className="text-[15px] font-black text-neutral-900">امسح للدفع</p>
//                     <p className="text-[12px] font-bold text-neutral-700">عبر تطبيق بنكك</p>
//                     <p className="mt-1 font-mono text-[11px] font-bold text-neutral-600">{invoiceData.invoiceNumber}</p>
//                   </div>
//                   <img src={qrPath} alt="QR للدفع عبر بنكك" style={{ width: `${settings.qrSize}px`, height: `${settings.qrSize}px` }} className="rounded-md border border-neutral-300 bg-white p-1 object-contain shadow-sm" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
//                 </div>
//                 <div className="flex-1 text-center text-[12px] font-bold text-neutral-800">
//                   <p className="text-[14px] font-black">{companyData.name || COMPANY_NAME}</p>
//                   <p>{formattedBankLine}</p>
//                   <p>للاتصال: {companyData.phone || '—'} | {companyData.address || '—'}</p>
//                   <p>{companyData.email || ''}</p>
//                 </div>
//               </div>
//             </div>
//           </div>
//         </div>
//       </div>
//     </div>
//   );
// }

// export default InvoicePrint;
