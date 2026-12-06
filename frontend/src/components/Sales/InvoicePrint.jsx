/**
 * @file InvoicePrint.jsx
 * @description قالب طباعة الفاتورة (A4) — v11.1 (2026-12-06)
 * ✅ v11.1:
 * - RTL كما كان (لم يُلمس الاتجاه).
 * - حجم الخط الأساسي: 12px (كان 10px).
 * - حجم اللوجو: 70px (كان 65px).
 * - عنوان الشركة: 22px (كان 18px).
 * - الفوتر: لا ينتقل للصفحة التالية + محتوى أوضح (bold).
 * - بيانات الاتصال والحساب البنكي بخط متوسط + bold.
 */

import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import Button from '../UI/Button.jsx';
import { formatCurrency, formatDate } from '../../utils/formatters.js';
import * as cashTransactionsAPI from '../../api/cashTransactionsAPI.js';

const COMPANY_NAME = 'شركة توب فارما التجارية لتوزيع الأدوية';
const FALLBACK_QR = '/icons/bankak_qr.png';
const FALLBACK_TERMS = 'لا تُقبل رد البضاعة بعد أسبوع من تاريخ استلام الفاتورة.\nأي تحويل لحساب غير حساب الشركة غير معتمد.';

function InvoicePrint({ invoice, company, print = {}, onClose }) {
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(true);

  // ✅ استخراج إعدادات الطباعة مع القيم الافتراضية (محدّثة)
  const showWatermark = print.showLogoWatermark !== false;
  const watermarkOpacity = print.watermarkOpacity ?? 0.08;
  const fontSizeBase = print.fontSizeBase ?? 12;      // ✅ 10 → 12
  const logoSize = print.logoSize ?? 95;              // ✅ 65 → 70
  const qrSize = print.qrSize ?? 144;
  const watermarkSizeMm = print.watermarkSize ?? 120;

  useEffect(() => {
    (async () => {
      if (!invoice?._id && !invoice?.id) {
        setPaymentsLoading(false);
        return;
      }
      try {
        const result = await cashTransactionsAPI.getCashTransactions({
          referenceType: 'invoice',
          referenceId: invoice._id || invoice.id,
          limit: 100,
        });
        const list = Array.isArray(result?.data) ? result.data : Array.isArray(result) ? result : [];
        setPayments(list);
      } catch {
        setPayments([]);
      } finally {
        setPaymentsLoading(false);
      }
    })();
  }, [invoice]);

  const { cashPaid, bankPaid } = (() => {
    if (!payments || payments.length === 0) return { cashPaid: invoice.paidAmount || 0, bankPaid: 0 };
    let cash = 0, bank = 0;
    for (const p of payments) {
      if (p.isReversed) continue;
      const amt = Number(p.amount) || 0;
      if (p.method === 'cash') cash += amt;
      else if (p.method === 'bank') bank += amt;
    }
    return { cashPaid: Math.round(cash * 100) / 100, bankPaid: Math.round(bank * 100) / 100 };
  })();

  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = original; };
  }, []);

  const qrPath = company?.qrCodeUrl || FALLBACK_QR;
  const termsText = company?.terms || FALLBACK_TERMS;
  const termsLines = termsText.split('\n').map((s) => s.trim()).filter(Boolean);
  const bankLine = `حساب الشركة (بنك): ${company.bankName || '—'} - ${company.bankAccountNumber || '—'} باسم: ${company.bankAccountName || company.name || COMPANY_NAME}`;

  const handlePrint = () => {
    const logoUrl = company.logoUrl || '/logo.png';
    const absoluteLogoUrl = logoUrl.startsWith('http') ? logoUrl : `${window.location.origin}${logoUrl}`;
    const qrUrl = qrPath.startsWith('http') ? qrPath : `${window.location.origin}${qrPath}`;
    const termsHtml = termsLines.map((t) => `<div>${t}</div>`).join('');

    const itemsRows = (invoice.items || []).map((item, idx) => `
      <tr>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:right;">${item.item?.tradeName || item.item || '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${item.quantity}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatCurrency(item.unitPrice, false)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${item.unit || '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatDate(item.expiry)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatCurrency(item.total, false)}</td>
      </tr>
    `).join('');

    const html = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
        <head>
          <meta charset="UTF-8" />
          <title>فاتورة ${invoice.invoiceNumber}</title>
          <style>
            :root {
              --font-size-base: ${fontSizeBase}px;
              --logo-size: ${logoSize}px;
              --qr-size: ${qrSize}px;
              --watermark-size: ${watermarkSizeMm}mm;
              --watermark-opacity: ${watermarkOpacity};
            }
            * { box-sizing: border-box; margin: 0; padding: 0; }
            @page { size: A4 portrait; margin: 6mm; }
            html, body {
              font-family: 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
              font-size: var(--font-size-base);
              color: #000; background: #fff;
              direction: rtl;
              -webkit-print-color-adjust: exact; print-color-adjust: exact;
            }
            .page { position: relative; width: 100%; height: 285mm; overflow: hidden; display: flex; flex-direction: column; }
            .watermark { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: var(--watermark-size); height: var(--watermark-size); object-fit: contain; opacity: var(--watermark-opacity); filter: grayscale(100%); z-index: 0; pointer-events: none; }
            .content { position: relative; z-index: 1; display: flex; flex-direction: column; flex: 1; min-height: 0; }
            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 5px; margin-bottom: 6px; gap: 6px; }
            .header-logo { width: var(--logo-size); height: calc(var(--logo-size) * 0.7); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
            .header-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
            .header-center { text-align: center; flex: 1; }
            /* ✅ عنوان أكبر */
            .header-center h1 { font-size: calc(var(--font-size-base) + 10px); font-weight: 900; margin: 0; line-height: 1.2; }
            .header-center p { font-size: calc(var(--font-size-base) - 1px); color: #444; margin: 1px 0; font-weight: 700; }
            .header-center .contact { font-size: calc(var(--font-size-base) - 2px); color: #666; margin-top: 1px; font-weight: 700; }
            .invoice-header-text { text-align: center; font-weight: 800; font-size: calc(var(--font-size-base) + 2px); margin-bottom: 5px; }
            .info-grid { border: 1px solid #000; margin-bottom: 6px; font-size: calc(var(--font-size-base) - 1px); }
            .info-row { display: grid; grid-template-columns: 1fr 1.5fr 1fr 1.5fr; border-bottom: 1px solid #000; }
            .info-row:last-child { border-bottom: none; }
            .info-cell { padding: 3px 5px; border-left: 1px solid #000; }
            .info-cell:first-child { border-left: none; }
            .info-label { background: #f3f4f6; font-weight: 800; }
            table.items { width: 100%; border-collapse: collapse; font-size: calc(var(--font-size-base) - 1px); margin-bottom: 6px; }
            table.items th { background: #f3f4f6; font-weight: 800; border: 1px solid #000; padding: 3px 4px; text-align: center; }
            .bottom { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; margin-bottom: 6px; }
            .notes { flex: 1; font-size: calc(var(--font-size-base) - 2px); line-height: 1.5; }
            .notes .title { font-weight: 800; margin-bottom: 2px; }
            .totals { width: 60mm; border: 1px solid #000; font-size: calc(var(--font-size-base) - 1px); }
            .totals-row { display: flex; border-bottom: 1px solid #000; }
            .totals-row:last-child { border-bottom: none; }
            .totals-label { width: 50%; padding: 3px 4px; border-left: 1px solid #000; background: #f3f4f6; font-weight: 800; text-align: center; }
            .totals-value { width: 50%; padding: 3px 4px; text-align: center; }
            /* ✅ الفوتر: لا ينتقل للصفحة التالية */
            .footer { 
              margin-top: auto; 
              border-top: 2px solid #000; 
              padding-top: 6px;
              page-break-inside: avoid;
              break-inside: avoid;
            }
            .footer-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
            .qr-block { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
            .qr-img { width: var(--qr-size); height: var(--qr-size); object-fit: contain; border: 1px solid #d1d5db; border-radius: 6px; background: #fff; padding: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
            .qr-text { font-size: calc(var(--font-size-base) + 1px); line-height: 1.35; text-align: right; }
            .qr-title { font-weight: 900; font-size: calc(var(--font-size-base) + 3px); color: #000; margin-bottom: 1px; }
            .qr-sub { color: #555; font-size: calc(var(--font-size-base) + 1px); font-weight: 700; }
            .qr-inv { color: #333; font-family: monospace; margin-top: 3px; font-size: var(--font-size-base); font-weight: 700; }
            /* ✅ بيانات الشركة + الهواتف + الحساب البنكي (متوسط + bold) */
            .footer-info { text-align: center; font-size: var(--font-size-base); flex: 1; color: #222; line-height: 1.5; font-weight: 700; }
            .footer-info .company-name { font-size: calc(var(--font-size-base) + 3px); font-weight: 900; color: #000; margin-bottom: 2px; }
            .invoice-footer-text { margin-top: 4px; font-weight: 800; font-size: calc(var(--font-size-base) + 1px); }
          </style>
        </head>
        <body>
          <div class="page">
            ${showWatermark ? `<img class="watermark" src="${absoluteLogoUrl}" alt="" onerror="this.style.display='none'" />` : ''}
            <div class="content">
              ${print.invoiceHeader ? `<div class="invoice-header-text">${print.invoiceHeader}</div>` : ''}
              <div class="header">
                <div class="header-logo"><img src="${absoluteLogoUrl}" alt="Logo" onerror="this.style.display='none'" /></div>
                <div class="header-center">
                  <h1>${company.name || COMPANY_NAME}</h1>
                  <p>${company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك'}</p>
                  <div class="contact">
                    هاتف: ${company.phone || '—'} | بريد: ${company.email || '—'}
                    ${company.taxNumber ? ` | ضريبي: ${company.taxNumber}` : ''}
                    ${company.registrationNumber ? ` | س.تجاري: ${company.registrationNumber}` : ''}
                  </div>
                </div>
                <div class="header-logo"><img src="${absoluteLogoUrl}" alt="Logo" onerror="this.style.display='none'" /></div>
              </div>

              <div class="info-grid">
                <div class="info-row">
                  <div class="info-cell info-label">العميل</div>
                  <div class="info-cell">${invoice.pharmacy?.name || '—'}</div>
                  <div class="info-cell info-label">تاريخ الفاتورة</div>
                  <div class="info-cell">${formatDate(invoice.invoiceDate)}</div>
                </div>
                <div class="info-row">
                  <div class="info-cell info-label">العنوان</div>
                  <div class="info-cell">${invoice.pharmacy?.address || '—'}</div>
                  <div class="info-cell info-label">نوع الفاتورة</div>
                  <div class="info-cell">مبيعات</div>
                </div>
                <div class="info-row">
                  <div class="info-cell info-label">المندوب</div>
                  <div class="info-cell">${invoice.salesRep?.name || '—'}</div>
                  <div class="info-cell info-label">رقم الفاتورة</div>
                  <div class="info-cell" style="font-family:monospace;">${invoice.invoiceNumber}</div>
                </div>
              </div>

              <table class="items">
                <thead>
                  <tr>
                    <th style="width:20px;">م</th>
                    <th>البيان</th>
                    <th style="width:40px;">الكمية</th>
                    <th style="width:60px;">سعر الوحدة</th>
                    <th style="width:40px;">الوحدة</th>
                    <th style="width:60px;">الصلاحية</th>
                    <th style="width:60px;">الجملة</th>
                  </tr>
                </thead>
                <tbody>${itemsRows}</tbody>
              </table>

              ${invoice.paymentType === 'installments' && Array.isArray(invoice.installments) && invoice.installments.length > 0 ? `
                <div style="border:1px solid #000;margin-bottom:6px;font-size:calc(var(--font-size-base) - 1px);">
                  <div style="background:#f3f4f6;padding:3px 5px;font-weight:800;border-bottom:1px solid #000;text-align:center;">
                    جدول الأقساط — إجمالي: ${invoice.totalInstallments} قسط
                  </div>
                  <table style="width:100%;border-collapse:collapse;">
                    <thead>
                      <tr style="background:#f9fafb;">
                        <th style="border:1px solid #000;padding:2px 4px;text-align:center;width:30px;">#</th>
                        <th style="border:1px solid #000;padding:2px 4px;text-align:center;">تاريخ الاستحقاق</th>
                        <th style="border:1px solid #000;padding:2px 4px;text-align:center;">المبلغ</th>
                        <th style="border:1px solid #000;padding:2px 4px;text-align:center;">المدفوع</th>
                        <th style="border:1px solid #000;padding:2px 4px;text-align:center;">المتبقي</th>
                        <th style="border:1px solid #000;padding:2px 4px;text-align:center;">الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${invoice.installments.map((inst) => `
                        <tr>
                          <td style="border:1px solid #000;padding:2px 4px;text-align:center;">${inst.index}</td>
                          <td style="border:1px solid #000;padding:2px 4px;text-align:center;">${formatDate(inst.dueDate)}</td>
                          <td style="border:1px solid #000;padding:2px 4px;text-align:center;">${formatCurrency(inst.amount, false)}</td>
                          <td style="border:1px solid #000;padding:2px 4px;text-align:center;">${formatCurrency(inst.paidAmount || 0, false)}</td>
                          <td style="border:1px solid #000;padding:2px 4px;text-align:center;font-weight:700;">${formatCurrency((inst.amount || 0) - (inst.paidAmount || 0), false)}</td>
                          <td style="border:1px solid #000;padding:2px 4px;text-align:center;">${inst.status === 'paid' ? '✓ مدفوع' : inst.status === 'partial' ? '◐ جزئي' : new Date(inst.dueDate) < new Date() ? '✗ متأخر' : '○ معلق'}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              ` : ''}

              <div class="bottom">
                <div class="notes">
                  <div class="title">شروط:</div>
                  ${termsHtml}
                  ${invoice.notes ? `<div style="margin-top:4px;color:#555;"><strong>ملاحظات:</strong> ${invoice.notes}</div>` : ''}
                </div>
                <div class="totals">
                  <div class="totals-row"><div class="totals-label">خصم</div><div class="totals-value">${formatCurrency(invoice.discount?.computedAmount || 0, false)}</div></div>
                  <div class="totals-row"><div class="totals-label">صافي الفاتورة</div><div class="totals-value">${formatCurrency(invoice.total, false)}</div></div>
                  <div class="totals-row"><div class="totals-label">مستلم نقداً</div><div class="totals-value">${formatCurrency(cashPaid, false)}</div></div>
                  <div class="totals-row"><div class="totals-label">مستلم بالبنك</div><div class="totals-value">${formatCurrency(bankPaid, false)}</div></div>
                  <div class="totals-row"><div class="totals-label">آجل الفاتورة</div><div class="totals-value" style="font-weight:800;">${formatCurrency(invoice.remainingAmount, false)}</div></div>
                </div>
              </div>

              <div class="footer">
                <div class="footer-row">
                  <div class="qr-block">
                    <img class="qr-img" src="${qrUrl}" alt="QR Bankak" onerror="this.style.display='none'" />
                    <div class="qr-text">
                      <div class="qr-title">امسح للدفع</div>
                      <div class="qr-sub">عبر تطبيق بنكك</div>
                      <div class="qr-inv">${invoice.invoiceNumber}</div>
                    </div>
                  </div>
                  <div class="footer-info">
                    <div class="company-name">${company.name || COMPANY_NAME}</div>
                    <div>${bankLine}</div>
                    <div>للاتصال: ${company.phone || '—'} | البريد الإلكتروني: ${company.email || '—'}</div>
                    <div>${company.address || '—'}</div>
                    ${print.invoiceFooter ? `<div class="invoice-footer-text">${print.invoiceFooter}</div>` : ''}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <script>window.onload = function() { setTimeout(function() { window.print(); }, 300); };</script>
        </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (!printWindow) { alert('يرجى السماح بالنوافذ المنبثقة للطباعة.'); return; }
    printWindow.document.write(html);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className="min-h-full flex flex-col items-center py-4 px-2">
        <div className="w-full max-w-[210mm] sticky top-0 z-10 flex justify-between items-center bg-white p-3 rounded-t-lg shadow-md mb-2 print:hidden">
          <h3 className="font-bold text-lg text-neutral-900">معاينة الفاتورة</h3>
          <div className="flex gap-2">
            <Button variant="primary" onClick={handlePrint} icon={Printer}>طباعة</Button>
            {onClose && <Button variant="ghost" onClick={onClose} icon={X}>إغلاق</Button>}
          </div>
        </div>

        <div className="relative bg-white text-black w-full max-w-[210mm] shadow-xl p-6 flex flex-col" dir="rtl" style={{ minHeight: '297mm', fontSize: `${fontSizeBase}px` }}>
          {showWatermark && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
              <img src={company.logoUrl || '/logo.png'} alt="Watermark" style={{ width: `${watermarkSizeMm * 3.779}px`, height: `${watermarkSizeMm * 3.779}px`, objectFit: 'contain', opacity: watermarkOpacity, filter: 'grayscale(100%)' }} onError={(e) => { e.target.style.display = 'none'; }} />
            </div>
          )}

          <div className="relative z-10 flex flex-col flex-1">
            {print.invoiceHeader && <div className="text-center font-extrabold text-[13px] mb-2">{print.invoiceHeader}</div>}
            
            <div className="flex justify-between items-center border-b-2 border-black pb-2 mb-3 gap-2">
              <div style={{ width: `${logoSize}px`, height: `${logoSize * 0.7}px` }} className="flex items-center justify-center">
                <img src={company.logoUrl || '/logo.png'} alt="Logo" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none'; }} />
              </div>
              <div className="text-center flex-1">
                <h1 className="text-[22px] font-black leading-tight">{company.name || COMPANY_NAME}</h1>
                <p className="text-[11px] text-neutral-700 font-bold">{company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك'}</p>
                <div className="text-[10px] text-neutral-700 font-bold mt-0.5">
                  هاتف: {company.phone || '—'} | بريد: {company.email || '—'}
                  {company.taxNumber ? ` | ضريبي: ${company.taxNumber}` : ''}
                  {company.registrationNumber ? ` | س.تجاري: ${company.registrationNumber}` : ''}
                </div>
              </div>
              <div style={{ width: `${logoSize}px`, height: `${logoSize * 0.7}px` }} className="flex items-center justify-center">
                <img src={company.logoUrl || '/logo.png'} alt="Logo" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none'; }} />
              </div>
            </div>

            <div className="border border-black rounded mb-3 text-[12px]">
              <div className="grid grid-cols-4 border-b border-black">
                <div className="p-1.5 border-l border-black font-extrabold bg-neutral-100">العميل</div>
                <div className="p-1.5 border-l border-black font-bold">{invoice.pharmacy?.name || '—'}</div>
                <div className="p-1.5 border-l border-black font-extrabold bg-neutral-100">تاريخ الفاتورة</div>
                <div className="p-1.5 font-bold">{formatDate(invoice.invoiceDate)}</div>
              </div>
              <div className="grid grid-cols-4 border-b border-black">
                <div className="p-1.5 border-l border-black font-extrabold bg-neutral-100">العنوان</div>
                <div className="p-1.5 border-l border-black font-bold">{invoice.pharmacy?.address || '—'}</div>
                <div className="p-1.5 border-l border-black font-extrabold bg-neutral-100">نوع الفاتورة</div>
                <div className="p-1.5 font-bold">مبيعات</div>
              </div>
              <div className="grid grid-cols-4">
                <div className="p-1.5 border-l border-black font-extrabold bg-neutral-100">المندوب</div>
                <div className="p-1.5 border-l border-black font-bold">{invoice.salesRep?.name || '—'}</div>
                <div className="p-1.5 border-l border-black font-extrabold bg-neutral-100">رقم الفاتورة</div>
                <div className="p-1.5 font-mono font-bold">{invoice.invoiceNumber}</div>
              </div>
            </div>

            <table className="w-full border-collapse border border-black text-[12px] mb-3">
              <thead>
                <tr className="bg-neutral-100">
                  <th className="border border-black p-1 w-8 font-extrabold">م</th>
                  <th className="border border-black p-1 font-extrabold">البيان</th>
                  <th className="border border-black p-1 w-14 font-extrabold">الكمية</th>
                  <th className="border border-black p-1 w-20 font-extrabold">سعر الوحدة</th>
                  <th className="border border-black p-1 w-14 font-extrabold">الوحدة</th>
                  <th className="border border-black p-1 w-20 font-extrabold">الصلاحية</th>
                  <th className="border border-black p-1 w-20 font-extrabold">الجملة</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items?.map((item, idx) => (
                  <tr key={idx}>
                    <td className="border border-black p-1 text-center font-bold">{idx + 1}</td>
                    <td className="border border-black p-1 pr-2 text-right font-bold">{item.item?.tradeName || item.item}</td>
                    <td className="border border-black p-1 text-center font-bold">{item.quantity}</td>
                    <td className="border border-black p-1 text-center font-bold">{formatCurrency(item.unitPrice, false)}</td>
                    <td className="border border-black p-1 text-center font-bold">{item.unit || '—'}</td>
                    <td className="border border-black p-1 text-center font-bold">{formatDate(item.expiry)}</td>
                    <td className="border border-black p-1 text-center font-bold">{formatCurrency(item.total, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {invoice.paymentType === 'installments' && Array.isArray(invoice.installments) && invoice.installments.length > 0 && (
              <div className="border border-black rounded mb-3">
                <div className="bg-neutral-100 p-1.5 border-b border-black text-[12px] font-extrabold text-center">جدول الأقساط — {invoice.totalInstallments} قسط</div>
                <table className="w-full text-[12px] border-collapse">
                  <thead>
                    <tr className="bg-neutral-50">
                      <th className="border border-black p-1 text-center w-8 font-extrabold">#</th>
                      <th className="border border-black p-1 text-center font-extrabold">تاريخ الاستحقاق</th>
                      <th className="border border-black p-1 text-center font-extrabold">المبلغ</th>
                      <th className="border border-black p-1 text-center font-extrabold">المدفوع</th>
                      <th className="border border-black p-1 text-center font-extrabold">المتبقي</th>
                      <th className="border border-black p-1 text-center font-extrabold">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.installments.map((inst) => {
                      const isOverdue = inst.status !== 'paid' && new Date(inst.dueDate) < new Date();
                      return (
                        <tr key={inst.index} className={isOverdue ? 'bg-danger-50' : ''}>
                          <td className="border border-black p-1 text-center font-bold">{inst.index}</td>
                          <td className="border border-black p-1 text-center font-bold">{formatDate(inst.dueDate)}</td>
                          <td className="border border-black p-1 text-center numeric font-bold">{formatCurrency(inst.amount, false)}</td>
                          <td className="border border-black p-1 text-center numeric font-bold text-success-700">{formatCurrency(inst.paidAmount || 0, false)}</td>
                          <td className="border border-black p-1 text-center numeric font-bold text-danger-700">{formatCurrency((inst.amount || 0) - (inst.paidAmount || 0), false)}</td>
                          <td className="border border-black p-1 text-center font-bold">{inst.status === 'paid' ? '✓ مدفوع' : inst.status === 'partial' ? '◐ جزئي' : isOverdue ? '✗ متأخر' : '○ معلق'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-between items-start gap-3 mb-3">
              <div className="flex-1 text-[12px] space-y-1">
                <p className="font-extrabold">شروط:</p>
                {termsLines.map((line, i) => <p key={i} className="text-[11px] font-bold">{line}</p>)}
                {invoice.notes && <p className="text-[11px] text-neutral-700 mt-1 font-bold"><strong>ملاحظات:</strong> {invoice.notes}</p>}
              </div>
              <div className="w-64 border border-black text-[12px]">
                <div className="flex border-b border-black"><div className="w-1/2 p-1 border-l border-black font-extrabold bg-neutral-100 text-center">خصم</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(invoice.discount?.computedAmount || 0, false)}</div></div>
                <div className="flex border-b border-black"><div className="w-1/2 p-1 border-l border-black font-extrabold bg-neutral-100 text-center">صافي الفاتورة</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(invoice.total, false)}</div></div>
                <div className="flex border-b border-black"><div className="w-1/2 p-1 border-l border-black font-extrabold bg-neutral-100 text-center">مستلم نقداً</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(cashPaid, false)}</div></div>
                <div className="flex border-b border-black"><div className="w-1/2 p-1 border-l border-black font-extrabold bg-neutral-100 text-center">مستلم بالبنك</div><div className="w-1/2 p-1 text-center font-bold">{formatCurrency(bankPaid, false)}</div></div>
                <div className="flex"><div className="w-1/2 p-1 border-l border-black font-extrabold bg-neutral-100 text-center">آجل الفاتورة</div><div className="w-1/2 p-1 text-center font-black">{formatCurrency(invoice.remainingAmount, false)}</div></div>
              </div>
            </div>

            <div className="border-t-2 border-black pt-2 mt-auto">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-shrink-0">
                  <img src={qrPath} alt="QR للدفع عبر بنكك" style={{ width: `${qrSize}px`, height: `${qrSize}px` }} className="object-contain border border-neutral-300 rounded-md bg-white p-1 shadow-sm" onError={(e) => { e.target.style.display = 'none'; }} />
                  <div className="text-[13px] leading-tight">
                    <p className="font-black text-neutral-900 text-[15px]">امسح للدفع</p>
                    <p className="text-neutral-700 text-[12px] font-bold">عبر تطبيق بنكك</p>
                    <p className="text-neutral-600 font-mono mt-1 text-[11px] font-bold">{invoice.invoiceNumber}</p>
                  </div>
                </div>
                <div className="text-center text-[12px] text-neutral-800 flex-1 font-bold">
                  <p className="font-black text-[14px]">{company.name || COMPANY_NAME}</p>
                  <p>{bankLine}</p>
                  <p>للاتصال: {company.phone || '—'} | البريد الإلكتروني: {company.email || '—'}</p>
                  <p>{company.address || '—'}</p>
                  {print.invoiceFooter && <p className="font-extrabold mt-1 text-[13px]">{print.invoiceFooter}</p>}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default InvoicePrint;