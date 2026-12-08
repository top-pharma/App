/**
 * صفحة طباعة فاتورة بيع — /print/sales-invoice/:id
 * ✅ v1.0 (2026-12-08): تدعم الفواتير الطويلة (هيدر/فوتر متكرران، لا تقسيم صفوف).
 *
 * ⚠️ الحقول المفترضة من invoicesAPI.getInvoice:
 *   invoiceNumber, invoiceDate, customer?/pharmacy?, salesRep?, warehouse?, items[],
 *   subtotal, discount:{type,value,computedAmount}, taxRate, taxAmount, total,
 *   paidAmount, remainingAmount, paymentType, dueDate
 */
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Printer, X } from 'lucide-react';

import * as invoicesAPI from '../../api/invoicesAPI';
import * as settingsAPI from '../../api/settingsAPI';
import {
  PrintLayout, InvoiceHeader, InvoiceFooter,
  SummaryAndTerms, SignaturesRow, usePrint,
} from '../../components/Print/Print';
import { formatCurrency, formatDate } from '../../utils/formatters';
import '../../components/Print/print.css';

const PAYMENT_LABELS = { cash: 'نقدي', credit: 'آجل', partial: 'جزئي', installments: 'أقساط' };

export default function SalesInvoicePrint() {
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
        const [invRes, setRes] = await Promise.all([
          invoicesAPI.getInvoice(id),
          settingsAPI.getSettings().catch(() => null),
        ]);
        if (cancelled) return;
        setData(invRes?.data || invRes);
        setCompany(setRes?.company || {});
      } catch (err) {
        if (!cancelled) setError(err?.error?.message || err?.message || 'فشل تحميل الفاتورة');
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

  const customer = data.customer || data.pharmacy || {};
  const discountAmount =
    data.discount?.computedAmount ??
    (data.discount?.type === 'percentage'
      ? (data.subtotal * (data.discount.value || 0)) / 100
      : data.discount?.value || 0);

  const terms = data.terms || company?.terms;

    return (
    <>
      {/* شريط الأدوات — مخفي عند الطباعة */}
      <div className="no-print" style={{
        position: 'sticky', top: 0, zIndex: 10, background: '#fff',
        borderBottom: '1px solid #e5e7eb', padding: '12px 24px',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <button onClick={() => window.close()} style={{
          display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px',
          background: 'transparent', border: '1px solid #d1d5db',
          borderRadius: 6, cursor: 'pointer', fontSize: '14px',
        }}>
          <X size={16} /> إغلاق
        </button>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: '13px', color: '#6b7280' }}>
            {data.invoiceNumber}
          </span>
          <button onClick={print} style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 24px',
            background: '#1e40af', color: 'white', border: 'none',
            borderRadius: 6, cursor: 'pointer', fontWeight: 'bold', fontSize: '14px',
          }}>
            <Printer size={18} /> طباعة / حفظ PDF
          </button>
        </div>
      </div>

      <PrintLayout
        header={
          <InvoiceHeader
            title="فاتورة بيع"
            documentNumber={data.invoiceNumber}
            date={formatDate(data.invoiceDate)}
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
                {/* 1. بيانات العميل والمندوب */}
        <div className="info-grid no-break">
          <div>
            <strong>العميل:</strong> {customer.name || '—'}
            <br />
            <strong>الهاتف:</strong> {customer.phone || '—'}
            {customer.address && <><br /><strong>العنوان:</strong> {customer.address}</>}
          </div>
          <div>
            <strong>المندوب:</strong> {data.salesRep?.name || '—'}
            <br />
            <strong>المخزن:</strong> {data.warehouse?.name || '—'}
            {/* تم إزالة الكود وطريقة الدفع من هنا */}
          </div>
        </div>

                {/* 2. جدول البنود */}
        <table className="items-table">
          <thead>
            <tr>
              <th style={{ width: '5%', textAlign: 'center' }}>م</th> {/* ✅ عمود الترقيم */}
              <th style={{ width: '30%', textAlign: 'right' }}>الصنف</th>
              <th style={{ textAlign: 'center' }}>الصلاحية</th>
              <th style={{ textAlign: 'center' }}>الكمية</th>
              <th style={{ textAlign: 'center' }}>الوحدة</th>
              <th style={{ textAlign: 'left' }}>السعر</th>
              <th style={{ textAlign: 'left' }}>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {(data.items || []).map((it, i) => (
              <tr key={i}>
                <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{i + 1}</td> {/* ✅ الترقيم التلقائي */}
                <td>
                  {it.item?.tradeName || it.itemName || '—'}
                  {it.item?.scientificName && (
                    <div style={{ fontSize: '8.5px', color: '#6b7280' }}>
                      {it.item.scientificName}
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'center' }}>
                  {it.expiry ? formatDate(it.expiry) : '—'}
                </td>
                <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{it.quantity}</td>
                <td style={{ textAlign: 'center', fontSize: '9px' }}>{it.unit || '—'}</td>
                <td style={{ textAlign: 'left' }}>{formatCurrency(it.unitPrice, false)}</td>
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
          discount={discountAmount}
          taxAmount={data.taxAmount || 0}
          total={data.total || 0}
          terms={terms}
          formatCurrency={(v) => formatCurrency(v, false)}
        />

        {/* 4. طريقة الدفع — أسفل آخر حقل */}
        <div className="payment-block">
          <strong>طريقة الدفع:</strong> {PAYMENT_LABELS[data.paymentType] || '—'}
          {data.paymentType !== 'cash' && data.dueDate && (
            <span> — تاريخ الاستحقاق: {formatDate(data.dueDate)}</span>
          )}
          {data.paidAmount > 0 && (
            <span> — المدفوع: {formatCurrency(data.paidAmount)}</span>
          )}
          {data.remainingAmount > 0 && (
            <span style={{ color: '#b91c1c' }}> — المتبقي: {formatCurrency(data.remainingAmount)}</span>
          )}
        </div>

        {/* 5. التوقيعات */}
        <SignaturesRow roles={['توقيع العميل', 'توقيع المندوب', 'توقيع المدير']} />
      </PrintLayout>
    </>
  );
}