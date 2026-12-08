/**
 * @file PurchaseReceiptForm.jsx
 * @description نموذج إنشاء / تعديل إيصال استلام مشتريات.
 * ✅ v13.0 (2026-12-08):
 * - تحويل حقل المورد من Select إلى بحث ديناميكي (Autocomplete).
 * - إضافة Debounce للبحث عن الموردين.
 * - إغلاق نتائج البحث عند النقر خارجها.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Search, X, Package, AlertCircle, Loader2,
  Receipt, Trash2, Banknote,
} from 'lucide-react';

import * as suppliersAPI from '../../api/suppliersAPI.js';
import * as warehousesAPI from '../../api/warehousesAPI.js';
import * as itemsAPI from '../../api/itemsAPI.js';
import * as purchaseReceiptsAPI from '../../api/purchaseReceiptsAPI.js';

import { useToast } from '../../hooks/useToast.js';
import Button from '../UI/Button.jsx';
import Input from '../UI/Input.jsx';
import { formatCurrency } from '../../utils/formatters.js';

// ═══════════════════════════════════════════════
// مكونات فرعية
// ═══════════════════════════════════════════════

function Section({ title, icon: Icon, children, description }) {
  return (
    <div className="bg-white border border-neutral-200 rounded-lg p-4 shadow-sm">
      <div className="flex items-center gap-2 mb-3 pb-2 border-b border-neutral-200">
        {Icon && <Icon size={18} className="text-primary-700" />}
        <h3 className="font-bold text-neutral-900">{title}</h3>
        {description && <span className="text-xs text-neutral-500">— {description}</span>}
      </div>
      {children}
    </div>
  );
}

function Select({ label, value, onChange, options, required, disabled, placeholder = '— اختر —' }) {
  return (
    <div>
      {label && (
        <label className="block mb-1.5 text-sm font-medium text-neutral-700">
          {label}{required && <span className="text-danger-600 mr-1">*</span>}
        </label>
      )}
      <select value={value} onChange={onChange} disabled={disabled}
        className={`w-full px-3 py-2 rounded-md border border-neutral-300 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-500 ${disabled ? 'bg-neutral-100 cursor-not-allowed' : ''}`}>
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  );
}

// Helpers
const blockDecimalKeys = (e) => {
  if (['.', ',', '-', 'e', 'E', '+'].includes(e.key)) e.preventDefault();
};

// ═══════════════════════════════════════════════
// المكون الرئيسي
// ═══════════════════════════════════════════════

function PurchaseReceiptForm({ mode = 'new', initialData = null, onSuccess, onCancel }) {
  const toast = useToast();
  const searchContainerRef = useRef(null);
  const supplierSearchRef = useRef(null);

  const isEdit = mode === 'edit';

  const [warehouses, setWarehouses] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  // الحقول الأساسية - معبأة من initialData إن وُجد
  const [supplier, setSupplier] = useState(initialData?.supplier?._id || initialData?.supplier || '');
  const [supplierSearch, setSupplierSearch] = useState(initialData?.supplier?.name || '');
  const [debouncedSupplierSearch, setDebouncedSupplierSearch] = useState('');
  const [showSupplierResults, setShowSupplierResults] = useState(false);
  const [searchingSuppliers, setSearchingSuppliers] = useState(false);
  const [supplierResults, setSupplierResults] = useState([]);

  const [warehouse, setWarehouse] = useState(initialData?.warehouse?._id || initialData?.warehouse || '');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState(initialData?.supplierInvoiceNumber || '');
  const [receiptDate, setReceiptDate] = useState(
    initialData?.receiptDate
      ? new Date(initialData.receiptDate).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );
  const [items, setItems] = useState(() => {
    if (!initialData?.items) return [];
    return initialData.items.map((it) => ({
      itemId: it.item?._id || it.item,
      item: it.item,
      itemName: it.item?.tradeName || it.itemName || '',
      batch: it.batch || '',
      productionDate: it.productionDate ? new Date(it.productionDate).toISOString().slice(0, 10) : '',
      expiry: it.expiry ? new Date(it.expiry).toISOString().slice(0, 10) : '',
      quantity: it.quantity || 1,
      unit: it.unit || '',
      unitCost: it.unitCost || 0,
      unitPrice: it.unitPrice || 0,
      total: it.total || 0,
      bonusQuantity: it.bonusQuantity || 0,
      bonusPolicy: it.bonusPolicy || '',
    }));
  });

  const [discount, setDiscount] = useState(String(initialData?.discount || '0'));
  const [taxRate, setTaxRate] = useState(String(initialData?.taxRate || '0'));

  const [paymentType, setPaymentType] = useState(initialData?.paymentType || 'cash');
  const [dueDate, setDueDate] = useState(
    initialData?.dueDate ? new Date(initialData.dueDate).toISOString().slice(0, 10) : ''
  );
  const [initialAmount, setInitialAmount] = useState(String(initialData?.paidAmount || '0'));
  const [initialMethod, setInitialMethod] = useState(initialData?.initialPayment?.method || 'cash');

  const [notes, setNotes] = useState(initialData?.notes || '');

  const [itemSearch, setItemSearch] = useState('');
  const [debouncedItemSearch, setDebouncedItemSearch] = useState('');
  const [itemResults, setItemResults] = useState([]);
  const [searchingItems, setSearchingItems] = useState(false);
  const [showItemResults, setShowItemResults] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  // تحميل المستودعات (والموردين اختيارياً للعرض الأولي)
  useEffect(() => {
    const loadOptions = async () => {
      setLoadingOptions(true);
      try {
        const whRes = await warehousesAPI.listWarehouses({ limit: 100, isActive: true });
        const whs = whRes.items || [];
        setWarehouses(whs);
        if (!isEdit) {
          const defaultWh = whs.find((w) => w.isDefault);
          if (defaultWh && !warehouse) setWarehouse(defaultWh.id);
        }
      } catch {
        toast.error('فشل تحميل البيانات الأساسية.');
      } finally {
        setLoadingOptions(false);
      }
    };
    loadOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ✅ Debounce بحث الموردين
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSupplierSearch(supplierSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [supplierSearch]);

  // ✅ جلب الموردين عند البحث
  useEffect(() => {
    const loadSuppliers = async () => {
      setSearchingSuppliers(true);
      try {
        const result = await suppliersAPI.listSuppliers({
          search: debouncedSupplierSearch,
          isActive: true,
          limit: 50,
        });
        setSupplierResults(result.items || []);
      } catch {
        setSupplierResults([]);
      } finally {
        setSearchingSuppliers(false);
      }
    };
    if (showSupplierResults) loadSuppliers();
  }, [debouncedSupplierSearch, showSupplierResults]);

  // ✅ إغلاق نتائج الموردين عند النقر خارجها
  useEffect(() => {
    if (!showSupplierResults) return undefined;
    const handleClick = (e) => {
      if (supplierSearchRef.current && !supplierSearchRef.current.contains(e.target)) {
        setShowSupplierResults(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showSupplierResults]);

  // البحث عن الأصناف
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedItemSearch(itemSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [itemSearch]);

  useEffect(() => {
    if (!showItemResults) return;
    const searchItems = async () => {
      setSearchingItems(true);
      try {
        const result = await itemsAPI.listItems({
          search: debouncedItemSearch || undefined,
          isActive: true,
          limit: 10,
        });
        setItemResults(result.items || []);
      } catch {
        setItemResults([]);
      } finally {
        setSearchingItems(false);
      }
    };
    searchItems();
  }, [debouncedItemSearch, showItemResults]);

  useEffect(() => {
    if (!showItemResults) return undefined;
    const handleClick = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowItemResults(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showItemResults]);

  const handlePickSupplier = (sup) => {
    setSupplier(sup.id || sup._id);
    setSupplierSearch(sup.name || '');
    setShowSupplierResults(false);
  };

  const handlePickItem = (item) => {
    const baseCost = Number(item.units?.base?.cost) || 0;
    const basePrice = Number(item.units?.base?.price) || 0;
    const rawId = item.id || item._id || '';
    const itemId = typeof rawId === 'string' ? rawId : String(rawId);
    if (!itemId) { toast.error('الصنف المحدد لا يحتوي على معرف صالح.'); return; }

    const newRow = {
      itemId,
      item,
      itemName: item.tradeName || item.name || '—',
      batch: '',
      productionDate: '',
      expiry: '',
      quantity: 1,
      unit: item.units?.base?.name || item.supportedUnits?.[0] || '',
      unitCost: baseCost,
      unitPrice: basePrice,
      total: baseCost,
      bonusQuantity: 0,
      bonusPolicy: '',
    };

    setItems((prev) => [...prev, newRow]);
    setShowItemResults(false);
    setItemSearch('');
    setItemResults([]);
  };

  const updateItemField = (index, field, value) => {
    setItems((prev) => {
      const newItems = [...prev];
      const item = { ...newItems[index] };

      if (['quantity', 'bonusQuantity'].includes(field)) {
        if (value === '') { item[field] = 0; }
        else {
          const n = Math.floor(Number(value));
          if (Number.isNaN(n) || n < 0) return prev;
          item[field] = n;
        }
      } else if (['unitCost', 'unitPrice'].includes(field)) {
        item[field] = value === '' ? 0 : parseFloat(value) || 0;
      } else {
        item[field] = value;
      }

      if (['quantity', 'unitCost'].includes(field)) {
        const qty = field === 'quantity' ? item[field] : (item.quantity || 0);
        const cost = field === 'unitCost' ? item[field] : (item.unitCost || 0);
        item.total = Math.round(qty * cost * 100) / 100;
      }

      newItems[index] = item;
      return newItems;
    });
  };

  const removeItem = (index) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  // الحسابات
  const subtotal = useMemo(() => items.reduce((sum, i) => sum + (parseFloat(i.total) || 0), 0), [items]);
  const discountAmount = parseFloat(discount) || 0;
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const taxAmount = useMemo(() => Math.round((taxableAmount * (parseFloat(taxRate) || 0)) / 100 * 100) / 100, [taxableAmount, taxRate]);
  const total = useMemo(() => Math.round((taxableAmount + taxAmount) * 100) / 100, [taxableAmount, taxAmount]);
  const bonusTotal = useMemo(() => items.reduce((s, it) => s + (parseFloat(it.bonusQuantity) || 0), 0), [items]);
  const paidAmount = paymentType === 'cash' ? total : parseFloat(initialAmount) || 0;
  const remainingAmount = Math.max(0, total - paidAmount);

  const validate = () => {
    const errors = [];
    if (!supplier) errors.push('المورّد مطلوب');
    if (!warehouse) errors.push('المخزن مطلوب');
    if (items.length === 0) errors.push('يجب إضافة بند واحد على الأقل');

    for (const it of items) {
      if (!it.itemId) { errors.push(`معرف الصنف مفقود للبند "${it.itemName}"`); break; }
      if (!it.batch?.trim()) { errors.push(`رقم الدفعة مطلوب للبند "${it.itemName}"`); break; }
      if (!it.expiry) { errors.push(`تاريخ الصلاحية مطلوب للبند "${it.itemName}"`); break; }
      if (!Number.isInteger(it.quantity) || it.quantity <= 0) { errors.push(`الكمية يجب أن تكون عدداً صحيحاً أكبر من صفر للبند "${it.itemName}"`); break; }
      if (it.unitCost <= 0) { errors.push(`التكلفة يجب أن تكون أكبر من صفر للبند "${it.itemName}"`); break; }
    }

    if (paymentType !== 'cash' && !dueDate) errors.push('تاريخ الاستحقاق مطلوب');
    if (paidAmount > total + 0.01) errors.push('المبلغ المدفوع أكبر من الإجمالي');

    if (errors.length > 0) { toast.error(errors[0]); return false; }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setIsSubmitting(true);

    const payload = {
      supplierId: supplier,
      warehouse,
      supplierInvoiceNumber: supplierInvoiceNumber.trim() || undefined,
      receiptDate: new Date(receiptDate).toISOString(),
      items: items.map((i) => ({
        itemId: i.itemId,
        batch: i.batch.trim().toUpperCase(),
        productionDate: i.productionDate || undefined,
        expiry: new Date(i.expiry).toISOString(),
        quantity: Math.floor(Number(i.quantity)) || 0,
        unit: i.unit || '',
        unitCost: i.unitCost,
        unitPrice: i.unitPrice || 0,
        total: Math.round(i.quantity * i.unitCost * 100) / 100,
        bonusQuantity: Math.floor(Number(i.bonusQuantity)) || 0,
        bonusPolicy: i.bonusPolicy || '',
      })),
      subtotal,
      discount: discountAmount,
      taxRate: parseFloat(taxRate) || 0,
      taxAmount,
      total,
      paymentType,
      initialPayment: paidAmount,
      initialPaymentMethod: paymentType === 'cash' ? 'cash' : initialMethod,
      paidAmount,
      remainingAmount,
      dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
      notes: notes || undefined,
    };

    try {
      if (isEdit) {
        await purchaseReceiptsAPI.updatePurchaseReceipt(initialData._id || initialData.id, payload);
      } else {
        await purchaseReceiptsAPI.createPurchaseReceipt(payload);
      }
      onSuccess?.();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || (isEdit ? 'فشل تعديل الإيصال.' : 'فشل إنشاء الإيصال.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loadingOptions) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={32} className="animate-spin text-primary-700" />
        <span className="mr-3 text-neutral-600">جاري تحميل البيانات...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* 1. البيانات الأساسية */}
      <Section title="بيانات المورّد والإيصال" icon={Receipt}>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {/* ✅ حقل بحث المورد الجديد */}
          <div className="relative" ref={supplierSearchRef}>
            <label className="block mb-1.5 text-sm font-medium text-neutral-700">
              المورّد <span className="text-danger-600 mr-1">*</span>
            </label>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" size={16} />
              <input
                type="text"
                placeholder="ابحث باسم المورد أو الكود..."
                value={supplierSearch}
                onChange={(e) => {
                  setSupplierSearch(e.target.value);
                  setShowSupplierResults(true);
                }}
                onFocus={() => setShowSupplierResults(true)}
                className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm focus:ring-2 focus:ring-primary-200 outline-none"
                required
              />
            </div>

            {searchingSuppliers && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-lg p-3 text-center text-sm text-neutral-500 z-30">
                <Loader2 size={16} className="inline animate-spin mr-2" /> جاري البحث...
              </div>
            )}

            {showSupplierResults && !searchingSuppliers && supplierResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-lg max-h-64 overflow-y-auto z-30">
                {supplierResults.map((s) => (
                  <button
                    key={s.id || s._id}
                    type="button"
                    onClick={() => handlePickSupplier(s)}
                    className="w-full text-right px-4 py-2 hover:bg-primary-50 border-b border-neutral-100 last:border-b-0"
                  >
                    <p className="font-medium text-neutral-900">{s.name} {s.code ? `(${s.code})` : ''}</p>
                    <p className="text-xs text-neutral-500">{s.phone || ''}</p>
                  </button>
                ))}
              </div>
            )}

            {showSupplierResults && !searchingSuppliers && supplierResults.length === 0 && debouncedSupplierSearch.length >= 2 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-warning-50 border border-warning-200 rounded-md shadow-lg p-3 text-center text-sm text-warning-800 z-30">
                ⚠️ لا توجد موردين مطابقين
              </div>
            )}
          </div>

          <Select label="المخزن المستقبِل" required value={warehouse} onChange={(e) => setWarehouse(e.target.value)}
            options={warehouses.map((w) => ({ value: w.id, label: `${w.name}${w.isDefault ? ' (افتراضي)' : ''}` }))} />
          <Input label="رقم فاتورة المورّد" value={supplierInvoiceNumber} onChange={(e) => setSupplierInvoiceNumber(e.target.value)} placeholder="اختياري" maxLength={50} />
          <Input label="تاريخ الاستلام" type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} required />
        </div>
      </Section>

      {/* 2. البنود */}
      <Section title="البنود" icon={Package} description={`${items.length} بند`}>
        <div className="relative mb-3" ref={searchContainerRef}>
          <Input placeholder="ابحث بالاسم التجاري/العلمي/الباركود..." icon={Search}
            value={itemSearch} onChange={(e) => setItemSearch(e.target.value)}
            onFocus={() => setShowItemResults(true)} />
          {searchingItems && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border rounded-md shadow-lg p-3 text-center text-sm text-neutral-500 z-20">
              <Loader2 size={16} className="inline animate-spin mr-2" /> جاري البحث...
            </div>
          )}
          {showItemResults && itemResults.length > 0 && !searchingItems && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border rounded-md shadow-lg max-h-64 overflow-y-auto z-20">
              {itemResults.map((item) => (
                <button key={item.id} type="button" onClick={() => handlePickItem(item)}
                  className="w-full text-right px-4 py-2 hover:bg-primary-50 border-b last:border-b-0">
                  <p className="font-medium text-neutral-900">{item.tradeName || item.name}</p>
                  <p className="text-xs text-neutral-500">{item.scientificName}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <div className="border-2 border-dashed border-neutral-300 rounded-lg p-12 text-center bg-neutral-50">
            <Package size={48} className="mx-auto text-neutral-400 mb-3" />
            <p className="text-neutral-600">لا توجد بنود بعد. ابحث عن صنف أعلاه لإضافته.</p>
          </div>
        ) : (
          <div className="border border-neutral-200 rounded-lg overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gradient-to-b from-neutral-50 to-neutral-100 border-b-2 border-neutral-300">
                  <tr>
                    <th className="px-4 py-3 text-right font-bold text-neutral-700 min-w-[240px]">الصنف</th>
                    <th className="px-4 py-3 text-center font-bold text-neutral-700 min-w-[140px]">رقم الدفعة *</th>
                    <th className="px-4 py-3 text-center font-bold text-neutral-700 min-w-[150px]">تاريخ الإنتاج</th>
                    <th className="px-4 py-3 text-center font-bold text-neutral-700 min-w-[150px]">تاريخ الصلاحية *</th>
                    <th className="px-4 py-3 text-center font-bold text-neutral-700 min-w-[110px]">الكمية *</th>
                    <th className="px-4 py-3 text-center font-bold text-success-700 min-w-[110px] bg-success-50">بونص</th>
                    <th className="px-4 py-3 text-center font-bold text-neutral-700 min-w-[110px]">الوحدة</th>
                    <th className="px-4 py-3 text-center font-bold text-neutral-700 min-w-[130px]">التكلفة *</th>
                    <th className="px-4 py-3 text-center font-bold text-neutral-700 min-w-[130px]">سعر البيع</th>
                    <th className="px-4 py-3 text-left font-bold text-neutral-700 min-w-[140px]">الإجمالي</th>
                    <th className="px-3 py-3 w-14" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {items.map((it, idx) => (
                    <tr key={idx} className="hover:bg-primary-50/30 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-medium text-neutral-900 text-sm">{it.itemName}</p>
                        {it.item?.scientificName && <p className="text-xs text-neutral-500 mt-0.5">{it.item.scientificName}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <input type="text" value={it.batch} onChange={(e) => updateItemField(idx, 'batch', e.target.value.toUpperCase())}
                          placeholder="B-001" className="w-full px-3 py-2 text-center rounded-md border border-neutral-300 text-sm font-mono focus:ring-2 focus:ring-primary-300 focus:border-primary-500 outline-none" maxLength={50} />
                      </td>
                      <td className="px-4 py-3">
                        <input type="date" value={it.productionDate} onChange={(e) => updateItemField(idx, 'productionDate', e.target.value)}
                          className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm focus:ring-2 focus:ring-primary-300 focus:border-primary-500 outline-none" />
                      </td>
                      <td className="px-4 py-3">
                        <input type="date" value={it.expiry} onChange={(e) => updateItemField(idx, 'expiry', e.target.value)}
                          className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm focus:ring-2 focus:ring-primary-300 focus:border-primary-500 outline-none" />
                      </td>
                      <td className="px-4 py-3">
                        <input type="number" value={it.quantity} onChange={(e) => updateItemField(idx, 'quantity', e.target.value)}
                          onKeyDown={blockDecimalKeys} min="1" step="1" inputMode="numeric"
                          className="w-full px-3 py-2 text-center rounded-md border border-neutral-300 text-sm numeric focus:ring-2 focus:ring-primary-300 focus:border-primary-500 outline-none" />
                      </td>
                      <td className="px-4 py-3 bg-success-50/30">
                        <input type="number" value={it.bonusQuantity || ''} onChange={(e) => updateItemField(idx, 'bonusQuantity', e.target.value)}
                          onKeyDown={blockDecimalKeys} min="0" step="1" inputMode="numeric" placeholder="0"
                          className="w-full px-3 py-2 text-center rounded-md border border-success-300 bg-white text-sm numeric text-success-800 focus:ring-2 focus:ring-success-300 focus:border-success-500 outline-none" />
                      </td>
                      <td className="px-4 py-3 text-center text-sm text-neutral-700">{it.unit || '—'}</td>
                      <td className="px-4 py-3">
                        <input type="number" value={it.unitCost} onChange={(e) => updateItemField(idx, 'unitCost', e.target.value)}
                          min="0" step="any"
                          className="w-full px-3 py-2 text-left rounded-md border border-neutral-300 text-sm numeric focus:ring-2 focus:ring-primary-300 focus:border-primary-500 outline-none" />
                      </td>
                      <td className="px-4 py-3">
                        <input type="number" value={it.unitPrice} onChange={(e) => updateItemField(idx, 'unitPrice', e.target.value)}
                          min="0" step="any"
                          className="w-full px-3 py-2 text-left rounded-md border border-neutral-300 text-sm numeric focus:ring-2 focus:ring-primary-300 focus:border-primary-500 outline-none" />
                      </td>
                      <td className="px-4 py-3 text-left numeric font-bold text-neutral-900 text-sm">{formatCurrency(it.total || 0, false)}</td>
                      <td className="px-3 py-3 text-center">
                        <button type="button" onClick={() => removeItem(idx)} className="p-2 rounded-md text-danger-600 hover:bg-danger-50 transition-colors" title="حذف البند">
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-gradient-to-b from-neutral-50 to-neutral-100 border-t-2 border-neutral-300">
                  <tr>
                    <td colSpan={8} className="px-4 py-3 text-sm text-neutral-700 text-left font-medium">
                      إجمالي البنود: <strong className="numeric text-neutral-900">{items.length}</strong>
                      {bonusTotal > 0 && <span className="mr-3 text-success-700"> | بونص: <strong className="numeric">{bonusTotal}</strong></span>}
                    </td>
                    <td className="px-4 py-3 text-left" colSpan={2}>
                      <span className="text-xl font-bold numeric text-primary-800">{formatCurrency(subtotal)}</span>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        <div className="mt-3 flex items-start gap-2 bg-info-50 border border-info-200 rounded-md p-2 text-xs text-info-800">
          <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
          <span>الحقول الإلزامية: <strong>رقم الدفعة</strong>، <strong>تاريخ الصلاحية</strong>، <strong>الكمية</strong>، <strong>التكلفة</strong>.</span>
        </div>

        {items.some((it) => Number(it.bonusQuantity) > 0) && (
          <div className="mt-3 space-y-2 bg-success-50 border border-success-200 rounded-lg p-3">
            <div className="flex items-center gap-2 text-sm font-bold text-success-900">
              📦 تفاصيل البونص — إجمالي: <span className="numeric">{bonusTotal}</span> وحدة
            </div>
            {items.map((it, idx) => {
              if (!Number(it.bonusQuantity)) return null;
              return (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-xs text-neutral-700 min-w-[120px] truncate">{it.itemName}:</span>
                  <input type="text" value={it.bonusPolicy || ''} onChange={(e) => updateItemField(idx, 'bonusPolicy', e.target.value)}
                    placeholder="سياسة البونص (مثال: 20+2 مجاناً)"
                    className="flex-1 px-2 py-1 rounded border border-success-300 bg-white text-xs" maxLength={100} />
                </div>
              );
            })}
          </div>
        )}
      </Section>

      {/* 3. المالية والدفع */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Section title="الملخص المالي" icon={Banknote}>
          <div className="space-y-3">
            <div className="flex justify-between text-sm"><span className="text-neutral-600">المجموع الفرعي</span><span className="numeric font-medium">{formatCurrency(subtotal, false)}</span></div>
            <div>
              <label className="block mb-1.5 text-sm font-medium text-neutral-700">خصم المورد</label>
              <input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} min="0" step="any"
                className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm numeric outline-none focus:ring-2 focus:ring-primary-200" />
            </div>
            <div>
              <label className="block mb-1.5 text-sm font-medium text-neutral-700">الضريبة %</label>
              <input type="number" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} min="0" max="100" step="any"
                className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm numeric outline-none focus:ring-2 focus:ring-primary-200" />
            </div>
            <div className="border-t pt-3 flex justify-between items-center">
              <span className="font-bold text-neutral-900">الإجمالي</span>
              <span className="text-xl font-bold numeric text-primary-800">{formatCurrency(total)}</span>
            </div>
          </div>
        </Section>

        <Section title="الدفع" icon={Banknote}>
          <div className="space-y-3">
            <Select label="نوع الدفع" required value={paymentType} onChange={(e) => setPaymentType(e.target.value)}
              options={[
                { value: 'cash', label: 'نقدي (كامل)' },
                { value: 'credit', label: 'آجل (كامل)' },
                { value: 'partial', label: 'جزئي' },
              ]} />
            {paymentType !== 'cash' && (
              <Input label="تاريخ الاستحقاق" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
            )}
            {paymentType === 'partial' && (
              <>
                <Input label="الدفعة الأولى" type="number" value={initialAmount} onChange={(e) => setInitialAmount(e.target.value)} min="0" max={total} step="any" required />
                {paidAmount > 0 && (
                  <Select label="طريقة الدفع" value={initialMethod} onChange={(e) => setInitialMethod(e.target.value)}
                    options={[
                      { value: 'cash', label: 'نقدي' },
                      { value: 'bank', label: 'تحويل بنكي' },
                    ]} />
                )}
              </>
            )}
            {remainingAmount > 0 && (
              <div className="bg-warning-50 border border-warning-200 rounded-md p-2 text-sm text-warning-800 flex items-center gap-2">
                <AlertCircle size={16} />
                <span>سيُضاف <strong className="numeric">{formatCurrency(remainingAmount)}</strong> لرصيد المورّد.</span>
              </div>
            )}
          </div>
        </Section>
      </div>

      {/* 4. ملاحظات */}
      <Section title="ملاحظات" icon={X}>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000}
          className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm outline-none focus:ring-2 focus:ring-primary-200"
          placeholder="ملاحظات إدارية (اختياري)..." />
      </Section>

      {/* 5. تنبيه */}
      <div className="bg-info-50 border border-info-200 rounded-lg p-3 text-sm text-info-800 flex items-start gap-2">
        <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
        <span>{isEdit ? 'سيتم تحديث بيانات المسودة فقط.' : 'سيُحفظ الإيصال كمسودة. لن تُضاف البضاعة للمخزون حتى يُؤكَّد.'}</span>
      </div>

      {/* 6. الأزرار */}
      <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={isSubmitting}>إلغاء</Button>
        <Button type="submit" variant="primary" loading={isSubmitting} icon={Plus}>
          {isEdit ? `حفظ التعديلات (${formatCurrency(total)})` : `حفظ كمسودة (${formatCurrency(total)})`}
        </Button>
      </div>
    </form>
  );
}

export default PurchaseReceiptForm;