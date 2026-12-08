// /**
//  * @file invoicePdfService.js
//  * @description توليد PDF احترافي لفاتورة بيع باستخدام pdfnative
//  *
//  * ✅ v2.0 (2026-12-08): تحسينات احترافية شاملة
//  * - عنوان الشركة كبير وواضح
//  * - اللوغو على اليمين (بجانب العنوان في ترتيب RTL)
//  * - الجدول مرن مع تكرار الرأس (repeatHeader)
//  * - إجمالي كبير ومميز (heading منفصل)
//  * - بيانات البنك + QR كبيرة وواضحة أسفل الفوتر
//  * - إصلاح "العمل" → "العميل" و "المنبقي" → "المتبقي"
//  * - إزالة تكرار النصوص في رؤوس الجداول
//  */

// import { readFileSync, existsSync } from 'node:fs';
// import path from 'node:path';

// // ✅ تسجيل الخط العربي
// registerFonts({
//   ar: () => import('pdfnative/fonts/noto-arabic-data.js'),
// });

// export async function generateInvoicePdf(invoice, company) {
//   // 1. تحميل الخط العربي
//   const arabicFont = await loadFontData('ar');
//   if (!arabicFont) {
//     throw new Error('فشل تحميل الخط العربي (Noto Sans Arabic).');
//   }

//   // 2. تحميل الشعار والـ QR
//   let logoBytes = null;
//   let qrBytes = null;

//   try {
//     const logoPath = path.resolve(process.cwd(), '../frontend/public/logo-flat.png');
//     if (existsSync(logoPath)) logoBytes = readFileSync(logoPath);
//   } catch (err) {
//     console.warn('⚠️ الشعار غير موجود:', err.message);
//   }

//   try {
//     const qrPath = path.resolve(process.cwd(), '../frontend/public/icons/bankak_qr-flat.png');
//     if (existsSync(qrPath)) qrBytes = readFileSync(qrPath);
//   } catch (err) {
//     console.warn('⚠️ QR غير موجود:', err.message);
//   }

//   // 3. صفوف الأصناف (بأسماء واضحة + منع تكرار النص)
//   const itemsRows = (invoice.items || []).map((item, index) => {
//     const itemName = item.item?.tradeName || item.item?.scientificName || '—';
//     return {
//       cells: [
//         String(index + 1),
//         itemName,
//         item.expiry ? formatDate(item.expiry) : '—',
//         String(item.quantity),
//         item.unit || '—',
//         formatCurrency(item.unitPrice),
//         formatCurrency(item.total),
//       ],
//       type: 'default',
//     };
//   });

//   // 4. صفوف الملخص (بدون الإجمالي — سنستخدم heading للإجمالي)
//   const summaryRows = [
//     { cells: ['المجموع الفرعي', formatCurrency(invoice.subtotal)], type: 'default' },
//     ...(invoice.discount?.computedAmount > 0 ? [{
//       cells: [
//         `خصم${invoice.discount.type === 'percentage' ? ` (${invoice.discount.value}%)` : ''}`,
//         `-${formatCurrency(invoice.discount.computedAmount)}`
//       ],
//       type: 'default'
//     }] : []),
//     ...(invoice.taxAmount > 0 ? [{
//       cells: [`ضريبة (${invoice.taxRate}%)`, formatCurrency(invoice.taxAmount)],
//       type: 'default'
//     }] : []),
//     { cells: ['المدفوع', formatCurrency(invoice.paidAmount || 0)], type: 'default' },
//     { cells: ['المتبقي', formatCurrency(invoice.remainingAmount || 0)], type: 'credit' },
//   ];

//   // 5. بناء الكتل
//   const blocks = [
//     // ═══════════════════════════════════════════════════════
//     // الهيدر: اللوغو على اليمين (بجانب العنوان في RTL)
//     // ═══════════════════════════════════════════════════════
//     ...(logoBytes ? [{
//       type: 'image',
//       data: logoBytes,
//       width: 100,
//       align: 'right', // ✅ على اليمين بدل center
//       alt: 'شعار الشركة',
//     }] : []),

//     // اسم الشركة — كبير جداً وواضح
//     {
//       type: 'heading',
//       text: company.name || 'شركة توب فارما التجارية لتوزيع الأدوية',
//       level: 1,
//       align: 'right', // ✅ محاذاة يمين
//     },

