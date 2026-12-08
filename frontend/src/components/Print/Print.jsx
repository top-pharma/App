import { useCallback } from 'react';

export function PrintLayout({ header, footer, children }) {
  return (
    <div className="preview-shell">
      <table className="invoice-doc">
        <thead><tr><td>{header}</td></tr></thead>
        <tbody>
          <tr>
            <td className="content-cell">
              {/* ✅ هذا الغلاف سيدفع التوقيعات لأسفل الجدول */}
              <div className="content-wrapper">
                {children}
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot><tr><td>{footer}</td></tr></tfoot>
      </table>
    </div>
  );
}

// ✅ الهيدر المحدث: يستقبل بيانات الشركة (لوغو، اسم، هاتف، عنوان)
export function InvoiceHeader({ title, documentNumber, date, company = {} }) {
  const companyName = company.name || 'نظام Pharma';
  const subtitle = company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك';
  const phone = company.phone || '—';
  const address = company.address || '';
  const logoUrl = company.logoUrl || '/logo.png';

  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '5mm', marginBottom: '4mm', borderBottom: '2px solid #1e40af' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {logoUrl && <img src={logoUrl} alt="Logo" style={{ width: '65px', height: '65px', objectFit: 'contain' }} />}
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 'bold', color: '#1e40af', margin: 0 }}>{companyName}</h1>
          <p style={{ fontSize: '11px', color: '#6b7280', margin: '2px 0 0' }}>{subtitle}</p>
          <p style={{ fontSize: '10px', color: '#6b7280', margin: '2px 0 0' }}>هاتف: {phone} | {address}</p>
        </div>
      </div>
      <div style={{ textAlign: 'left', fontSize: '11px' }}>
        <p style={{ margin: 0, fontWeight: 'bold', fontSize: '14px' }}>{title}</p>
        <p style={{ margin: '4px 0 0' }}><strong>رقم المستند:</strong> {documentNumber}</p>
        <p style={{ margin: 0 }}><strong>التاريخ:</strong> {date}</p>
      </div>
    </div>
  );
}

// ✅ الفوتر المحدث: يستقبل الـ QR وبيانات البنك
export function InvoiceFooter({ company = {}, qrUrl }) {
  const companyName = company.name || 'نظام Pharma';
  const bankName = company.bankName || '—';
  const accountNumber = company.bankAccountNumber || '—';
  const accountName = company.bankAccountName || companyName;
  const address = company.address || 'الخرطوم - السودان';

  return (
    <div style={{ 
      paddingTop: '4mm', 
      marginTop: '4mm', 
      borderTop: '2px solid #111', // ✅ خط الفاصل أصبح أسمك وأغمق
      display: 'flex', 
      justifyContent: 'space-between', 
      alignItems: 'flex-end', 
      color: '#000' // ✅ تعتيم اللون الأساسي
    }}>
      <div>
        {/* اسم الشركة: لون أزرق غامق وخط عريض جداً */}
        <p style={{ margin: 0, fontWeight: '900', fontSize: '13px', color: '#1e40af' }}>
          {companyName}
        </p>
        
        {/* بيانات البنك: حجم أكبر وخط عريض (Bold) ولون أسود */}
        <p style={{ margin: '4px 0 0', fontWeight: '800', fontSize: '11.5px', color: '#000' }}>
          حساب الشركة (بنك): {bankName} - {accountNumber} باسم: {accountName}
        </p>
        
        {/* العنوان: خط عريض ولون أسود */}
        <p style={{ margin: '3px 0 0', fontWeight: '700', fontSize: '11px', color: '#111' }}>
          {address}
        </p>
        
        {/* جملة التوليد الآلي (تبقى صغيرة ولكن أوضح قليلاً) */}
        <p style={{ margin: '8px 0 0', fontSize: '9px', color: '#555', fontWeight: '600' }}>
          هذا المستند تم توليده آلياً
        </p>
      </div>
      
      <div style={{ textAlign: 'left' }}>
        {qrUrl && <img src={qrUrl} alt="" style={{ width: '90px', height: '90px', objectFit: 'contain' }} />}
      </div>
    </div>
  );
}

export function SummaryAndTerms({ subtotal = 0, discount = 0, taxAmount = 0, total = 0, terms, formatCurrency = (v) => v.toFixed(2) }) {
  return (
    <div className="summary-row">
      <div className="summary-block">
        <h4>ملخص مالي</h4>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
          <span>المجموع الفرعي</span><span>{formatCurrency(subtotal)}</span>
        </div>
        {discount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', color: '#b91c1c' }}>
            <span>خصم</span><span>-{formatCurrency(discount)}</span>
          </div>
        )}
        {taxAmount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
            <span>ضريبة</span><span>{formatCurrency(taxAmount)}</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1.5px solid #374151', paddingTop: '4px', marginTop: '4px', fontWeight: 'bold', fontSize: '11px' }}>
          <span>الإجمالي</span><span>{formatCurrency(total)}</span>
        </div>
      </div>
      <div className="terms-block">
        <h4>الشروط والأحكام</h4>
        <p style={{ margin: 0, fontSize: '9.5px', color: '#4b5563', lineHeight: 1.5 }}>
          {terms || 'البضاعة المباعة لا تُرد ولا تُستبدل بعد 7 أيام من تاريخ الاستلام.'}
        </p>
      </div>
    </div>
  );
}

export function SignaturesRow({ roles = ['توقيع المستلم', 'توقيع أمين المخزن', 'توقيع المدير'] }) {
  return (
    <div className="signatures-row">
      {roles.map((role) => (
        <div key={role} className="signature-box">{role}</div>
      ))}
    </div>
  );
}

export function usePrint() {
  return useCallback(() => {
    requestAnimationFrame(() => {
      setTimeout(() => window.print(), 100);
    });
  }, []);
}