/**
 * @file PurchaseReceiptPrint.jsx
 * @description
 * قالب طباعة إيصال الاستلام (A4) — #4.
 *
 * ✅ جديد (2026-11-18).
 *
 * الميزات:
 * - ترويسة الشركة (لوغو + اسم + اتصال)
 * - بيانات المورد (اسم، فاتورة، تاريخ، مخزن)
 * - جدول البنود (الصنف، الدفعة، الصلاحية، الكمية، **البونص**، الوحدة، التكلفة، الإجمالي)
 * - عمود البونص بارز (خلفية خضراء)
 * - تذييل البونص: إجمالي البونص
 * - الشروط والملاحظات
 * - توقيعات (المستلم + المورد)
 */

import { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import Button from '../UI/Button.jsx';
import { formatCurrency, formatDate, formatNumber } from '../../utils/formatters.js';

const COMPANY_NAME = 'شركة توب فارما التجارية لتوزيع الأدوية';

function PurchaseReceiptPrint({ receipt, company = {}, onClose }) {
  // منع تمرير الصفحة خلف المعاينة
  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = original;
    };
  }, []);

  const handlePrint = () => {
    const logoUrl = company.logoUrl || '/logo.png';
    const absoluteLogoUrl = logoUrl.startsWith('http')
      ? logoUrl
      : `${window.location.origin}${logoUrl}`;

    const itemsRows = (receipt.items || []).map((item, idx) => `
      <tr>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:right;">${item.item?.tradeName || item.itemName || '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;font-family:monospace;font-size:8px;">${item.batch || '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatDate(item.expiry)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatNumber(item.quantity, 2)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;background:#dcfce7;font-weight:700;color:#166534;">${item.bonusQuantity ? formatNumber(item.bonusQuantity, 2) : '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${item.unit || '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatCurrency(item.unitCost, false)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatCurrency(item.total, false)}</td>
      </tr>
    `).join('');

    const html = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
        <head>
          <meta charset="UTF-8" />
          <title>إيصال استلام ${receipt.receiptNumber}</title>
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            @page { size: A4 portrait; margin: 6mm; }
            html, body {
              font-family: 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
              font-size: 10px;
              color: #000;
              background: #fff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .page {
              position: relative;
              width: 100%;
              height: 285mm;
              overflow: hidden;
              display: flex;
              flex-direction: column;
            }
            .watermark {
              position: absolute;
              top: 50%; left: 50%;
              transform: translate(-50%, -50%);
              width: 120mm; height: 120mm;
              object-fit: contain;
              opacity: 0.035;
              filter: grayscale(100%);
              z-index: 0;
              pointer-events: none;
            }
            .content { position: relative; z-index: 1; display: flex; flex-direction: column; flex: 1; min-height: 0; }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 2px solid #000;
              padding-bottom: 5px;
              margin-bottom: 6px;
              gap: 6px;
            }
            .header-logo { width: 65px; height: 45px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
            .header-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
            .header-center { text-align: center; flex: 1; }
            .header-center h1 { font-size: 14px; font-weight: 800; margin: 0; }
            .header-center p { font-size: 9px; color: #444; margin: 1px 0; }
            .header-center .contact { font-size: 8px; color: #666; margin-top: 1px; }
            .title-badge { text-align: center; background: #1E40AF; color: #fff; padding: 3px; font-weight: 700; font-size: 11px; margin-bottom: 4px; }
            .info-grid { border: 1px solid #000; margin-bottom: 6px; font-size: 9px; }
            .info-row { display: grid; grid-template-columns: 1fr 1.5fr 1fr 1.5fr; border-bottom: 1px solid #000; }
            .info-row:last-child { border-bottom: none; }
            .info-cell { padding: 3px 5px; border-left: 1px solid #000; }
            .info-cell:first-child { border-left: none; }
            .info-label { background: #f3f4f6; font-weight: 700; }
            table.items { width: 100%; border-collapse: collapse; font-size: 9px; margin-bottom: 6px; }
            table.items th { background: #f3f4f6; font-weight: 700; border: 1px solid #000; padding: 3px 4px; text-align: center; }
            table.items th.bonus-col { background: #dcfce7; color: #166534; }
            .bonus-summary {
              display: flex;
              justify-content: center;
              align-items: center;
              gap: 12px;
              background: #dcfce7;
              border: 1px solid #16a34a;
              padding: 4px 8px;
              margin-bottom: 6px;
              font-size: 10px;
              color: #166534;
            }
            .bonus-summary strong { font-size: 12px; }
            .bottom { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; margin-bottom: 6px; }
            .notes { flex: 1; font-size: 8px; line-height: 1.5; }
            .notes .title { font-weight: 700; margin-bottom: 2px; }
            .totals { width: 60mm; border: 1px solid #000; font-size: 9px; }
            .totals-row { display: flex; border-bottom: 1px solid #000; }
            .totals-row:last-child { border-bottom: none; }
            .totals-label { width: 50%; padding: 3px 4px; border-left: 1px solid #000; background: #f3f4f6; font-weight: 700; text-align: center; }
            .totals-value { width: 50%; padding: 3px 4px; text-align: center; }
            .signatures { display: flex; justify-content: space-around; margin-top: 10px; font-size: 9px; }
            .signature-box { text-align: center; width: 60mm; }
            .signature-line { border-bottom: 1px solid #000; height: 20px; margin-bottom: 2px; }
            .footer { margin-top: auto; border-top: 1px solid #000; padding-top: 4px; text-align: center; font-size: 8px; color: #333; }
          </style>
        </head>
        <body>
          <div class="page">
            <img class="watermark" src="${absoluteLogoUrl}" alt="" onerror="this.style.display='none'" />
            <div class="content">
              <div class="header">
                <div class="header-logo"><img src="${absoluteLogoUrl}" alt="Logo" onerror="this.style.display='none'" /></div>
                <div class="header-center">
                  <h1>${company.name || COMPANY_NAME}</h1>
                  <p>${company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك'}</p>
                  <div class="contact">هاتف: ${company.phone || '—'} | بريد: ${company.email || '—'}</div>
                </div>
                <div class="header-logo"><img src="${absoluteLogoUrl}" alt="Logo" onerror="this.style.display='none'" /></div>
              </div>

              <div class="title-badge">إيصال استلام بضاعة</div>

              <div class="info-grid">
                <div class="info-row">
                  <div class="info-cell info-label">المورد</div>
                  <div class="info-cell">${receipt.supplier?.name || '—'}</div>
                  <div class="info-cell info-label">رقم الإيصال</div>
                  <div class="info-cell" style="font-family:monospace;font-weight:700;">${receipt.receiptNumber}</div>
                </div>
                <div class="info-row">
                  <div class="info-cell info-label">فاتورة المورد</div>
                  <div class="info-cell">${receipt.supplierInvoiceNumber || '—'}</div>
                  <div class="info-cell info-label">تاريخ الاستلام</div>
                  <div class="info-cell">${formatDate(receipt.receiptDate)}</div>
                </div>
                <div class="info-row">
                  <div class="info-cell info-label">المخزن</div>
                  <div class="info-cell">${receipt.warehouse?.name || '—'}</div>
                  <div class="info-cell info-label">الحالة</div>
                  <div class="info-cell">${receipt.status === 'received' ? '✓ مستلم' : receipt.status === 'cancelled' ? '✗ ملغى' : '○ مسودة'}</div>
                </div>
              </div>

              <table class="items">
                <thead>
                  <tr>
                    <th style="width:20px;">م</th>
                    <th>الصنف</th>
                    <th style="width:55px;">الدفعة</th>
                    <th style="width:55px;">الصلاحية</th>
                    <th style="width:45px;">الكمية</th>
                    <th style="width:45px;" class="bonus-col">بونص</th>
                    <th style="width:45px;">الوحدة</th>
                    <th style="width:50px;">التكلفة</th>
                    <th style="width:55px;">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>${itemsRows}</tbody>
              </table>

              ${receipt.bonusTotal > 0 ? `
                <div class="bonus-summary">
                  <span>🎁 إجمالي البونص:</span>
                  <strong>${formatNumber(receipt.bonusTotal, 2)}</strong>
                  <span>وحدة</span>
                </div>
              ` : ''}

              <div class="bottom">
                <div class="notes">
                  <div class="title">ملاحظات:</div>
                  <div>${receipt.notes || '—'}</div>
                  ${(receipt.items || []).some(it => it.bonusPolicy) ? `
                    <div style="margin-top:4px;color:#166534;font-weight:700;">سياسات البونص:</div>
                    ${(receipt.items || []).filter(it => it.bonusPolicy).map(it => `<div style="color:#166534;font-size:8px;">• ${it.item?.tradeName || it.itemName}: ${it.bonusPolicy}</div>`).join('')}
                  ` : ''}
                </div>
                <div class="totals">
                  <div class="totals-row">
                    <div class="totals-label">المجموع الفرعي</div>
                    <div class="totals-value">${formatCurrency(receipt.subtotal || 0, false)}</div>
                  </div>
                  <div class="totals-row">
                    <div class="totals-label">خصم</div>
                    <div class="totals-value">${formatCurrency(receipt.discount || 0, false)}</div>
                  </div>
                  <div class="totals-row">
                    <div class="totals-label">ضريبة (${receipt.taxRate || 0}%)</div>
                    <div class="totals-value">${formatCurrency(receipt.taxAmount || 0, false)}</div>
                  </div>
                  <div class="totals-row">
                    <div class="totals-label" style="background:#dbeafe;">الإجمالي</div>
                    <div class="totals-value" style="font-weight:700;">${formatCurrency(receipt.total || 0, false)}</div>
                  </div>
                  <div class="totals-row">
                    <div class="totals-label">المدفوع</div>
                    <div class="totals-value">${formatCurrency(receipt.paidAmount || 0, false)}</div>
                  </div>
                  <div class="totals-row">
                    <div class="totals-label">المتبقي</div>
                    <div class="totals-value" style="font-weight:700;color:#b91c1c;">${formatCurrency(receipt.remainingAmount || 0, false)}</div>
                  </div>
                </div>
              </div>

              <div class="signatures">
                <div class="signature-box">
                  <div class="signature-line"></div>
                  <div>توقيع المستلم</div>
                </div>
                <div class="signature-box">
                  <div class="signature-line"></div>
                  <div>توقيع المورد</div>
                </div>
              </div>

              <div class="footer">
                <div style="font-weight:700;color:#000;font-size:10px;">${company.name || COMPANY_NAME}</div>
                <div>${company.address || '—'}</div>
                <div>للاتصال: ${company.phone || '—'} | ${company.email || '—'}</div>
              </div>
            </div>
          </div>
          <script>window.onload = function() { setTimeout(function() { window.print(); }, 300); };</script>
        </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('يرجى السماح بالنوافذ المنبثقة للطباعة.');
      return;
    }
    printWindow.document.write(html);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className="min-h-full flex flex-col items-center py-4 px-2">
        <div className="w-full max-w-[210mm] sticky top-0 z-10 flex justify-between items-center bg-white p-3 rounded-t-lg shadow-md mb-2">
          <h3 className="font-bold text-lg text-neutral-900">معاينة إيصال الاستلام</h3>
          <div className="flex gap-2">
            <Button variant="primary" onClick={handlePrint} icon={Printer}>طباعة</Button>
            {onClose && <Button variant="ghost" onClick={onClose} icon={X}>إغلاق</Button>}
          </div>
        </div>

        <div className="relative bg-white text-black w-full max-w-[210mm] shadow-xl p-6" dir="rtl" style={{ minHeight: '297mm' }}>
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
            <img src={company.logoUrl || '/logo.png'} alt="Watermark" className="w-[200px] h-[200px] object-contain" style={{ opacity: 0.04, filter: 'grayscale(100%)' }} onError={(e) => { e.target.style.display = 'none'; }} />
          </div>

          <div className="relative z-10 flex flex-col" style={{ minHeight: '285mm' }}>
            {/* Header */}
            <div className="flex justify-between items-center border-b-2 border-black pb-2 mb-2 gap-2">
              <div className="w-20 h-14 flex items-center justify-center">
                <img src={company.logoUrl || '/logo.png'} alt="Logo" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none'; }} />
              </div>
              <div className="text-center flex-1">
                <h1 className="text-lg font-bold">{company.name || COMPANY_NAME}</h1>
                <p className="text-xs text-neutral-600">{company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك'}</p>
                <div className="text-[10px] text-neutral-500 mt-0.5">هاتف: {company.phone || '—'} | بريد: {company.email || '—'}</div>
              </div>
              <div className="w-20 h-14 flex items-center justify-center">
                <img src={company.logoUrl || '/logo.png'} alt="Logo" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none'; }} />
              </div>
            </div>

            {/* Title Badge */}
            <div className="text-center bg-primary-800 text-white py-1.5 font-bold text-sm mb-2">
              إيصال استلام بضاعة
            </div>

            {/* Info Grid */}
            <div className="border border-black rounded mb-2 text-xs">
              <div className="grid grid-cols-4 border-b border-black">
                <div className="p-1.5 border-l border-black font-bold bg-neutral-100">المورد</div>
                <div className="p-1.5 border-l border-black">{receipt.supplier?.name || '—'}</div>
                <div className="p-1.5 border-l border-black font-bold bg-neutral-100">رقم الإيصال</div>
                <div className="p-1.5 font-mono font-bold">{receipt.receiptNumber}</div>
              </div>
              <div className="grid grid-cols-4 border-b border-black">
                <div className="p-1.5 border-l border-black font-bold bg-neutral-100">فاتورة المورد</div>
                <div className="p-1.5 border-l border-black">{receipt.supplierInvoiceNumber || '—'}</div>
                <div className="p-1.5 border-l border-black font-bold bg-neutral-100">تاريخ الاستلام</div>
                <div className="p-1.5">{formatDate(receipt.receiptDate)}</div>
              </div>
              <div className="grid grid-cols-4">
                <div className="p-1.5 border-l border-black font-bold bg-neutral-100">المخزن</div>
                <div className="p-1.5 border-l border-black">{receipt.warehouse?.name || '—'}</div>
                <div className="p-1.5 border-l border-black font-bold bg-neutral-100">الحالة</div>
                <div className="p-1.5">{receipt.status === 'received' ? '✓ مستلم' : receipt.status === 'cancelled' ? '✗ ملغى' : '○ مسودة'}</div>
              </div>
            </div>

            {/* Items Table */}
            <table className="w-full border-collapse border border-black text-xs mb-2">
              <thead>
                <tr className="bg-neutral-100">
                  <th className="border border-black p-1 w-8">م</th>
                  <th className="border border-black p-1">الصنف</th>
                  <th className="border border-black p-1 w-20">الدفعة</th>
                  <th className="border border-black p-1 w-20">الصلاحية</th>
                  <th className="border border-black p-1 w-14">الكمية</th>
                  <th className="border border-black p-1 w-14 bg-success-100 text-success-900">بونص</th>
                  <th className="border border-black p-1 w-14">الوحدة</th>
                  <th className="border border-black p-1 w-20">التكلفة</th>
                  <th className="border border-black p-1 w-20">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {receipt.items?.map((item, idx) => (
                  <tr key={idx}>
                    <td className="border border-black p-1 text-center">{idx + 1}</td>
                    <td className="border border-black p-1 pr-2 text-right">{item.item?.tradeName || item.itemName}</td>
                    <td className="border border-black p-1 text-center font-mono text-[10px]">{item.batch}</td>
                    <td className="border border-black p-1 text-center">{formatDate(item.expiry)}</td>
                    <td className="border border-black p-1 text-center numeric">{formatNumber(item.quantity, 2)}</td>
                    <td className="border border-black p-1 text-center numeric font-bold bg-success-50 text-success-800">
                      {item.bonusQuantity ? formatNumber(item.bonusQuantity, 2) : '—'}
                    </td>
                    <td className="border border-black p-1 text-center">{item.unit || '—'}</td>
                    <td className="border border-black p-1 text-center numeric">{formatCurrency(item.unitCost, false)}</td>
                    <td className="border border-black p-1 text-center numeric font-bold">{formatCurrency(item.total, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Bonus Summary */}
            {receipt.bonusTotal > 0 && (
              <div className="flex items-center justify-center gap-3 bg-success-100 border border-success-500 px-3 py-1.5 mb-2">
                <span className="text-sm text-success-900">🎁 إجمالي البونص:</span>
                <span className="text-lg font-bold numeric text-success-900">{formatNumber(receipt.bonusTotal, 2)}</span>
                <span className="text-xs text-success-700">وحدة</span>
              </div>
            )}

            {/* Bottom: Notes + Totals */}
            <div className="flex justify-between items-start gap-3 mb-2">
              <div className="flex-1 text-xs space-y-1">
                <p className="font-bold">ملاحظات:</p>
                <p className="text-[10px] text-neutral-700">{receipt.notes || '—'}</p>
                {(receipt.items || []).some(it => it.bonusPolicy) && (
                  <div className="text-[10px] text-success-800 space-y-0.5 mt-1">
                    <p className="font-bold">سياسات البونص:</p>
                    {(receipt.items || []).filter(it => it.bonusPolicy).map((it, i) => (
                      <p key={i}>• {it.item?.tradeName || it.itemName}: {it.bonusPolicy}</p>
                    ))}
                  </div>
                )}
              </div>
              <div className="w-64 border border-black text-xs">
                <div className="flex border-b border-black">
                  <div className="w-1/2 p-1 border-l border-black font-bold bg-neutral-100 text-center">المجموع الفرعي</div>
                  <div className="w-1/2 p-1 text-center numeric">{formatCurrency(receipt.subtotal || 0, false)}</div>
                </div>
                <div className="flex border-b border-black">
                  <div className="w-1/2 p-1 border-l border-black font-bold bg-neutral-100 text-center">خصم</div>
                  <div className="w-1/2 p-1 text-center numeric">{formatCurrency(receipt.discount || 0, false)}</div>
                </div>
                <div className="flex border-b border-black">
                  <div className="w-1/2 p-1 border-l border-black font-bold bg-neutral-100 text-center">ضريبة ({receipt.taxRate || 0}%)</div>
                  <div className="w-1/2 p-1 text-center numeric">{formatCurrency(receipt.taxAmount || 0, false)}</div>
                </div>
                <div className="flex border-b border-black">
                  <div className="w-1/2 p-1 border-l border-black font-bold bg-primary-100 text-center">الإجمالي</div>
                  <div className="w-1/2 p-1 text-center numeric font-bold">{formatCurrency(receipt.total || 0, false)}</div>
                </div>
                <div className="flex border-b border-black">
                  <div className="w-1/2 p-1 border-l border-black font-bold bg-neutral-100 text-center">المدفوع</div>
                  <div className="w-1/2 p-1 text-center numeric">{formatCurrency(receipt.paidAmount || 0, false)}</div>
                </div>
                <div className="flex">
                  <div className="w-1/2 p-1 border-l border-black font-bold bg-neutral-100 text-center">المتبقي</div>
                  <div className="w-1/2 p-1 text-center numeric font-bold text-danger-700">{formatCurrency(receipt.remainingAmount || 0, false)}</div>
                </div>
              </div>
            </div>

            {/* Signatures */}
            <div className="flex justify-around gap-4 mt-4 mb-3">
              <div className="flex-1 text-center text-xs">
                <div className="border-b border-black h-6 mb-1" />
                <div>توقيع المستلم</div>
              </div>
              <div className="flex-1 text-center text-xs">
                <div className="border-b border-black h-6 mb-1" />
                <div>توقيع المورد</div>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-black pt-2 mt-auto text-center text-[10px] text-neutral-700">
              <p className="font-bold text-xs">{company.name || COMPANY_NAME}</p>
              <p>{company.address || '—'}</p>
              <p>للاتصال: {company.phone || '—'} | {company.email || '—'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PurchaseReceiptPrint;