/**
 * @file StockAdjustmentPrint.jsx
 * @description طباعة مستند ضبط المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 */

import { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import Button from '../UI/Button.jsx';
import { formatCurrency, formatDate, formatNumber } from '../../utils/formatters.js';

const COMPANY_NAME = 'شركة توب فارما التجارية لتوزيع الأدوية';
const TYPE_LABELS = {
  stocktake: 'جرد',
  damage: 'تلف',
  theft: 'سرقة',
  expiry: 'انتهاء صلاحية',
  data_entry_error: 'خطأ إدخال',
  other: 'أخرى',
};

function StockAdjustmentPrint({ adjustment, company = {}, onClose }) {
  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = original; };
  }, []);

  const handlePrint = () => {
    const logoUrl = company.logoUrl || '/logo.png';
    const absLogo = logoUrl.startsWith('http') ? logoUrl : `${window.location.origin}${logoUrl}`;

    const rows = (adjustment.items || []).map((it, idx) => `
      <tr>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:right;">${it.item?.tradeName || '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;font-family:monospace;font-size:8px;">${it.batch || '—'}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatNumber(it.quantityBefore)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatNumber(it.quantityAfter)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;font-weight:700;color:${it.difference > 0 ? '#166534' : '#b91c1c'};">${it.difference > 0 ? '+' : ''}${formatNumber(it.difference)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatCurrency(it.unitCost, false)}</td>
        <td style="border:1px solid #000;padding:3px 4px;text-align:center;">${formatCurrency(it.difference * it.unitCost, false)}</td>
      </tr>
    `).join('');

    const html = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar"><head><meta charset="UTF-8" /><title>ضبط ${adjustment.adjustmentNumber}</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          @page { size: A4 portrait; margin: 6mm; }
          html, body { font-family: 'Tajawal', Tahoma, Arial, sans-serif; font-size: 10px; color: #000; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .page { position: relative; width: 100%; min-height: 285mm; display: flex; flex-direction: column; }
          .content { flex: 1; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 5px; margin-bottom: 6px; gap: 6px; }
          .header-logo { width: 65px; height: 45px; display: flex; align-items: center; justify-content: center; }
          .header-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
          .header-center { text-align: center; flex: 1; }
          .header-center h1 { font-size: 14px; font-weight: 800; }
          .header-center p { font-size: 9px; color: #444; }
          .title-badge { text-align: center; background: ${adjustment.adjustmentType === 'stocktake' ? '#1E40AF' : '#b91c1c'}; color: #fff; padding: 3px; font-weight: 700; font-size: 11px; margin-bottom: 4px; }
          .info-grid { border: 1px solid #000; margin-bottom: 6px; font-size: 9px; }
          .info-row { display: grid; grid-template-columns: 1fr 1.5fr 1fr 1.5fr; border-bottom: 1px solid #000; }
          .info-row:last-child { border-bottom: none; }
          .info-cell { padding: 3px 5px; border-left: 1px solid #000; }
          .info-cell:first-child { border-left: none; }
          .info-label { background: #f3f4f6; font-weight: 700; }
          table.items { width: 100%; border-collapse: collapse; font-size: 9px; margin-bottom: 6px; }
          table.items th { background: #f3f4f6; font-weight: 700; border: 1px solid #000; padding: 3px 4px; text-align: center; }
          .summary { display: flex; justify-content: space-around; background: #f3f4f6; border: 1px solid #000; padding: 5px; margin-bottom: 6px; font-size: 10px; }
          .summary strong { color: #1E40AF; }
          .sig { display: flex; justify-content: space-around; margin-top: 20px; font-size: 9px; }
          .sig-box { text-align: center; width: 60mm; }
          .sig-line { border-bottom: 1px solid #000; height: 20px; margin-bottom: 2px; }
          .footer { margin-top: auto; border-top: 1px solid #000; padding-top: 4px; text-align: center; font-size: 8px; color: #555; }
        </style>
      </head><body><div class="page"><div class="content">
        <div class="header">
          <div class="header-logo"><img src="${absLogo}" onerror="this.style.display='none'" /></div>
          <div class="header-center">
            <h1>${company.name || COMPANY_NAME}</h1>
            <p>${company.subtitle || ''}</p>
          </div>
          <div class="header-logo"><img src="${absLogo}" onerror="this.style.display='none'" /></div>
        </div>
        <div class="title-badge">مستند ضبط مخزون — ${TYPE_LABELS[adjustment.adjustmentType] || adjustment.adjustmentType}</div>
        <div class="info-grid">
          <div class="info-row">
            <div class="info-cell info-label">رقم المستند</div>
            <div class="info-cell" style="font-family:monospace;font-weight:700;">${adjustment.adjustmentNumber}</div>
            <div class="info-cell info-label">التاريخ</div>
            <div class="info-cell">${formatDate(adjustment.createdAt)}</div>
          </div>
          <div class="info-row">
            <div class="info-cell info-label">المخزن</div>
            <div class="info-cell">${adjustment.warehouse?.name || '—'}</div>
            <div class="info-cell info-label">السبب</div>
            <div class="info-cell">${adjustment.reason || '—'}</div>
          </div>
          <div class="info-row">
            <div class="info-cell info-label">أنشأه</div>
            <div class="info-cell">${adjustment.createdBy?.name || '—'}</div>
            <div class="info-cell info-label">اعتمده</div>
            <div class="info-cell">${adjustment.approvedBy?.name || '—'}</div>
          </div>
        </div>
        <table class="items">
          <thead><tr>
            <th style="width:20px;">م</th><th>الصنف</th><th style="width:60px;">الدفعة</th>
            <th style="width:50px;">قبل</th><th style="width:50px;">بعد</th><th style="width:50px;">الفرق</th>
            <th style="width:60px;">التكلفة</th><th style="width:70px;">الأثر</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="summary">
          <span>البنود: <strong>${adjustment.itemsCount}</strong></span>
          <span>زيادة: <strong style="color:#166534;">${formatNumber(adjustment.totalIncrease)}</strong></span>
          <span>نقصان: <strong style="color:#b91c1c;">${formatNumber(adjustment.totalDecrease)}</strong></span>
          <span>الأثر المالي: <strong>${formatCurrency(adjustment.costImpact)}</strong></span>
        </div>
        <div class="sig">
          <div class="sig-box"><div class="sig-line"></div><div>المستلم</div></div>
          <div class="sig-box"><div class="sig-line"></div><div>المحاسب</div></div>
          <div class="sig-box"><div class="sig-line"></div><div>المدير</div></div>
        </div>
        <div class="footer">${company.name || COMPANY_NAME} — ${company.address || ''} — ${company.phone || ''}</div>
      </div></div>
      <script>window.onload = function(){setTimeout(function(){window.print();},300);};</script>
    </body></html>`;

    const w = window.open('', '_blank');
    if (!w) { alert('يرجى السماح بالنوافذ المنبثقة.'); return; }
    w.document.write(html);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className="min-h-full flex flex-col items-center py-4 px-2">
        <div className="w-full max-w-[210mm] sticky top-0 z-10 flex justify-between items-center bg-white p-3 rounded-t-lg shadow-md mb-2">
          <h3 className="font-bold text-lg text-neutral-900">معاينة المستند</h3>
          <div className="flex gap-2">
            <Button variant="primary" onClick={handlePrint} icon={Printer}>طباعة</Button>
            {onClose && <Button variant="ghost" onClick={onClose} icon={X}>إغلاق</Button>}
          </div>
        </div>
        <div className="bg-white p-6 shadow-xl w-full max-w-[210mm]" dir="rtl">
          <p className="text-center text-lg font-bold mb-4">{COMPANY_NAME}</p>
          <p className="text-center text-sm mb-4">مستند ضبط مخزون — {TYPE_LABELS[adjustment.adjustmentType]}</p>
          <table className="w-full border-collapse border border-black text-xs">
            <thead className="bg-neutral-100">
              <tr>
                <th className="border p-1">#</th>
                <th className="border p-1">الصنف</th>
                <th className="border p-1">الدفعة</th>
                <th className="border p-1">قبل</th>
                <th className="border p-1">بعد</th>
                <th className="border p-1">الفرق</th>
                <th className="border p-1">التكلفة</th>
                <th className="border p-1">الأثر</th>
              </tr>
            </thead>
            <tbody>
              {(adjustment.items || []).map((it, idx) => (
                <tr key={idx}>
                  <td className="border p-1 text-center">{idx + 1}</td>
                  <td className="border p-1 pr-2">{it.item?.tradeName}</td>
                  <td className="border p-1 text-center font-mono text-[10px]">{it.batch}</td>
                  <td className="border p-1 text-center numeric">{formatNumber(it.quantityBefore)}</td>
                  <td className="border p-1 text-center numeric">{formatNumber(it.quantityAfter)}</td>
                  <td className={`border p-1 text-center numeric font-bold ${it.difference > 0 ? 'text-success-700' : 'text-danger-700'}`}>
                    {it.difference > 0 ? '+' : ''}{formatNumber(it.difference)}
                  </td>
                  <td className="border p-1 text-center numeric">{formatCurrency(it.unitCost, false)}</td>
                  <td className="border p-1 text-center numeric">{formatCurrency(it.difference * it.unitCost, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default StockAdjustmentPrint;