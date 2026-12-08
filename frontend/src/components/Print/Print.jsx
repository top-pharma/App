import { useCallback } from 'react';

export function PrintLayout({ header, footer, children }) {
  return (
    <div className="preview-shell">
      <table className="invoice-doc">
        <thead><tr><td>{header}</td></tr></thead>
        <tbody>
          <tr>
            <td className="content-cell">
              <div className="content-wrapper">
                {/* 1. المحتوى */}
                <div className="content-main">{children}</div>
                {/* 2. Spacer — ينمو لملء الفراغ */}
                <div className="footer-spacer" />
                {/* 3. الفوتر — في الأسفل */}
                {footer}
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function InvoiceHeader({ title, documentNumber, date, company = {} }) {
  const companyName = company.name || 'شركة توب فارما التجارية لتوزيع الأدوية';
  const subtitle = company.subtitle || 'أدوية - مستلزمات طبية - كوزمتك';
  const phone = company.phone || '—';
  const address = company.address || '';
  const logoUrl = company.logoUrl || '/logo.png';

  return (
    <div className="invoice-header">
      <div className="header-right">
        {logoUrl && <img src={logoUrl} alt="Logo" className="header-logo" />}
        <div>
          <h1 className="header-title">{companyName}</h1>
          <p className="header-subtitle">{subtitle}</p>
          <p className="header-contact">هاتف: {phone} {address ? `| ${address}` : ''}</p>
        </div>
      </div>
      <div className="header-left">
        <p className="doc-title">{title}</p>
        <p className="doc-meta"><strong>رقم المستند:</strong> {documentNumber}</p>
        <p className="doc-meta"><strong>التاريخ:</strong> {date}</p>
      </div>
    </div>
  );
}

export function InvoiceFooter({ company = {}, qrUrl }) {
  const companyName = company.name || 'نظام Pharma';
  const bankName = company.bankName || '—';
  const accountNumber = company.bankAccountNumber || '—';
  const accountName = company.bankAccountName || companyName;
  const address = company.address || 'الخرطوم - السودان';

  return (
    <div className="invoice-footer">
      <div className="footer-qr-section">
        {qrUrl && <img src={qrUrl} alt="" className="footer-qr" />}
        <p className="footer-qr-label">امسح للدفع</p>
      </div>
      <div className="footer-divider"></div>
      <div className="footer-info">
        <p className="footer-company-name">{companyName}</p>
        <p className="footer-bank-info">
          حساب الشركة: {bankName} - {accountNumber} باسم: {accountName}
        </p>
        <p className="footer-address">{address}</p>
        <p className="footer-note">تم توليده آلياً</p>
      </div>
    </div>
  );
}

export function SummaryAndTerms({ subtotal = 0, discount = 0, taxAmount = 0, total = 0, terms, formatCurrency = (v) => v.toFixed(2) }) {
  return (
    <div className="summary-row">
      <div className="summary-block">
        <h4>ملخص مالي</h4>
        <div className="summary-line"><span>المجموع الفرعي</span><span>{formatCurrency(subtotal)}</span></div>
        {discount > 0 && <div className="summary-line discount"><span>خصم</span><span>-{formatCurrency(discount)}</span></div>}
        {taxAmount > 0 && <div className="summary-line"><span>ضريبة</span><span>{formatCurrency(taxAmount)}</span></div>}
        <div className="summary-total"><span>الإجمالي</span><span>{formatCurrency(total)}</span></div>
      </div>
      <div className="terms-block">
        <h4>الشروط والأحكام</h4>
        <p className="terms-text">{terms || 'البضاعة المباعة لا تُرد ولا تُستبدل بعد 7 أيام من تاريخ الاستلام.'}</p>
      </div>
    </div>
  );
}

export function SignaturesRow({ customerName }) {
  return (
    <div className="signatures-row">
      <div className="signature-box">
        <span className="signature-label">توقيع العميل: {customerName || '—'}</span>
        <span className="signature-line"></span>
      </div>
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