//     // الوصف — أكبر من قبل
//     {
//       type: 'paragraph',
//       text: company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك',
//       align: 'right',
//       fontSize: 12,
//     },

//     // الاتصال — أكبر من قبل
//     {
//       type: 'paragraph',
//       text: `هاتف: ${company.phone || '—'}${company.address ? ` | ${company.address}` : ''}`,
//       align: 'right',
//       fontSize: 10,
//     },

//     { type: 'spacer', height: 20 },

//     // ═══════════════════════════════════════════════════════
//     // بيانات الفاتورة والعميل
//     // ═══════════════════════════════════════════════════════
//     {
//       type: 'table',
//       headers: ['البيان', 'القيمة', 'البيان', 'القيمة'],
//       rows: [
//         { cells: ['رقم الفاتورة:', invoice.invoiceNumber, 'التاريخ:', formatDate(invoice.invoiceDate)], type: 'default' },
//         // ✅ إصلاح "العمل" → "العميل"
//         { cells: ['العميل:', invoice.pharmacy?.name || '—', 'الهاتف:', invoice.pharmacy?.phone || '—'], type: 'default' },
//         { cells: ['المندوب:', invoice.salesRep?.name || '—', 'المخزن:', invoice.warehouse?.name || '—'], type: 'default' },
//       ],
//       columns: [
//         { f: 0.15, a: 'r' },
//         { f: 0.35, a: 'r' },
//         { f: 0.15, a: 'r' },
//         { f: 0.35, a: 'r' },
//       ],
//       zebra: false,
//       fontSize: 11, // ✅ من 9 إلى 11
//     },

//     { type: 'spacer', height: 20 },

//     // ═══════════════════════════════════════════════════════
//     // جدول الأصناف — مرن مع تكرار الرأس
//     // ═══════════════════════════════════════════════════════
//     {
//       type: 'table',
//       headers: ['م', 'الصنف', 'الصلاحية', 'الكمية', 'الوحدة', 'السعر', 'الإجمالي'],
//       rows: itemsRows,
//       columns: [
//         { f: 0.05, a: 'c' },  // #
//         { f: 0.28, a: 'r' },  // الصنف (مساحة أكبر)
//         { f: 0.13, a: 'c' },  // الصلاحية
//         { f: 0.08, a: 'c' },  // الكمية
//         { f: 0.09, a: 'c' },  // الوحدة
//         { f: 0.18, a: 'l' },  // السعر
//         { f: 0.19, a: 'l' },  // الإجمالي
//       ],
//       repeatHeader: true, // ✅ تكرار الرأس في كل صفحة
//       zebra: true,
//       fontSize: 10, // ✅ من 9 إلى 10
//     },

//     { type: 'spacer', height: 25 },

//     // ═══════════════════════════════════════════════════════
//     // الملخص المالي — عنوان + جدول بخط أكبر
//     // ═══════════════════════════════════════════════════════
//     {
//       type: 'heading',
//       text: 'ملخص مالي',
//       level: 3,
//       align: 'right',
//     },
//     {
//       type: 'table',
//       headers: ['البيان', 'القيمة'],
//       rows: summaryRows,
//       columns: [
//         { f: 0.65, a: 'r' },
//         { f: 0.35, a: 'l' },
//       ],
//       zebra: false,
//       fontSize: 12, // ✅ من 10 إلى 12
//     },

//     { type: 'spacer', height: 15 },

//     // ═══════════════════════════════════════════════════════
//     // ✅ الإجمالي النهائي — كبير ومميز (heading level 2)
//     // ═══════════════════════════════════════════════════════
//     {
//       type: 'heading',
//       text: `الإجمالي: ${formatCurrency(invoice.total)} SDG`,
//       level: 2,
//       align: 'center',
//     },

//     { type: 'spacer', height: 20 },

//     // ═══════════════════════════════════════════════════════
//     // طريقة الدفع + التوقيع
//     // ═══════════════════════════════════════════════════════
//     {
//       type: 'paragraph',
//       text: `طريقة الدفع: ${getPaymentLabel(invoice.paymentType)}${isValidDate(invoice.dueDate) ? ` | تاريخ الاستحقاق: ${formatDate(invoice.dueDate)}` : ''}`,
//       align: 'right',
//       fontSize: 11,
//     },

