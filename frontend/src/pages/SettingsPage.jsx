/**
 * @file SettingsPage.jsx
 * @description صفحة إعدادات النظام (Phase D + #16) — v10.25.
 *
 * ✅ v10.25 (2026-11-23) — إعادة كتابة مبسّطة:
 * - useState مباشر (بدون setField المعقد)
 * - payload صريح (كل حقل يُرسل بشكل مستقل)
 * - console.log للتشخيص (يمكن إزالته)
 * - لا hardcode — البيانات من GET /api/settings
 * - UI احترافي (Accordion + معاينة QR + Bank + Terms)
 * - حفظ مستقل لكل قسم
 */

import { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2, TrendingUp, Package, Wallet, Shield, Printer,
  Database, RefreshCw, Save, ChevronDown, ChevronUp,
  CheckCircle2, AlertCircle, QrCode, Banknote, FileText,
} from 'lucide-react';

import Button from '../components/UI/Button.jsx';
import Input from '../components/UI/Input.jsx';
import Loading from '../components/UI/Loading.jsx';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as settingsAPI from '../api/settingsAPI.js';

// ═══════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════

function Checkbox({ label, checked, onChange, disabled }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        className="w-4 h-4 text-primary-800 border-neutral-300 rounded focus:ring-primary-500 disabled:opacity-50"
      />
      <span className="text-sm text-neutral-700">{label}</span>
    </label>
  );
}

