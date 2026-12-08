import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Printer, X } from 'lucide-react';

import * as purchaseReceiptsAPI from '../../api/purchaseReceiptsAPI';
import * as settingsAPI from '../../api/settingsAPI';
import {
  PrintLayout, InvoiceHeader, InvoiceFooter,
  SummaryAndTerms, SignaturesRow, usePrint,
} from '../../components/Print/Print';
import { formatCurrency, formatDate } from '../../utils/formatters';
import '../../components/Print/print.css';

const PAYMENT_LABELS = { cash: 'نقدي', credit: 'آجل', partial: 'جزئي' };

export default function PurchaseReceiptPrint() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [company, setCompany] = useState(null);
  const [error, setError] = useState(null);
  const print = usePrint();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [receiptRes, setRes] = await Promise.all([
          purchaseReceiptsAPI.getPurchaseReceipt(id),
          settingsAPI.getSettings().catch(() => null),
        ]);
        if (!cancelled) {
          setData(receiptRes?.data || receiptRes);
          setCompany(setRes?.company || {});
        }
      } catch (err) {
        if (!cancelled) setError(err?.error?.message || 'فشل تحميل الإيصال');
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    if (data && searchParams.get('autoprint') === '1') {
      setTimeout(print, 600);
    }
  }, [data, searchParams, print]);

  if (error) return <div style={{ padding: 40, textAlign: 'center', color: '#b91c1c' }}>{error}</div>;
  if (!data) return <div style={{ padding: 40, textAlign: 'center', color: '#6b7280' }}>جاري التحميل...</div>;

  const discountAmount = data.discount?.computedAmount ?? (data.discount?.value || 0);

  return (
    <>
      <div className="no-print" style={{ position: 'sticky', top: 0, zIndex: 10, background: '#fff', borderBottom: '1px solid #e5e7eb', padding: '12px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button onClick={() => window.close()} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'transparent', border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer', fontSize: '14px' }}>
          <X size={16} /> إغلاق
        </button>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: '13px', color: '#6b7280' }}>{data.receiptNumber}</span>
          <button onClick={print} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 24px', background: '#1e40af', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' }}>
            <Printer size={18} /> طباعة / حفظ PDF
          </button>
        </div>
      </div>

      <PrintLayout
        header={
          <InvoiceHeader
            title="إيصال استلام مشتريات"
            documentNumber={data.receiptNumber}
            date={formatDate(data.receiptDate)}
            company={company}
          />
        }
        footer={
          <InvoiceFooter
            company={company}
            qrUrl={company?.qrCodeUrl || '/icons/bankak_qr.png'}
          />
        }
      >
        <div className="info-grid no-break">
          <div>
            <strong>المورّد:</strong> {data.supplier?.name || '—'}<br />
            <strong>الكود:</strong> {data.supplier?.code || '—'}<br />
            <strong>هاتف المورّد:</strong> {data.supplier?.phone || '—'}
          </div>
          <div>
            <strong>المخزن:</strong> {data.warehouse?.name || '—'}<br />
            <strong>فاتورة المورّد:</strong> {data.supplierInvoiceNumber || '—'}<br />
            <strong>طريقة الدفع:</strong> {PAYMENT_LABELS[data.paymentType] || '—'}
          </div>
        </div>

                <table className="items-table">
          <thead>
            <tr>
              <th style={{ width: '5%', textAlign: 'center' }}>م</th> {/* ✅ عمود الترقيم */}
              <th style={{ width: '30%' }}>الصنف</th>
              <th style={{ textAlign: 'center' }}>الدفعة</th>
              <th style={{ textAlign: 'center' }}>الصلاحية</th>
              <th style={{ textAlign: 'center' }}>الكمية</th>
              <th style={{ textAlign: 'center' }}>بونص</th>
              <th style={{ textAlign: 'left' }}>التكلفة</th>
              <th style={{ textAlign: 'left' }}>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {(data.items || []).map((it, i) => (
              <tr key={i}>
                <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{i + 1}</td> {/* ✅ الترقيم التلقائي */}
                <td>
                  {it.item?.tradeName || it.itemName || '—'}
                  {it.item?.scientificName && <div style={{ fontSize: '8.5px', color: '#6b7280' }}>{it.item.scientificName}</div>}
                </td>
                <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '9px' }}>{it.batch || '—'}</td>
                <td style={{ textAlign: 'center' }}>{it.expiry ? formatDate(it.expiry) : '—'}</td>
                <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{it.quantity}</td>
                <td style={{ textAlign: 'center', color: '#16a34a', fontWeight: 'bold' }}>{it.bonusQuantity > 0 ? it.bonusQuantity : '—'}</td>
                <td style={{ textAlign: 'left' }}>{formatCurrency(it.unitCost, false)}</td>
                <td style={{ textAlign: 'left', fontWeight: 'bold' }}>{formatCurrency(it.total, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <SummaryAndTerms
          subtotal={data.subtotal || 0}
          discount={discountAmount}
          taxAmount={data.taxAmount || 0}
          total={data.total || 0}
          terms="البضاعة المستلمة تم فحصها والتأكد من صلاحيتها. لا تُقبل المرتجعات بعد 7 أيام."
          formatCurrency={(v) => formatCurrency(v, false)}
        />

        <SignaturesRow roles={['توقيع المورّد', 'توقيع أمين المخزن', 'توقيع المدير']} />
      </PrintLayout>
    </>
  );
}