//     { type: 'spacer', height: 20 },

//     {
//       type: 'paragraph',
//       text: `توقيع العميل: ${invoice.pharmacy?.name || '—'}`,
//       align: 'right',
//       fontSize: 11,
//     },

//     { type: 'spacer', height: 30 },

//     // ═══════════════════════════════════════════════════════
//     // ✅ الفوتر: بيانات البنك + QR (كبيرة وواضحة)
//     // ═══════════════════════════════════════════════════════
//     {
//       type: 'paragraph',
//       text: '════════════════════════════════════════',
//       align: 'center',
//       fontSize: 10,
//     },
//     {
//       type: 'paragraph',
//       text: 'بيانات الدفع',
//       align: 'center',
//       fontSize: 13,
//     },
//     { type: 'spacer', height: 8 },
//     {
//       type: 'paragraph',
//       text: `حساب الشركة (بنك): ${company.bankName || '—'}`,
//       align: 'center',
//       fontSize: 13, // ✅ كبير
//     },
//     {
//       type: 'paragraph',
//       text: `رقم الحساب: ${company.bankAccountNumber || '—'}`,
//       align: 'center',
//       fontSize: 13, // ✅ كبير
//     },
//     {
//       type: 'paragraph',
//       text: `باسم: ${company.bankAccountName || company.name || '—'}`,
//       align: 'center',
//       fontSize: 12,
//     },
//     {
//       type: 'paragraph',
//       text: company.address || 'الخرطوم - السودان',
//       align: 'center',
//       fontSize: 10,
//     },

//     { type: 'spacer', height: 12 },

//     {
//       type: 'paragraph',
//       text: 'امسح للدفع عبر تطبيق بنكك',
//       align: 'center',
//       fontSize: 11,
//     },
//     { type: 'spacer', height: 8 },

//     // ✅ QR بحجم كبير
//     ...(qrBytes ? [{
//       type: 'image',
//       data: qrBytes,
//       width: 110, // ✅ من 60 إلى 110
//       align: 'center',
//       alt: 'QR للدفع',
//     }] : []),

//     { type: 'spacer', height: 10 },

//     {
//       type: 'paragraph',
//       text: 'هذا المستند تم توليده آلياً',
//       align: 'center',
//       fontSize: 8,
//     },
//   ];

//   // 6. بناء المستند
//   const pdfBytes = buildDocumentPDFBytes({
//     title: `فاتورة ${invoice.invoiceNumber}`,
//     blocks,
//     fontEntries: [
//       { fontData: arabicFont, fontRef: '/F3', lang: 'ar' },
//     ],
//     pageSize: 'A4',
//     margins: { top: 30, bottom: 30, left: 25, right: 25 },
//   });

//   return pdfBytes;
// }

// // ═══════════════════════════════════════════════════════════
// // دوال مساعدة
// // ═══════════════════════════════════════════════════════════

// function formatCurrency(value) {
//   const num = Number(value) || 0;
//   return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// }

// function formatDate(date) {
//   if (!date) return '—';
//   const d = new Date(date);
//   if (isNaN(d.getTime())) return '—';
//   return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
// }

// function isValidDate(date) {
//   if (!date) return false;
//   const d = new Date(date);
//   if (isNaN(d.getTime())) return false;
//   return d.getFullYear() > 2000;
// }

// function getPaymentLabel(type) {
//   const labels = { cash: 'نقدي', credit: 'آجل', partial: 'جزئي', installments: 'أقساط' };
//   return labels[type] || '—';
// }

/**
 * @file invoicePdfService.js
 * @description معطل مؤقتاً (كان يعتمد على pdfnative غير المثبتة).
 * TODO: إعادة التفعيل عند الحاجة.
 */

// تصدير وهمي لمنع أخطاء الاستيراد
export const generateInvoicePdf = async () => {
  throw new Error('Invoice PDF service is currently disabled. Use browser print instead.');
};

// أي دوال أخرى قد تكون مستوردة (أضفها إن لزم)
export default { generateInvoicePdf };