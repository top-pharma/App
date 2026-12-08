/**
 * @file InvoiceForm.jsx
 * @description نموذج إنشاء / تعديل مسودة فاتورة. v13.0 (2026-12-08)
 * ✅ v13.0:
 * - تحويل حقل الصيدلية من Select إلى بحث ديناميكي (Autocomplete).
 * - إضافة Debounce للبحث عن الصيدليات.
 * - إغلاق نتائج البحث عند النقر خارجها.
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingCart, Package, CreditCard, Search, Loader2, AlertCircle,
  Shield, Lock, FileEdit, Tag, CalendarClock, Plus, Trash2,
} from 'lucide-react';

import Section from '../UI/Section.jsx';
import Input from '../UI/Input.jsx';
import Select from '../UI/Select.jsx';
import Button from '../UI/Button.jsx';
import InvoiceItemsTable from './InvoiceItemsTable.jsx';
import FefoSelectorModal from './FefoSelectorModal.jsx';
import CashSelector from '../Finance/CashSelector.jsx';

import { useCustomers } from '../../context/CustomersContext.jsx';
import { useWarehouses } from '../../context/WarehousesContext.jsx';
import { useItems } from '../../context/ItemsContext.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import * as usersAPI from '../../api/usersAPI.js';
import * as invoicesAPI from '../../api/invoicesAPI.js';

const FEFO_AUTO_BATCH = 'FEFO-AUTO';

const InvoiceForm = ({
  mode = 'new',
  initialDraft = null,
  onSuccess = null,
  onSubmit,
  onSubmitDraft,
  onClose,
}) => {
  const { customers, loading: customersLoading, fetchCustomers } = useCustomers();
  const { warehouses, loading: warehousesLoading, fetchWarehouses } = useWarehouses();
  const { fetchItems } = useItems();
  const { user, isAdmin, isAccountant } = useAuth();
  const toast = useToast();
  const showToast = toast.showToast || (() => { });

  // Refs
  const searchInputRef = useRef(null);
  const pharmacySearchRef = useRef(null);

  // Basic Info
  const [pharmacy, setPharmacy] = useState(initialDraft?.pharmacy?._id || initialDraft?.pharmacy || '');
  const [salesRep, setSalesRep] = useState(() => {
    if (initialDraft?.salesRep?._id) return initialDraft.salesRep._id;
    if (initialDraft?.salesRep) return initialDraft.salesRep;
    if (user?.role === 'sales_rep') return user.id || user._id || '';
    return '';
  });
  const [warehouse, setWarehouse] = useState(initialDraft?.warehouse?._id || initialDraft?.warehouse || '');
  const [invoiceDate, setInvoiceDate] = useState(
    initialDraft?.invoiceDate
      ? new Date(initialDraft.invoiceDate).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );

  // Items
  const [items, setItems] = useState(() => {
    if (!initialDraft?.items) return [];
    return initialDraft.items.map((it) => ({
      itemId: it.item?._id || it.item,
      itemName: it.item?.tradeName || '',
      batch: it.batch || '',
      expiry: it.expiry || null,
      quantity: it.quantity || 1,
      unit: it.unit || it.item?.units?.base?.name || 'وحدة',
      unitType: it.unitType || 'base',
      unitPrice: it.unitPrice || 0,
      unitCost: it.unitCost || 0,
      total: it.total || 0,
      isBelowRecommended: false,
      overrideReason: null,
    }));
  });

  // Payment
  const [paymentType, setPaymentType] = useState(initialDraft?.paymentType || 'cash');
  const [dueDate, setDueDate] = useState(
    initialDraft?.dueDate ? new Date(initialDraft.dueDate).toISOString().slice(0, 10) : ''
  );
  const [totalInstallments, setTotalInstallments] = useState(initialDraft?.totalInstallments || 2);
  const [paidAmount, setPaidAmount] = useState(initialDraft?.paidAmount || 0);
  const [paymentMethod, setPaymentMethod] = useState(initialDraft?.paymentMethod || 'cash');
  const [cashFundId, setCashFundId] = useState('');

  // Discount
  const [discountType, setDiscountType] = useState(initialDraft?.discount?.type || '');
  const [discountValue, setDiscountValue] = useState(initialDraft?.discount?.value || 0);
  const [discountReason, setDiscountReason] = useState(initialDraft?.discount?.reason || '');

  const [notes, setNotes] = useState(initialDraft?.notes || '');

  // Installments
  const [installmentsMode, setInstallmentsMode] = useState('equal');
  const [installmentsIntervalDays, setInstallmentsIntervalDays] = useState(10);
  const [firstDueDate, setFirstDueDate] = useState('');
  const [customInstallments, setCustomInstallments] = useState([]);

  // UI States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [debouncedItemSearch, setDebouncedItemSearch] = useState('');
  const [showItemResults, setShowItemResults] = useState(false);
  const [searchingItems, setSearchingItems] = useState(false);
  const [itemResults, setItemResults] = useState([]);
  const [selectedItemForFefo, setSelectedItemForFefo] = useState(null);
  const [isFefoOpen, setIsFefoOpen] = useState(false);
  const [salesReps, setSalesReps] = useState([]);
  const [loadingSalesReps, setLoadingSalesReps] = useState(false);

  // ✅ بحث الصيدلية (Autocomplete)
  const [pharmacySearch, setPharmacySearch] = useState(
    initialDraft?.pharmacy?.name || ''
  );
  const [debouncedPharmacySearch, setDebouncedPharmacySearch] = useState('');
  const [showPharmacyResults, setShowPharmacyResults] = useState(false);
  const [searchingPharmacies, setSearchingPharmacies] = useState(false);
  const [pharmacyResults, setPharmacyResults] = useState([]);

  // Derived
  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + Number(it.unitPrice || 0) * Number(it.quantity || 0), 0),
    [items]
  );

  const discountAmount = useMemo(() => {
    if (!discountType || !discountValue) return 0;
    if (discountType === 'percentage') {
      return Math.round((subtotal * discountValue / 100) * 100) / 100;
    }
    if (discountType === 'fixed') {
      return Math.min(discountValue, subtotal);
    }
    return 0;
  }, [discountType, discountValue, subtotal]);

  const total = useMemo(() => {
    const t = subtotal - discountAmount;
    return Math.round((t + Number.EPSILON) * 100) / 100;
  }, [subtotal, discountAmount]);

  const effectivePaidAmount = useMemo(() => {
    if (paymentType === 'cash') return total;
    return Number(paidAmount) || 0;
  }, [paymentType, total, paidAmount]);

  const previewInstallments = useMemo(() => {
    if (paymentType !== 'installments') return [];
    if (installmentsMode === 'custom') {
      return customInstallments
        .filter((c) => c.dueDate && Number(c.amount) > 0)
        .map((c, idx) => ({ index: idx + 1, dueDate: c.dueDate, amount: Number(c.amount) }));
    }
    const count = parseInt(totalInstallments, 10) || 2;
    if (count < 2 || total <= 0) return [];
    const per = Math.round((total / count) * 100) / 100;
    const baseDate = firstDueDate ? new Date(firstDueDate) : new Date(Date.now() + installmentsIntervalDays * 86400000);
    const result = [];
    let acc = 0;
    for (let i = 0; i < count; i += 1) {
      const isLast = i === count - 1;
      const amount = isLast ? Math.round((total - acc) * 100) / 100 : per;
      acc = Math.round((acc + amount) * 100) / 100;
      const d = new Date(baseDate);
      d.setDate(d.getDate() + i * installmentsIntervalDays);
      result.push({ index: i + 1, dueDate: d.toISOString().slice(0, 10), amount });
    }
    return result;
  }, [paymentType, installmentsMode, customInstallments, totalInstallments, total, firstDueDate, installmentsIntervalDays]);

  const installmentsSum = useMemo(
    () => Math.round(previewInstallments.reduce((s, i) => s + i.amount, 0) * 100) / 100,
    [previewInstallments]
  );

  const customSumMismatch = installmentsMode === 'custom'
    && previewInstallments.length > 0
    && Math.abs(installmentsSum - total) > 0.01;

  const lastInstallmentDate = useMemo(() => {
    if (previewInstallments.length === 0) return null;
    return previewInstallments[previewInstallments.length - 1].dueDate;
  }, [previewInstallments]);

  // ✅ Debounce بحث الأصناف
  useEffect(() => {
    const t = setTimeout(() => setDebouncedItemSearch(itemSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [itemSearch]);

  // ✅ Debounce بحث الصيدلية
  useEffect(() => {
    const t = setTimeout(() => setDebouncedPharmacySearch(pharmacySearch.trim()), 300);
    return () => clearTimeout(t);
  }, [pharmacySearch]);

  // Load initial data
  useEffect(() => {
    if (!customers || customers.length === 0) fetchCustomers({ isActive: 'true', limit: 100 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!warehouses || warehouses.length === 0) fetchWarehouses({ isActive: 'true', limit: 100 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load sales reps
  useEffect(() => {
    const loadReps = async () => {
      setLoadingSalesReps(true);
      try {
        const reps = await usersAPI.listSalesReps();
        setSalesReps(Array.isArray(reps) ? reps : []);
      } catch {
        setSalesReps([]);
      } finally {
        setLoadingSalesReps(false);
      }
    };
    if (user?.role === 'sales_rep') {
      setSalesReps([{ id: user.id || user._id, name: user.name || user.email }]);
    } else {
      loadReps();
    }
  }, [user]);

  // ✅ جلب الصيدليات عند البحث
  useEffect(() => {
    const loadPharmacies = async () => {
      setSearchingPharmacies(true);
      try {
        const result = await fetchCustomers({
          search: debouncedPharmacySearch,
          isActive: 'true',
          limit: 50,
        });
        const list = result?.data?.items || result?.items || [];
        setPharmacyResults(Array.isArray(list) ? list : []);
      } catch {
        setPharmacyResults([]);
      } finally {
        setSearchingPharmacies(false);
      }
    };
    if (showPharmacyResults) loadPharmacies();
  }, [debouncedPharmacySearch, showPharmacyResults, fetchCustomers]);

  // ✅ إغلاق نتائج البحث عن الصيدلية عند النقر خارجها
  useEffect(() => {
    if (!showPharmacyResults) return undefined;
    const handleClick = (e) => {
      if (pharmacySearchRef.current?.contains(e.target)) return;
      setShowPharmacyResults(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showPharmacyResults]);

  // Load items
  useEffect(() => {
    const loadItems = async () => {
      setSearchingItems(true);
      try {
        const result = await fetchItems({
          search: debouncedItemSearch,
          isActive: 'true',
          available: true,
          limit: 50,
        });
        const list = result?.data?.items || result?.items || [];
        setItemResults(Array.isArray(list) ? list : []);
      } catch {
        setItemResults([]);
      } finally {
        setSearchingItems(false);
      }
    };
    if (showItemResults) loadItems();
  }, [debouncedItemSearch, showItemResults, fetchItems]);

  // ✅ إغلاق نتائج البحث عن الأصناف
  useEffect(() => {
    if (!showItemResults) return undefined;
    const handleClick = (e) => {
      if (searchInputRef.current?.contains(e.target)) return;
      setShowItemResults(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showItemResults]);

  // Handlers
  const handlePickPharmacy = (customer) => {
    setPharmacy(customer.id || customer._id);
    setPharmacySearch(customer.name || '');
    setShowPharmacyResults(false);
  };

  const handlePickItem = (item) => {
    if (!warehouse) {
      showToast('اختر المخزن أولاً', 'warning');
      return;
    }
    setShowItemResults(false);
    setItemSearch('');
    setSelectedItemForFefo(item);
    setIsFefoOpen(true);
  };

  const handleFefoSelect = (batchData) => {
    if (!batchData) return;
    const qty = parseFloat(batchData.quantity) || 1;
    const price = Number(batchData.unitPrice) || 0;
    const computedTotal = Math.round(qty * price * 100) / 100;
    const unit = batchData.unit || selectedItemForFefo?.units?.base?.name || 'وحدة';

    const newItem = {
      itemId: batchData.itemId || selectedItemForFefo?.id || selectedItemForFefo?._id,
      itemName: batchData.itemName || selectedItemForFefo?.tradeName || selectedItemForFefo?.name,
      batch: batchData.batch || FEFO_AUTO_BATCH,
      displayBatch: batchData.displayBatch || batchData.batch || FEFO_AUTO_BATCH,
      expiry: batchData.expiry || null,
      quantity: qty,
      unit,
      unitType: batchData.unitType || 'base',
      unitPrice: price,
      unitCost: Number(batchData.unitCost) || 0,
      total: computedTotal,
      isBelowRecommended: false,
      overrideReason: null,
      units: batchData.units || selectedItemForFefo?.units || {},
    };

    setItems((prev) => [...prev, newItem]);
    setIsFefoOpen(false);
    setSelectedItemForFefo(null);
    setTimeout(() => searchInputRef.current?.focus(), 100);
  };

  const handlePaymentTypeChange = (val) => {
    setPaymentType(val);
    if (val === 'cash') {
      setDueDate('');
      setTotalInstallments(2);
      setCustomInstallments([]);
      setInstallmentsMode('equal');
      setPaidAmount(0);
    } else if (val === 'credit') {
      setTotalInstallments(0);
      setCustomInstallments([]);
      setInstallmentsMode('equal');
      setPaidAmount(0);
    } else if (val === 'installments') {
      setTotalInstallments(2);
      setPaidAmount(0);
    }
  };

  const validate = () => {
    if (!pharmacy) { showToast('اختر الصيدلية', 'error'); return false; }
    if (!salesRep) { showToast('اختر المندوب', 'error'); return false; }
    if (!warehouse) { showToast('اختر المخزن', 'error'); return false; }
    if (items.length === 0) { showToast('أضف بنداً واحداً على الأقل', 'error'); return false; }
    if (paymentType === 'credit' && !dueDate) {
      showToast('حدد تاريخ الاستحقاق', 'error'); return false;
    }
    if (effectivePaidAmount > 0 && paymentType !== 'credit' && paymentMethod === 'cash' && !cashFundId) {
      showToast('اختر الصندوق', 'error'); return false;
    }
    if (paymentType === 'installments') {
      if (installmentsMode === 'equal' && (parseInt(totalInstallments, 10) || 0) < 2) {
        showToast('عدد الأقساط يجب أن يكون 2 على الأقل', 'error'); return false;
      }
      if (installmentsMode === 'custom') {
        if (customInstallments.length < 2) {
          showToast('أضف قسطين على الأقل', 'error'); return false;
        }
        const sum = Math.round(customInstallments.reduce((s, c) => s + Number(c.amount || 0), 0) * 100) / 100;
        if (Math.abs(sum - total) > 0.01) {
          showToast(`مجموع الأقساط (${sum.toFixed(2)}) لا يطابق الإجمالي (${total.toFixed(2)})`, 'error');
          return false;
        }
      }
      if (previewInstallments.length < 2) {
        showToast('جدول الأقساط غير مكتمل', 'error'); return false;
      }
    }
    if (discountType && discountAmount <= 0) {
      showToast('قيمة الخصم غير صالحة', 'error'); return false;
    }
    if (discountAmount > subtotal) {
      showToast('الخصم أكبر من المجموع', 'error'); return false;
    }
    return true;
  };

  const buildPayload = () => {
    const mappedItems = items.map((it) => ({
      item: it.itemId || it.item?._id || it.item,
      batch: it.batch || FEFO_AUTO_BATCH,
      expiry: it.expiry || undefined,
      quantity: parseFloat(it.quantity) || 1,
      unit: it.unit || it.item?.units?.base?.name || 'وحدة',
      unitType: it.unitType || 'base',
      unitPrice: Number(it.unitPrice),
      total: Number(it.total) || Math.round(Number(it.quantity) * Number(it.unitPrice) * 100) / 100,
      unitCost: Number(it.unitCost || 0),
    }));

    const discount = {
      type: discountType || null,
      value: Number(discountValue) || 0,
      reason: discountReason || '',
      computedAmount: discountAmount,
      freeItems: [],
    };

    let finalDueDate = null;
    if (paymentType === 'credit') {
      finalDueDate = dueDate || null;
    } else if (paymentType === 'installments') {
      finalDueDate = lastInstallmentDate || null;
    }

    const totalInstallmentsCount = paymentType === 'installments'
      ? (installmentsMode === 'equal' ? parseInt(totalInstallments, 10) || 0 : customInstallments.length)
      : 0;

    const payload = {
      pharmacy,
      salesRep: salesRep || '',
      warehouse,
      invoiceDate,
      items: mappedItems,
      subtotal: Math.round(subtotal * 100) / 100,
      discount,
      taxRate: 0,
      taxAmount: 0,
      total: Math.round(total * 100) / 100,
      paymentType,
      dueDate: finalDueDate,
      totalInstallments: totalInstallmentsCount,
      paidAmount: Number(effectivePaidAmount) || 0,
      paymentMethod: effectivePaidAmount > 0 ? paymentMethod : '',
      cashFundId: effectivePaidAmount > 0 && paymentMethod === 'cash' ? cashFundId || null : null,
      overrideReason: '',
      notes: notes.trim() || '',
    };

    if (paymentType === 'installments') {
      payload.installmentsMode = installmentsMode;
      if (installmentsMode === 'equal') {
        payload.installmentsIntervalDays = Number(installmentsIntervalDays) || 30;
        if (firstDueDate) payload.firstDueDate = firstDueDate;
      } else {
        payload.installments = customInstallments
          .filter((c) => c.dueDate && Number(c.amount) > 0)
          .map((c) => ({ dueDate: new Date(c.dueDate).toISOString(), amount: Number(c.amount) }));
      }
    }

    return payload;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      if (mode === 'editDraft') {
        await invoicesAPI.updateDraftInvoice(initialDraft._id || initialDraft.id, buildPayload());
        onSuccess?.();
      } else {
        await onSubmit?.(buildPayload());
      }
    } catch (err) {
      showToast(err?.error?.message || err?.message || 'فشل الحفظ', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!onSubmitDraft) return;
    if (!pharmacy || !warehouse || items.length === 0) {
      showToast('أكمل البيانات الأساسية أولاً', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const payload = buildPayload();
      delete payload.paymentType;
      delete payload.dueDate;
      delete payload.totalInstallments;
      delete payload.paidAmount;
      delete payload.paymentMethod;
      delete payload.cashFundId;
      delete payload.installmentsMode;
      delete payload.installmentsIntervalDays;
      delete payload.firstDueDate;
      delete payload.installments;
      await onSubmitDraft(payload);
    } catch (err) {
      showToast(err?.error?.message || err?.message || 'فشل حفظ المسودة', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()} className="space-y-4">
      <Section title="البيانات الأساسية" icon={ShoppingCart}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* ✅ حقل بحث الصيدلية الجديد */}
          <div className="relative" ref={pharmacySearchRef}>
            <label className="block text-sm font-medium text-neutral-700 mb-1">
              الصيدلية <span className="text-danger-600">*</span>
            </label>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" size={16} />
              <input
                type="text"
                placeholder="ابحث باسم الصيدلية أو الهاتف..."
                value={pharmacySearch}
                onChange={(e) => {
                  setPharmacySearch(e.target.value);
                  setShowPharmacyResults(true);
                }}
                onFocus={() => setShowPharmacyResults(true)}
                disabled={mode === 'editDraft'}
                className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm focus:ring-2 focus:ring-primary-200 outline-none"
                required
              />
            </div>

            {searchingPharmacies && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-lg p-3 text-center text-sm text-neutral-500 z-30">
                <Loader2 size={16} className="inline animate-spin mr-2" /> جاري البحث...
              </div>
            )}

            {showPharmacyResults && !searchingPharmacies && pharmacyResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-lg max-h-64 overflow-y-auto z-30">
                {pharmacyResults.map((c) => (
                  <button
                    key={c.id || c._id}
                    type="button"
                    onClick={() => handlePickPharmacy(c)}
                    className="w-full text-right px-4 py-2 hover:bg-primary-50 border-b border-neutral-100 last:border-b-0"
                  >
                    <p className="font-medium text-neutral-900">{c.name}</p>
                    <p className="text-xs text-neutral-500">{c.phone || ''}</p>
                  </button>
                ))}
              </div>
            )}

            {showPharmacyResults && !searchingPharmacies && pharmacyResults.length === 0 && debouncedPharmacySearch.length >= 2 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-warning-50 border border-warning-200 rounded-md shadow-lg p-3 text-center text-sm text-warning-800 z-30">
                ⚠️ لا توجد صيدليات مطابقة
              </div>
            )}
          </div>

          <Select
            label="المندوب" required value={salesRep}
            onChange={(e) => setSalesRep(e.target.value)}
            options={salesReps.map((r) => ({ value: r.id || r._id, label: r.name || r.email }))}
            disabled={user?.role === 'sales_rep' || loadingSalesReps}
            placeholder={loadingSalesReps ? 'جاري التحميل...' : '— اختر —'}
          />
          <Select
            label="المخزن" required value={warehouse}
            onChange={(e) => setWarehouse(e.target.value)}
            options={warehouses.map((w) => ({ value: w.id || w._id, label: `${w.name}${w.isDefault ? ' (افتراضي)' : ''}` }))}
            disabled={warehousesLoading}
            placeholder={warehousesLoading ? 'جاري التحميل...' : '— اختر —'}
          />
          <Input
            label="تاريخ الفاتورة" type="date" value={invoiceDate}
            onChange={(e) => setInvoiceDate(e.target.value)}
          />
        </div>
        {mode === 'editDraft' && (
          <div className="mt-3 bg-info-50 border border-info-200 rounded-md p-2 text-xs text-info-800 flex items-start gap-2">
            <FileEdit size={14} className="flex-shrink-0 mt-0.5" />
            <span>أنت في وضع <strong>تعديل المسودة</strong> — يمكنك تغيير البنود والمبالغ بحرية.</span>
          </div>
        )}
      </Section>

      <Section title="البنود" icon={Package} description={`${items.length} بند`}>
        <div className="relative mb-3" ref={searchInputRef}>
          <Input
            placeholder="ابحث عن صنف... (اكتب 2 حرف على الأقل)"
            icon={Search} value={itemSearch}
            onChange={(e) => setItemSearch(e.target.value)}
            onFocus={() => setShowItemResults(true)}
            disabled={!warehouse}
          />
          {!warehouse && (
            <p className="mt-1 text-xs text-warning-700 flex items-center gap-1">
              <AlertCircle size={12} /> اختر المخزن أولاً للبحث في الأصناف
            </p>
          )}
          {searchingItems && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-lg p-3 text-center text-sm text-neutral-500 z-20">
              <Loader2 size={16} className="inline animate-spin mr-2" /> جاري التحميل...
            </div>
          )}
          {showItemResults && !searchingItems && itemResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-md shadow-lg max-h-64 overflow-y-auto z-20">
              {itemResults.map((item) => (
                <button key={item.id || item._id} type="button" onClick={() => handlePickItem(item)} className="w-full text-right px-4 py-2 hover:bg-primary-50 border-b border-neutral-100 last:border-b-0">
                  <p className="font-medium text-neutral-900">{item.tradeName || item.name}</p>
                  <p className="text-xs text-neutral-500">{item.scientificName || ''}{item.category ? ` · ${item.category}` : ''}</p>
                </button>
              ))}
            </div>
          )}
          {showItemResults && !searchingItems && itemResults.length === 0 && debouncedItemSearch.length >= 2 && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-warning-50 border border-warning-200 rounded-md shadow-lg p-3 text-center text-sm text-warning-800 z-20">
              ⚠️ لا توجد أصناف متاحة مطابقة (قد تكون كل دفعاتها منتهية أو نفدت)
            </div>
          )}
        </div>

        <InvoiceItemsTable items={items} onChange={setItems} emptyMessage="اختر صنفاً من القائمة أعلاه لإضافته." />
      </Section>

      <Section title="الخصم / البونص" icon={Tag} description="اختياري">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Select
            label="نوع الخصم"
            value={discountType}
            onChange={(e) => {
              setDiscountType(e.target.value);
              if (!e.target.value) { setDiscountValue(0); setDiscountReason(''); }
            }}
            options={[
              { value: '', label: 'بدون خصم' },
              { value: 'percentage', label: 'نسبة مئوية (%)' },
              { value: 'fixed', label: 'مبلغ ثابت (SDG)' },
            ]}
          />
          {discountType && (
            <>
              <Input
                label={discountType === 'percentage' ? 'النسبة (%)' : 'المبلغ (SDG)'}
                type="number" min="0" max={discountType === 'percentage' ? 100 : subtotal}
                step="0.01" value={discountValue}
                onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
              />
              <Input
                label="سبب الخصم"
                value={discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
                placeholder="مثال: عميل دائم، عرض ترويجي..."
              />
            </>
          )}
        </div>
        {discountAmount > 0 && (
          <div className="mt-3 bg-danger-50 border border-danger-200 rounded-md p-2 text-sm flex justify-between">
            <span className="text-danger-800">قيمة الخصم:</span>
            <span className="font-bold numeric text-danger-800">-{discountAmount.toFixed(2)} SDG</span>
          </div>
        )}
      </Section>

      <Section title="الدفع" icon={CreditCard}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Select
            label="نوع الدفع" required value={paymentType}
            onChange={(e) => handlePaymentTypeChange(e.target.value)}
            options={[
              { value: 'cash', label: 'نقدي' },
              { value: 'credit', label: 'آجل' },
              { value: 'installments', label: 'أقساط' },
            ]}
          />

          {paymentType === 'credit' && (
            <Input
              label="تاريخ الاستحقاق *"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          )}

          {paymentType === 'installments' && installmentsMode === 'equal' && (
            <Input
              label="عدد الأقساط *"
              type="number"
              min="2"
              max="60"
              required
              value={totalInstallments}
              onChange={(e) => setTotalInstallments(Number(e.target.value))}
            />
          )}

          {paymentType === 'installments' && installmentsMode === 'custom' && (
            <div className="flex flex-col justify-center bg-neutral-50 border border-neutral-200 rounded-md p-2">
              <span className="text-xs text-neutral-500">عدد الأقساط:</span>
              <strong className="text-sm text-neutral-900">{customInstallments.length}</strong>
            </div>
          )}

          {paymentType === 'installments' && (
            <Input
              label="دفعة مقدمة (اختياري)"
              type="number"
              step="any"
              min="0"
              value={paidAmount}
              onChange={(e) => setPaidAmount(Number(e.target.value))}
              placeholder="0.00 — تُوزَّع على الأقساط"
            />
          )}

          {paymentType === 'installments' && lastInstallmentDate && (
            <div className="flex flex-col justify-center bg-info-50 border border-info-200 rounded-md p-2">
              <span className="text-xs text-info-700">آخر قسط يستحق في:</span>
              <strong className="text-sm text-info-900">{lastInstallmentDate}</strong>
            </div>
          )}
        </div>

        {paymentType === 'credit' && (
          <div className="mt-3 bg-info-50 border border-info-200 rounded-md p-2 text-xs text-info-800 flex items-start gap-2">
            <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
            <span>
              <strong>الآجل:</strong> دفعة كاملة واحدة بتاريخ الاستحقاق. لا أقساط، لا دفعات مقدمة.
            </span>
          </div>
        )}

        <div className="mt-3 bg-neutral-50 border border-neutral-200 rounded-md p-3 space-y-1">
          <div className="flex justify-between text-sm">
            <span className="text-neutral-600">المجموع الفرعي:</span>
            <span className="numeric">{subtotal.toFixed(2)} SDG</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-sm text-danger-700">
              <span>الخصم:</span>
              <span className="numeric">-{discountAmount.toFixed(2)} SDG</span>
            </div>
          )}
          <div className="flex justify-between items-center border-t pt-2">
            <span className="text-sm font-medium text-neutral-700">إجمالي الفاتورة:</span>
            <span className="text-lg font-bold text-primary-800">{total.toFixed(2)} SDG</span>
          </div>
        </div>

        {effectivePaidAmount > 0 && paymentType !== 'credit' && (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
            <Select
              label="طريقة الدفع" required value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              options={[
                { value: 'cash', label: 'نقدي (صندوق)' },
                { value: 'bank', label: 'تحويل بنكي' },
              ]}
            />
          </div>
        )}

        {effectivePaidAmount > 0 && paymentMethod === 'cash' && paymentType !== 'credit' && (
          <div className="mt-3">
            <CashSelector
              method="cash" value={cashFundId} onChange={setCashFundId}
              required showBalance label="الصندوق المستلم (إلزامي)"
            />
          </div>
        )}

        {paymentType === 'installments' && (
          <div className="mt-4 bg-info-50 border border-info-200 rounded-lg p-3 space-y-3">
            <div className="flex items-center gap-2">
              <CalendarClock size={18} className="text-info-700" />
              <h4 className="text-sm font-bold text-info-900">جدول الأقساط</h4>
            </div>

            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setInstallmentsMode('equal')}
                className={`px-3 py-1.5 rounded font-medium transition-colors ${installmentsMode === 'equal'
                  ? 'bg-info-600 text-white'
                  : 'bg-white border border-info-300 text-info-800'
                  }`}
              >
                متساوية
              </button>
              <button
                type="button"
                onClick={() => {
                  setInstallmentsMode('custom');
                  if (customInstallments.length === 0) {
                    const n = Math.min(60, Math.max(2, parseInt(totalInstallments, 10) || 2));
                    const per = Math.round((total / n) * 100) / 100;
                    const baseDate = firstDueDate ? new Date(firstDueDate) : new Date(Date.now() + installmentsIntervalDays * 86400000);
                    const list = Array.from({ length: n }).map((_, i) => {
                      const d = new Date(baseDate);
                      d.setDate(d.getDate() + i * installmentsIntervalDays);
                      return { dueDate: d.toISOString().slice(0, 10), amount: String(per) };
                    });
                    setCustomInstallments(list);
                  }
                }}
                className={`px-3 py-1.5 rounded font-medium transition-colors ${installmentsMode === 'custom'
                  ? 'bg-info-600 text-white'
                  : 'bg-white border border-info-300 text-info-800'
                  }`}
              >
                متفاوتة / يدوي
              </button>
            </div>

            {installmentsMode === 'equal' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input
                  label="الفاصل بينها (يوم)"
                  type="number"
                  min="1"
                  max="365"
                  value={installmentsIntervalDays}
                  onChange={(e) => setInstallmentsIntervalDays(Number(e.target.value))}
                />
                <Input
                  label="تاريخ أول قسط"
                  type="date"
                  value={firstDueDate}
                  onChange={(e) => setFirstDueDate(e.target.value)}
                  help="اتركه فارغاً للبدء تلقائياً"
                />
              </div>
            )}

            {installmentsMode === 'custom' && (
              <div className="space-y-2">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border border-info-300 rounded">
                    <thead className="bg-info-100">
                      <tr>
                        <th className="p-2 text-right font-bold">#</th>
                        <th className="p-2 text-right font-bold">تاريخ الاستحقاق *</th>
                        <th className="p-2 text-right font-bold">المبلغ *</th>
                        <th className="p-2 w-10" />
                      </tr>
                    </thead>
                    <tbody>
                      {customInstallments.map((inst, idx) => (
                        <tr key={idx} className="border-t border-info-200">
                          <td className="p-2 text-center font-mono">{idx + 1}</td>
                          <td className="p-2">
                            <input
                              type="date"
                              value={inst.dueDate}
                              onChange={(e) => {
                                const next = [...customInstallments];
                                next[idx] = { ...next[idx], dueDate: e.target.value };
                                setCustomInstallments(next);
                              }}
                              className="w-full px-2 py-1 rounded border border-info-300 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={inst.amount}
                              onChange={(e) => {
                                const next = [...customInstallments];
                                next[idx] = { ...next[idx], amount: e.target.value };
                                setCustomInstallments(next);
                              }}
                              className="w-full px-2 py-1 rounded border border-info-300 text-xs numeric"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => setCustomInstallments(customInstallments.filter((_, i) => i !== idx))}
                              className="p-1 rounded text-danger-600 hover:bg-danger-100"
                              disabled={customInstallments.length <= 2}
                              title="حذف القسط"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const last = customInstallments[customInstallments.length - 1];
                    const lastDate = last?.dueDate ? new Date(last.dueDate) : new Date();
                    lastDate.setDate(lastDate.getDate() + 10);
                    setCustomInstallments([
                      ...customInstallments,
                      { dueDate: lastDate.toISOString().slice(0, 10), amount: '0' },
                    ]);
                  }}
                  className="flex items-center gap-1 text-xs text-info-700 hover:text-info-900 font-medium"
                >
                  <Plus size={14} /> إضافة قسط
                </button>
              </div>
            )}

            {previewInstallments.length > 0 && (
              <div className={`mt-2 p-2 rounded text-xs ${customSumMismatch ? 'bg-danger-50 border border-danger-200' : 'bg-white border border-info-200'}`}>
                <div className="flex justify-between">
                  <span>عدد الأقساط:</span>
                  <span className="font-bold numeric">{previewInstallments.length}</span>
                </div>
                <div className="flex justify-between">
                  <span>مجموع الأقساط:</span>
                  <span className={`font-bold numeric ${customSumMismatch ? 'text-danger-700' : 'text-success-700'}`}>
                    {installmentsSum.toFixed(2)} / {total.toFixed(2)} SDG
                  </span>
                </div>
                {customSumMismatch && (
                  <p className="text-danger-700 mt-1">⚠️ المجموع لا يطابق الإجمالي — عدّل المبالغ</p>
                )}
                <details className="mt-1">
                  <summary className="cursor-pointer text-info-700 text-[11px]">عرض التفاصيل</summary>
                  <ul className="mt-1 space-y-0.5 text-[11px]">
                    {previewInstallments.map((p) => (
                      <li key={p.index} className="flex justify-between">
                        <span>قسط {p.index} — {p.dueDate}</span>
                        <span className="numeric font-medium">{p.amount.toFixed(2)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            )}
          </div>
        )}

        <div className="mt-3">
          <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات</label>
          <textarea
            value={notes} onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="ملاحظات إضافية (اختياري)" maxLength={500}
          />
        </div>
      </Section>

      <div className="flex justify-end gap-2 pt-4 border-t">
        <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>إلغاء</Button>
        {mode === 'new' && onSubmitDraft && (
          <Button type="button" variant="ghost" onClick={handleSaveDraft} disabled={isSubmitting || items.length === 0}>
            حفظ كمسودة
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'جارٍ الحفظ...' : mode === 'editDraft' ? 'حفظ التعديلات' : 'إنشاء الفاتورة'}
        </Button>
      </div>

      {selectedItemForFefo && (
        <FefoSelectorModal
          isOpen={isFefoOpen}
          onClose={() => { setIsFefoOpen(false); setSelectedItemForFefo(null); }}
          onSelect={handleFefoSelect}
          item={selectedItemForFefo}
          warehouseId={warehouse}
          initialQuantity={1}
        />
      )}
    </form>
  );
};

export default InvoiceForm;