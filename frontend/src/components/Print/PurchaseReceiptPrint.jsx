/**
 * صفحة طباعة إيصال استلام مشتريات — مستقلة، قابلة للمشاركة والطباعة
 * المسار: /print/purchase-receipt/:id
 * يدعم: ?autoprint=1 لفتح معاينة الطباعة تلقائيًا
 */
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Printer, X } from 'lucide-react';

import * as purchaseReceiptsAPI from '../../api/purchaseReceiptsAPI';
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
  const [error, setError] = useState(null);
  const print = usePrint();

  // ─── تحميل البيانات ───
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await purchaseReceiptsAPI.getPurchaseReceipt(id);
        if (!cancelled) setData(result.data || result);
      } catch (err) {
        if (!cancelled) setError(err?.error?.message || err?.message || 'فشل تحميل الإيصال');
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  // ─── طباعة تلقائية إذا ?autoprint=1 ───
  useEffect(() => {
    if (data && searchParams.get('autoprint') === '1') {
      setTimeout(print, 600);
    }
  }, [data, searchParams, print]);

  if (error) return (
    <div style={{ padding: '40px', textAlign: 'center', color: '#b91c1c' }}>
      <p>{error}</p>
      <button onClick={() => window.close()} style={{ marginTop: '16px' }}>إغلاق</button>
    </div>
  );

  if (!data) return (
    <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>
      جاري التحميل...
    </div>
  );

  return (
    <>
      {/* ─── شريط الأدوات (مخفي عند الطباعة) ─── */}
      <div className="no-print" style={{
        position: 'sticky', top: 0, zIndex: 10,
        background: '#fff', borderBottom: '1px solid #e5e7eb',
        padding: '12px 24px', display: 'flex', justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <button onClick={() => window.close()} style={{
          display: 'flex', alignItems: 'center', gap: '6px',
          padding: '6px 12px', background: 'transparent',
          border: '1px solid #d1d5db', borderRadius: '6px', cursor: 'pointer',
        }}>
          <X size={16} /> إغلاق
        </button>
        <button onClick={print} style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          padding: '8px 24px', background: '#1e40af', color: 'white',
          border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold',
        }}>
          <Printer size={18} /> طباعة / حفظ PDF
        </button>
      </div>

      {/* ─── المستند ─── */}
      <PrintLayout
        header={
          <InvoiceHeader
            title="إيصال استلام مشتريات"
            documentNumber={data.receiptNumber}
            date={formatDate(data.receiptDate)}
          />
        }
        footer={<InvoiceFooter />}
      >
        {/* 1. بيانات المورّد والإيصال */}
        <div className="info-grid no-break">
          <div>
            <strong>المورّد:</strong> {data.supplier?.name || '—'}
            <br />
            <strong>الكود:</strong> {data.supplier?.code || '—'}
          </div>
          <div>
            <strong>فاتورة المورّد:</strong> {data.supplierInvoiceNumber || '—'}
            <br />
            <strong>المخزن:</strong> {data.warehouse?.name || '—'}
          </div>
        </div>

        {/* 2. جدول البنود */}
        <table className="items-table">
          <thead>
            <tr>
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
                <td>{it.item?.tradeName || it.itemName || '—'}</td>
                <td style={{ textAlign: 'center', fontFamily: 'monospace' }}>{it.batch}</td>
                <td style={{ textAlign: 'center' }}>{formatDate(it.expiry)}</td>
                <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{it.quantity}</td>
                <td style={{ textAlign: 'center', color: '#16a34a' }}>
                  {it.bonusQuantity > 0 ? it.bonusQuantity : '—'}
                </td>
                <td style={{ textAlign: 'left' }}>{formatCurrency(it.unitCost, false)}</td>
                <td style={{ textAlign: 'left', fontWeight: 'bold' }}>
                  {formatCurrency(it.total, false)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 3. المجموع | الشروط */}
        <SummaryAndTerms
          subtotal={data.subtotal || 0}
          discount={data.discount || 0}
          taxAmount={data.taxAmount || 0}
          total={data.total || 0}
          formatCurrency={(v) => formatCurrency(v, false)}
        />

        {/* 4. طريقة الدفع — أسفل آخر حقل */}
        <div className="payment-block">
          <strong>طريقة الدفع:</strong> {PAYMENT_LABELS[data.paymentType] || data.paymentType}
          {data.paymentType !== 'cash' && data.dueDate && (
            <span> — تاريخ الاستحقاق: {formatDate(data.dueDate)}</span>
          )}
          {data.remainingAmount > 0 && (
            <span> — المتبقي: {formatCurrency(data.remainingAmount)}</span>
          )}
        </div>

        {/* 5. التوقيعات */}
        <SignaturesRow />
      </PrintLayout>
    </>
  );
}