function SectionCard({
  id, title, subtitle, icon: Icon, isOpen, onToggle,
  isDirty, saving, canEdit, onSave, children,
}) {
  return (
    <div className="bg-white border border-neutral-200 rounded-lg shadow-sm overflow-hidden transition-shadow hover:shadow-md">
      <button
        type="button"
        onClick={() => onToggle(id)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-l from-neutral-50 to-white hover:from-neutral-100 transition-colors text-right"
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
            {Icon && <Icon size={18} />}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-neutral-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-neutral-500 truncate">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {isDirty ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-warning-700 bg-warning-100 px-2 py-0.5 rounded-full">
              <AlertCircle size={11} /> غير محفوظ
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-success-700 bg-success-100 px-2 py-0.5 rounded-full">
              <CheckCircle2 size={11} /> محفوظ
            </span>
          )}
          {isOpen ? <ChevronUp size={18} className="text-neutral-500" /> : <ChevronDown size={18} className="text-neutral-500" />}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-neutral-200 p-4 space-y-4">
          {children}
          {canEdit && (
            <div className="flex justify-end pt-3 border-t border-neutral-100">
              <Button icon={Save} variant="primary" size="sm" onClick={() => onSave(id)} loading={saving} disabled={!isDirty}>
                حفظ
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════
// الصفحة
// ═══════════════════════════════════════════════

const INITIAL_COMPANY = {
  name: '', nameEn: '', subtitle: '', logoUrl: '', qrCodeUrl: '',
  phone: '', email: '', address: '', taxNumber: '', registrationNumber: '',
  bankName: '', bankAccountNumber: '', bankAccountName: '', terms: '',
};

export default function SettingsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const canView = hasPermission('settings.view');
  const canEdit = hasPermission('settings.update');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState({});
  const [settings, setSettings] = useState(null);
  const [original, setOriginal] = useState(null);

  // ✅ useState مباشر لكل قسم (بدون setField المعقد)
  const [company, setCompany] = useState(INITIAL_COMPANY);
  const [sales, setSales] = useState({});
  const [inventory, setInventory] = useState({});
  const [finance, setFinance] = useState({});
  const [security, setSecurity] = useState({});
  const [print, setPrint] = useState({});

  const [openSections, setOpenSections] = useState({
    company: true, sales: false, inventory: false, finance: false, security: false, print: false, backup: false,
  });

  const toggleSection = (id) => setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));

  // ✅ تحميل البيانات
  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const data = await settingsAPI.getSettings();
      // eslint-disable-next-line no-console
      console.log('[SettingsPage] GET /api/settings →', data);
      // eslint-disable-next-line no-console
      console.log('[SettingsPage] company.bankName =', data?.company?.bankName);

      setSettings(data);
      setOriginal(JSON.parse(JSON.stringify(data)));
      setCompany({ ...INITIAL_COMPANY, ...(data?.company || {}) });
      setSales(data?.sales || {});
      setInventory(data?.inventory || {});
      setFinance(data?.finance || {});
      setSecurity(data?.security || {});
      setPrint(data?.print || {});
    } catch (err) {
      toast.error(err?.error?.message || 'فشل تحميل الإعدادات');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (canView) loadSettings();
    else setLoading(false);
  }, [canView, loadSettings]);

  // ✅ dirty لكل قسم
  const dirtySections = useMemo(() => {
    if (!original) return {};
    const cmp = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
    return {
      company: cmp(company, { ...INITIAL_COMPANY, ...(original.company || {}) }),
      sales: cmp(sales, original.sales || {}),
      inventory: cmp(inventory, original.inventory || {}),
      finance: cmp(finance, original.finance || {}),
      security: cmp(security, original.security || {}),
      print: cmp(print, original.print || {}),
    };
  }, [company, sales, inventory, finance, security, print, original]);

  const anyDirty = Object.values(dirtySections).some(Boolean);

  // ✅ حفظ قسم — payload صريح
  const handleSave = async (section) => {
    if (!canEdit) return;

    let payload;
    if (section === 'company') {
      // ✅ إرسال company كاملاً (كل الحقول)
      payload = { company };
    } else if (section === 'sales') payload = { sales };
    else if (section === 'inventory') payload = { inventory };
    else if (section === 'finance') payload = { finance };
    else if (section === 'security') payload = { security };
    else if (section === 'print') payload = { print };

    // eslint-disable-next-line no-console
    console.log(`[SettingsPage] PATCH /api/settings →`, payload);
    // eslint-disable-next-line no-console
    console.log(`[SettingsPage] company.bankName =`, payload?.company?.bankName);

    setSaving((s) => ({ ...s, [section]: true }));
    try {
      const updated = await settingsAPI.updateSettings(payload);
      // eslint-disable-next-line no-console
      console.log(`[SettingsPage] Response →`, updated);
      // eslint-disable-next-line no-console
      console.log(`[SettingsPage] Response company.bankName =`, updated?.company?.bankName);

      setSettings(updated);
      setOriginal(JSON.parse(JSON.stringify(updated)));
      setCompany({ ...INITIAL_COMPANY, ...(updated?.company || {}) });
      setSales(updated?.sales || {});
      setInventory(updated?.inventory || {});
      setFinance(updated?.finance || {});
      setSecurity(updated?.security || {});
      setPrint(updated?.print || {});

      toast.success('تم حفظ الإعدادات.');
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(`[SettingsPage] Error →`, err);
      toast.error(err?.error?.message || 'فشل حفظ الإعدادات');
    } finally {
      setSaving((s) => ({ ...s, [section]: false }));
    }
  };

  const handleReload = () => loadSettings();

  const handleSaveAll = async () => {
    const dirty = Object.keys(dirtySections).filter((k) => dirtySections[k]);
    if (dirty.length === 0) { toast.info('لا توجد تغييرات.'); return; }
    for (const section of dirty) {
      // eslint-disable-next-line no-await-in-loop
      await handleSave(section);
    }
  };

  // ═══════════════════════════════════════════════
  // Render
  // ═══════════════════════════════════════════════

  if (!canView) {
    return (
      <div className="max-w-3xl mx-auto py-12">
        <div className="bg-white border border-neutral-200 rounded-lg p-8 text-center">
          <AlertCircle size={48} className="mx-auto text-warning-500 mb-3" />
          <p className="text-neutral-700 font-bold text-lg">لا تملك صلاحية عرض الإعدادات</p>
        </div>
      </div>
    );
  }

  if (loading) return <Loading fullScreen text="جارٍ تحميل الإعدادات..." />;

  if (!settings) {
    return (
      <div className="max-w-3xl mx-auto py-12">
        <div className="bg-white border border-neutral-200 rounded-lg p-8 text-center">
          <AlertCircle size={48} className="mx-auto text-danger-500 mb-3" />
          <p className="text-neutral-700 font-bold">لا توجد إعدادات مهيأة</p>
          <p className="text-sm text-neutral-500 mt-1">شغّل Seed أولاً.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">إعدادات النظام</h1>
          <p className="text-sm text-neutral-500 mt-1">
            {canEdit ? 'يمكنك تعديل الإعدادات. كل قسم يُحفظ بشكل مستقل.' : 'وضع القراءة فقط.'}
          </p>
        </div>
        <Button variant="secondary" icon={RefreshCw} onClick={handleReload}>تحديث</Button>
      </div>

      {anyDirty && canEdit && (
        <div className="sticky top-2 z-20 bg-warning-50 border-2 border-warning-300 rounded-lg p-3 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-2 text-sm text-warning-900">
            <AlertCircle size={18} />
            <span className="font-bold">لديك تغييرات غير محفوظة</span>
          </div>
          <Button variant="primary" icon={Save} onClick={handleSaveAll} loading={Object.values(saving).some(Boolean)}>
            حفظ الكل
          </Button>
        </div>
      )}

      {/* 1. الشركة */}
      <SectionCard
        id="company"
        title="بيانات الشركة"
        subtitle="الاسم، الشعار، QR، البنك، الشروط"
        icon={Building2}
        isOpen={openSections.company}
        onToggle={toggleSection}
        isDirty={dirtySections.company}
        saving={saving.company}
        canEdit={canEdit}
        onSave={handleSave}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="اسم الشركة (عربي)" value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} disabled={!canEdit} />
          <Input label="Company Name (English)" value={company.nameEn} onChange={(e) => setCompany({ ...company, nameEn: e.target.value })} disabled={!canEdit} dir="ltr" />
          <Input label="الوصف / العنوان الفرعي" value={company.subtitle} onChange={(e) => setCompany({ ...company, subtitle: e.target.value })} disabled={!canEdit} help="يظهر أسفل اسم الشركة في الفاتورة" />
          <Input label="مسار الشعار (Logo URL)" value={company.logoUrl} onChange={(e) => setCompany({ ...company, logoUrl: e.target.value })} disabled={!canEdit} dir="ltr" help="/logo.png أو رابط خارجي" />
          <Input label="الهاتف" value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} disabled={!canEdit} dir="ltr" />
          <Input label="البريد الإلكتروني" type="email" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} disabled={!canEdit} dir="ltr" />
          <Input label="العنوان" value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} disabled={!canEdit} />
          <Input label="الرقم الضريبي" value={company.taxNumber} onChange={(e) => setCompany({ ...company, taxNumber: e.target.value })} disabled={!canEdit} dir="ltr" />
          <Input label="السجل التجاري" value={company.registrationNumber} onChange={(e) => setCompany({ ...company, registrationNumber: e.target.value })} disabled={!canEdit} dir="ltr" />
        </div>

        <div className="pt-4 border-t border-neutral-200">
          <h4 className="text-sm font-bold text-neutral-800 mb-3 flex items-center gap-2">
            <QrCode size={16} className="text-primary-700" /> الدفع الإلكتروني (QR + البنك + الشروط)
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="مسار صورة QR (للدفع)" value={company.qrCodeUrl} onChange={(e) => setCompany({ ...company, qrCodeUrl: e.target.value })} disabled={!canEdit} dir="ltr" help="/icons/bankak_qr.png أو رابط خارجي" />
            <div className="flex items-center gap-3 p-3 bg-neutral-50 rounded-md border border-neutral-200">
              <img src={company.qrCodeUrl || '/icons/bankak_qr.png'} alt="QR" className="w-20 h-20 object-contain border border-neutral-300 rounded bg-white" onError={(e) => { e.target.style.display = 'none'; }} />
              <div className="text-xs text-neutral-600">
                <p className="font-bold mb-1 flex items-center gap-1"><QrCode size={12} /> معاينة QR</p>
                <p>امسح الكود للتحقق</p>
              </div>
            </div>
            <Input label="اسم البنك" value={company.bankName} onChange={(e) => setCompany({ ...company, bankName: e.target.value })} disabled={!canEdit} help="مثال: بنك الخرطوم" />
            <Input label="رقم الحساب البنكي" value={company.bankAccountNumber} onChange={(e) => setCompany({ ...company, bankAccountNumber: e.target.value })} disabled={!canEdit} dir="ltr" help="مثال: 1234567890" />
            <Input label="اسم صاحب الحساب" value={company.bankAccountName} onChange={(e) => setCompany({ ...company, bankAccountName: e.target.value })} disabled={!canEdit} help="مثال: شركة توب فارما" />
          </div>

          {(company.bankName || company.bankAccountNumber) && (
            <div className="mt-3 bg-info-50 border border-info-200 rounded-md p-3 text-sm">
              <p className="font-bold text-info-900 mb-1 flex items-center gap-1"><Banknote size={14} /> معاينة معلومات البنك:</p>
              <p className="text-info-800 font-mono text-xs">
                حساب الشركة (بنك): {company.bankName || '—'} - {company.bankAccountNumber || '—'} باسم: {company.bankAccountName || company.name || '—'}
              </p>
            </div>
          )}

          <div className="mt-4">
            <label className="block mb-1.5 text-sm font-medium text-neutral-700 flex items-center gap-1"><FileText size={14} /> شروط الفاتورة (سطر لكل شرط)</label>
            <textarea value={company.terms} onChange={(e) => setCompany({ ...company, terms: e.target.value })} disabled={!canEdit} rows={3} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm disabled:opacity-50" />
            {company.terms && (
              <div className="mt-2 bg-neutral-50 border border-neutral-200 rounded p-2 text-xs">
                <p className="font-bold text-neutral-700 mb-1">معاينة الشروط:</p>
                {company.terms.split('\n').filter(Boolean).map((line, i) => (
                  <p key={i} className="text-neutral-600">• {line}</p>
                ))}
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      {/* 2. المبيعات */}
      <SectionCard id="sales" title="إعدادات المبيعات والتسعير" subtitle="الهامش، الخصم، الفترات، التجاوزات" icon={TrendingUp} isOpen={openSections.sales} onToggle={toggleSection} isDirty={dirtySections.sales} saving={saving.sales} canEdit={canEdit} onSave={handleSave}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="الحد الأدنى للهامش (%)" type="number" min="0" max="100" value={sales.minMarginPercent ?? 10} onChange={(e) => setSales({ ...sales, minMarginPercent: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="أقصى خصم مسموح (%)" type="number" min="0" max="100" value={sales.maxDiscountPercent ?? 15} onChange={(e) => setSales({ ...sales, maxDiscountPercent: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="مهلة الإرجاع (أيام)" type="number" min="0" max="90" value={sales.returnGracePeriodDays ?? 7} onChange={(e) => setSales({ ...sales, returnGracePeriodDays: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="شروط الدفع الافتراضية (أيام)" type="number" min="0" max="365" value={sales.defaultPaymentTerms ?? 30} onChange={(e) => setSales({ ...sales, defaultPaymentTerms: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="عتبة 'قاربة الانتهاء' (أيام)" type="number" min="1" max="365" value={sales.nearExpiryThresholdDays ?? 30} onChange={(e) => setSales({ ...sales, nearExpiryThresholdDays: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="أقصى خصم للدفعات القاربة للانتهاء (%)" type="number" min="0" max="100" value={sales.nearExpiryMaxDiscountPercent ?? 30} onChange={(e) => setSales({ ...sales, nearExpiryMaxDiscountPercent: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="سقف قيمة الفاتورة (SDG)" type="number" min="0" value={sales.maxInvoiceValue ?? 500000} onChange={(e) => setSales({ ...sales, maxInvoiceValue: Number(e.target.value) })} disabled={!canEdit} help="0 = بلا سقف" />
          <Input label="أيام تذكير الأقساط" type="number" min="0" max="30" value={sales.installmentReminderDays ?? 3} onChange={(e) => setSales({ ...sales, installmentReminderDays: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="حافز تحصيل المندوب (%)" type="number" min="0" max="100" value={sales.salesRepCollectIncentivePercent ?? 3} onChange={(e) => setSales({ ...sales, salesRepCollectIncentivePercent: Number(e.target.value) })} disabled={!canEdit} />
          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">سياسة حد الائتمان</label>
            <select value={sales.creditLimitEnforcement || 'warn'} onChange={(e) => setSales({ ...sales, creditLimitEnforcement: e.target.value })} disabled={!canEdit} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm disabled:opacity-50">
              <option value="warn">تحذير</option>
              <option value="block">حظر</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-neutral-100">
          <Checkbox label="السماح بتجاوز حدود الأسعار" checked={sales.allowPriceOverrides} onChange={(v) => setSales({ ...sales, allowPriceOverrides: v })} disabled={!canEdit} />
          <Checkbox label="السماح بمخزون سالب" checked={sales.allowNegativeStock} onChange={(v) => setSales({ ...sales, allowNegativeStock: v })} disabled={!canEdit} />
          <Checkbox label="تأثير البونص على تكلفة الوحدة" checked={sales.bonusAffectsUnitCost} onChange={(v) => setSales({ ...sales, bonusAffectsUnitCost: v })} disabled={!canEdit} />
        </div>
      </SectionCard>

      {/* 3. المخزون */}
      <SectionCard id="inventory" title="إعدادات المخزون" subtitle="تحذيرات الانتهاء وإعادة الطلب" icon={Package} isOpen={openSections.inventory} onToggle={toggleSection} isDirty={dirtySections.inventory} saving={saving.inventory} canEdit={canEdit} onSave={handleSave}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="عتبة تحذير قرب الانتهاء (أيام)" type="number" min="1" max="365" value={inventory.expiryWarningDays ?? 90} onChange={(e) => setInventory({ ...inventory, expiryWarningDays: Number(e.target.value) })} disabled={!canEdit} />
          <div className="flex items-end">
            <Checkbox label="تفعيل تحذيرات إعادة الطلب" checked={inventory.reorderWarningEnabled} onChange={(v) => setInventory({ ...inventory, reorderWarningEnabled: v })} disabled={!canEdit} />
          </div>
        </div>
      </SectionCard>

      {/* 4. المالية */}
      <SectionCard id="finance" title="إعدادات المالية" subtitle="تذكيرات الفواتير" icon={Wallet} isOpen={openSections.finance} onToggle={toggleSection} isDirty={dirtySections.finance} saving={saving.finance} canEdit={canEdit} onSave={handleSave}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="تذكير الفواتير قبل (أيام)" type="number" min="0" max="30" value={finance.invoiceReminderDays ?? 3} onChange={(e) => setFinance({ ...finance, invoiceReminderDays: Number(e.target.value) })} disabled={!canEdit} />
        </div>
        <div className="pt-3 border-t border-neutral-100">
          <Checkbox label="تفعيل التذكيرات المالية" checked={finance.remindersEnabled} onChange={(v) => setFinance({ ...finance, remindersEnabled: v })} disabled={!canEdit} />
        </div>
      </SectionCard>

      {/* 5. الأمان */}
      <SectionCard id="security" title="إعدادات الأمان" subtitle="الجلسات، القفل، كلمة المرور" icon={Shield} isOpen={openSections.security} onToggle={toggleSection} isDirty={dirtySections.security} saving={saving.security} canEdit={canEdit} onSave={handleSave}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="مدة الجلسة (ساعات)" type="number" min="1" max="72" value={security.sessionHours ?? 8} onChange={(e) => setSecurity({ ...security, sessionHours: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="مهلة الخمول (دقائق)" type="number" min="5" max="240" value={security.idleTimeoutMinutes ?? 30} onChange={(e) => setSecurity({ ...security, idleTimeoutMinutes: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="أقصى محاولات دخول فاشلة" type="number" min="3" max="20" value={security.maxFailedLogins ?? 5} onChange={(e) => setSecurity({ ...security, maxFailedLogins: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="مدة القفل (دقائق)" type="number" min="1" max="1440" value={security.lockDurationMinutes ?? 15} onChange={(e) => setSecurity({ ...security, lockDurationMinutes: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="الحد الأدنى لطول كلمة المرور" type="number" min="6" max="32" value={security.passwordMinLength ?? 8} onChange={(e) => setSecurity({ ...security, passwordMinLength: Number(e.target.value) })} disabled={!canEdit} />
        </div>
      </SectionCard>

            {/* 6. الطباعة */}
      <SectionCard id="print" title="إعدادات الطباعة" subtitle="الترويسة، التذييل، العلامة المائية، والأحجام" icon={Printer} isOpen={openSections.print} onToggle={toggleSection} isDirty={dirtySections.print} saving={saving.print} canEdit={canEdit} onSave={handleSave}>
        <div className="space-y-4">
          {/* الترويسة والتذييل */}
          <div className="grid grid-cols-1 gap-4">
            <Input label="ترويسة الفاتورة" value={print.invoiceHeader || ''} onChange={(e) => setPrint({ ...print, invoiceHeader: e.target.value })} disabled={!canEdit} />
            <Input label="تذييل الفاتورة" value={print.invoiceFooter || ''} onChange={(e) => setPrint({ ...print, invoiceFooter: e.target.value })} disabled={!canEdit} />
          </div>

          {/* إعدادات العلامة المائية */}
          <div className="pt-4 border-t border-neutral-200">
            <h4 className="text-sm font-bold text-neutral-800 mb-3 flex items-center gap-2">
              <FileText size={16} className="text-primary-700" /> العلامة المائية (Watermark)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <Checkbox label="إظهار شعار الشركة كعلامة مائية" checked={print.showLogoWatermark !== false} onChange={(v) => setPrint({ ...print, showLogoWatermark: v })} disabled={!canEdit} />
              <Input label="شفافية العلامة المائية (0–0.5)" type="number" min="0" max="0.5" step="0.01" value={print.watermarkOpacity ?? 0.08} onChange={(e) => setPrint({ ...print, watermarkOpacity: Number(e.target.value) })} disabled={!canEdit} help="0 = شفاف تماماً، 0.5 = واضح جداً" />
              <Input label="حجم العلامة المائية (مم)" type="number" min="50" max="200" value={print.watermarkSize ?? 120} onChange={(e) => setPrint({ ...print, watermarkSize: Number(e.target.value) })} disabled={!canEdit} help="المقاس الافتراضي 120" />
            </div>
          </div>

          {/* أحجام العناصر */}
          <div className="pt-4 border-t border-neutral-200">
            <h4 className="text-sm font-bold text-neutral-800 mb-3 flex items-center gap-2">
              <Printer size={16} className="text-primary-700" /> أحجام العناصر في الطباعة
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input label="حجم الخط الأساسي (px)" type="number" min="8" max="16" value={print.fontSizeBase ?? 10} onChange={(e) => setPrint({ ...print, fontSizeBase: Number(e.target.value) })} disabled={!canEdit} help="المقاس الافتراضي 10" />
              <Input label="عرض الشعار (px)" type="number" min="40" max="120" value={print.logoSize ?? 65} onChange={(e) => setPrint({ ...print, logoSize: Number(e.target.value) })} disabled={!canEdit} help="المقاس الافتراضي 65" />
              <Input label="حجم رمز QR (px)" type="number" min="80" max="200" value={print.qrSize ?? 144} onChange={(e) => setPrint({ ...print, qrSize: Number(e.target.value) })} disabled={!canEdit} help="المقاس الافتراضي 144" />
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 7. Backup */}
      <SectionCard id="backup" title="النسخ الاحتياطي" subtitle="النسخ التلقائي اليومي 02:00" icon={Database} isOpen={openSections.backup} onToggle={toggleSection} isDirty={false} saving={false} canEdit={false} onSave={() => {}}>
        <div className="bg-info-50 border border-info-200 rounded-md p-3 text-sm text-info-800 flex items-start gap-2">
          <Database size={18} className="flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold mb-1">النسخ الاحتياطي التلقائي</p>
            <p className="text-xs">يتم نسخ قاعدة البيانات يومياً 02:00 صباحاً.</p>
          </div>
        </div>
        <Button variant="primary" onClick={() => navigate('/backup')} icon={Database}>
          الانتقال إلى صفحة النسخ الاحتياطي
        </Button>
      </SectionCard>
    </div>
  );
}