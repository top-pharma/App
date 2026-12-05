/**
 * @file SupplierDetailPage.jsx
 * @description صفحة تفاصيل المورد — مع تحديث فوري + حذف نهائي + فلترة بالصنف.
 * ✅ v1.1 (2026-12-04): Optimistic Updates + Hard Delete + Item Filter.
 */
import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowRight, Building2, Phone, Mail, MapPin, FileText, CreditCard,
  User, Package, Search, Filter, Trash2, Receipt, Power
} from 'lucide-react';

import Button from '../../components/UI/Button.jsx';
import Card from '../../components/UI/Card.jsx';
import Loading from '../../components/UI/Loading.jsx';
import ConfirmDialog from '../../components/UI/ConfirmDialog.jsx';
import { useToast } from '../../hooks/useToast.js';
import * as suppliersAPI from '../../api/suppliersAPI.js';
import * as itemsAPI from '../../api/itemsAPI.js';

import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters.js';

// ═══════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════
function InfoRow({ icon: Icon, label, value, valueClass = '' }) {
  return (
    <div className="flex items-start gap-2 py-1.5">
      {Icon && <Icon size={14} className="text-neutral-400 mt-0.5 flex-shrink-0" />}
      <div className="flex-1 min-w-0">
        <p className="text-[11px] text-neutral-500">{label}</p>
        <p className={`text-sm font-medium text-neutral-900 ${valueClass}`}>{value || '—'}</p>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════
// Main Component
// ═══════════════════════════════════════════════
export default function SupplierDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [supplier, setSupplier] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  // فلاتر
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [itemFilter, setItemFilter] = useState('');
  // ✅ v25.2: حوار الحذف النهائي
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [deletingPermanent, setDeletingPermanent] = useState(false);
  // ═══════════════════════════════════════════
  // تحميل البيانات — ✅ v25.2: allSettled + أخطاء ظاهرة
  // ═══════════════════════════════════════════
  const loadData = async () => {
    setLoading(true);
    try {
      const [supplierRes, receiptsRes, itemsRes] = await Promise.allSettled([
        suppliersAPI.getSupplier(id),
        suppliersAPI.getSupplierReceipts(id),
        itemsAPI.lookupItems({ isActive: true }),
      ]);

      // المورد أساسي — إن فشل، الصفحة لا معنى لها
      if (supplierRes.status === 'rejected') {
        throw supplierRes.reason;
      }
      setSupplier(supplierRes.value);

      if (receiptsRes.status === 'fulfilled') {
        setReceipts(receiptsRes.value?.items || []);
      } else {
        toast.error('تعذّر تحميل سجل الاستلامات.');
        setReceipts([]);
      }

      if (itemsRes.status === 'fulfilled') {
        setItems(itemsRes.value?.items || []);
      } else {
        toast.error('تعذّر تحميل قائمة الأصناف.');
        setItems([]);
      }
    } catch (err) {
      toast.error(err?.error?.message || 'فشل تحميل بيانات المورد.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ═══════════════════════════════════════════
  // تحديث فوري للحالة (Optimistic)
  // ═══════════════════════════════════════════
  const updateSupplierState = (updates) => {
    setSupplier((prev) => ({ ...prev, ...updates }));
  };

    // ═══════════════════════════════════════════
  // تنشيط المورد — ✅ v25.3
  // ═══════════════════════════════════════════
  const handleReactivate = async () => {
    try {
      await suppliersAPI.updateSupplier(id, { isActive: true });
      updateSupplierState({ isActive: true });
      toast.success('تم تنشيط المورد.');
    } catch (err) {
      toast.error(err?.error?.message || 'فشل تنشيط المورد.');
    }
  };

    // ═══════════════════════════════════════════
  // تعطيل المورد — ✅ v25.3: pre-check (لا 409 في Console)
  // ═══════════════════════════════════════════
  const handleDeactivate = async () => {
    // ✅ pre-check: منع الـ API call إذا كانت هناك استلامات نشطة
    const activeReceipts = receipts.filter((r) => r.status !== 'cancelled');
    if (activeReceipts.length > 0) {
      toast.error(
        `لا يمكن تعطيل المورد — لديه ${activeReceipts.length} إيصال استلام نشط.`
      );
      return;
    }
    try {
      await suppliersAPI.deleteSupplier(id);
      updateSupplierState({ isActive: false });
      toast.success('تم تعطيل المورد.');
    } catch (err) {
      toast.error(err?.error?.message || 'فشل تعطيل المورد.');
    }
  };

  // ═══════════════════════════════════════════
  // حذف نهائي — ✅ v25.2: Modal بدل window.confirm
  // ═══════════════════════════════════════════
  const handleDeletePermanent = async () => {
    // فحص مسبق (UX): نمنع فتح الحوار إذا كانت هناك استلامات
    if (receipts.length > 0) {
      toast.error('لا يمكن حذف المورد لوجود إيصالات استلام مرتبطة به.');
      return;
    }
    setConfirmPermanentDelete(true);
  };

  const confirmPermanentDeleteAction = async () => {
    setDeletingPermanent(true);
    try {
      await suppliersAPI.deleteSupplierPermanent(id);
      toast.success('تم حذف المورد نهائياً.');
      setConfirmPermanentDelete(false);
      navigate('/inventory/suppliers');
    } catch (err) {
      const msg =
        err?.error?.message ||
        err?.response?.data?.error?.message ||
        'فشل حذف المورد.';
      toast.error(msg);
    } finally {
      setDeletingPermanent(false);
    }
  };

  // ═══════════════════════════════════════════
  // فلاتر الاستلامات
  // ═══════════════════════════════════════════
  const filteredReceipts = useMemo(() => {
    return receipts.filter((r) => {
      // بحث
      const matchesSearch = (r.receiptNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.supplierInvoiceNumber || '').toLowerCase().includes(searchTerm.toLowerCase());

      // فلتر الحالة
      let matchesStatus = true;
      if (statusFilter === 'draft') matchesStatus = r.status === 'draft';
      else if (statusFilter === 'received') matchesStatus = r.status === 'received';
      else if (statusFilter === 'cancelled') matchesStatus = r.status === 'cancelled';

      // فلتر الصنف
      let matchesItem = true;
      if (itemFilter) {
        matchesItem = (r.items || []).some((it) => {
          const itemId = typeof it.item === 'object' ? it.item?._id : it.item;
          return String(itemId) === String(itemFilter);
        });
      }

      return matchesSearch && matchesStatus && matchesItem;
    });
  }, [receipts, searchTerm, statusFilter, itemFilter]);

  // ═══════════════════════════════════════════
  // حالات التحميل
  // ═══════════════════════════════════════════
  if (loading) return <Loading fullScreen text="جاري تحميل بيانات المورد..." />;
  if (!supplier) return <div className="text-center py-10 font-bold">المورد غير موجود</div>;

  // إحصائيات
  const totalReceipts = receipts.length;
  const totalPurchases = receipts
    .filter((r) => r.status === 'received')
    .reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const totalRemaining = receipts
    .filter((r) => r.status === 'received')
    .reduce((sum, r) => sum + (Number(r.remainingAmount) || 0), 0);

  const getReceiptStatusBadge = (status) => {
    switch (status) {
      case 'draft': return { label: 'مسودة', class: 'bg-neutral-100 text-neutral-700' };
      case 'received': return { label: 'مستلم', class: 'bg-success-100 text-success-800' };
      case 'cancelled': return { label: 'ملغى', class: 'bg-danger-100 text-danger-800' };
      default: return { label: status, class: 'bg-neutral-100 text-neutral-700' };
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" icon={ArrowRight} onClick={() => navigate('/inventory/suppliers')}>عودة</Button>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2 text-neutral-900">
              <Building2 className="text-primary-700" size={24} /> {supplier.name}
            </h1>
            <p className="text-sm text-neutral-500">{supplier.code}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!supplier.isActive && (
            <Button variant="success" icon={Power} onClick={handleReactivate}>تنشيط المورد</Button>
          )}
          {supplier.isActive && (
            <Button variant="warning" icon={Power} onClick={handleDeactivate}>تعطيل المورد</Button>
          )}
          <Button variant="danger" icon={Trash2} onClick={handleDeletePermanent} title="حذف نهائي">حذف نهائي</Button>
        </div>
      </div>

      {/* Grid 1: الهوية + الاتصال */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title="الهوية" icon={Building2}>
          <InfoRow label="اسم المورد" value={supplier.name} />
          <InfoRow label="الكود" value={<code className="text-xs bg-neutral-100 px-2 py-0.5 rounded">{supplier.code}</code>} />
          <InfoRow label="الشخص المسؤول" value={supplier.contactPerson} />
          <InfoRow label="الرقم الضريبي" value={supplier.taxNumber} />
          <InfoRow label="السجل التجاري" value={supplier.commercialRegister} />
          <InfoRow label="حالة المورد" value={supplier.isActive ? 'نشط' : 'معطّل'} valueClass={supplier.isActive ? 'text-success-700 font-bold' : 'text-neutral-500'} />
        </Card>
        <Card title="الاتصال" icon={Phone}>
          <InfoRow icon={Phone} label="الهاتف الأساسي" value={supplier.phone} />
          <InfoRow icon={Phone} label="الهاتف البديل" value={supplier.phone2} />
          <InfoRow icon={Mail} label="البريد الإلكتروني" value={supplier.email} />
          <InfoRow icon={MapPin} label="العنوان" value={supplier.address} />
          <InfoRow icon={MapPin} label="المدينة" value={supplier.city} />
          <InfoRow icon={MapPin} label="البلد" value={supplier.country} />
        </Card>
      </div>

      {/* Grid 2: الحساب البنكي + الإحصائيات */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title="الحساب البنكي" icon={CreditCard}>
          <InfoRow icon={CreditCard} label="اسم البنك" value={supplier.bankName} />
          <InfoRow icon={CreditCard} label="رقم الحساب" value={supplier.bankAccount} />
          <InfoRow label="العملة" value={supplier.currency} />
          <InfoRow label="شروط الدفع" value={`${supplier.paymentTerms || 30} يوم`} />
        </Card>
        <Card title="الإحصائيات" icon={Package}>
          <InfoRow label="الرصيد الحالي" value={formatCurrency(supplier.currentBalance || 0)} valueClass="text-danger-700 font-bold" />
          <InfoRow label="عدد الاستلامات" value={totalReceipts} />
          <InfoRow label="إجمالي المشتريات" value={formatCurrency(totalPurchases)} valueClass="text-primary-700 font-bold" />
          <InfoRow label="إجمالي المتبقي" value={formatCurrency(totalRemaining)} valueClass="text-warning-700 font-bold" />
        </Card>
      </div>

      {/* Grid 3: جدول الاستلامات */}
      <Card title="الاستلامات من المورد" noPadding>
        <div className="p-4 border-b border-neutral-200 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="text"
              placeholder="بحث برقم الإيصال..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm focus:ring-2 focus:ring-primary-200 outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="text-neutral-500" size={18} />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white">
              <option value="all">كل الحالات</option>
              <option value="draft">مسودة</option>
              <option value="received">مستلم</option>
              <option value="cancelled">ملغى</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <Package className="text-neutral-500" size={18} />
            <select value={itemFilter} onChange={(e) => setItemFilter(e.target.value)} className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white max-w-xs">
              <option value="">كل الأصناف</option>
              {items.map((it) => <option key={it.id} value={it.id}>{it.tradeName}</option>)}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-4 py-3 text-right font-bold">رقم الإيصال</th>
                <th className="px-4 py-3 text-center font-bold">تاريخ الاستلام</th>
                <th className="px-4 py-3 text-left font-bold">الإجمالي</th>
                <th className="px-4 py-3 text-left font-bold">المدفوع</th>
                <th className="px-4 py-3 text-left font-bold">المتبقي</th>
                <th className="px-4 py-3 text-center font-bold">الحالة</th>
                <th className="px-4 py-3 text-center font-bold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredReceipts.length === 0 ? (
                <tr><td colSpan="7" className="text-center py-8 text-neutral-500">لا توجد استلامات مطابقة.</td></tr>
              ) : (
                filteredReceipts.map((r) => {
                  const badge = getReceiptStatusBadge(r.status);
                  return (
                    <tr key={r._id || r.id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-primary-800">{r.receiptNumber}</td>
                      <td className="px-4 py-3 text-center text-xs">{formatDate(r.receiptDate)}</td>
                      <td className="px-4 py-3 text-left numeric">{formatCurrency(r.total)}</td>
                      <td className="px-4 py-3 text-left numeric text-success-700">{formatCurrency(r.paidAmount)}</td>
                      <td className="px-4 py-3 text-left numeric font-bold text-danger-700">{formatCurrency(r.remainingAmount)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.class}`}>{badge.label}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => navigate(`/sales/purchase-receipts/${r._id || r.id}`)}
                          className="p-1 text-primary-600 hover:bg-primary-50 rounded"
                          title="عرض الإيصال"
                        >
                          <Receipt size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="p-3 bg-neutral-50 border-t text-xs text-neutral-500 flex justify-between items-center">
          <span>إجمالي الاستلامات: <strong>{totalReceipts}</strong></span>
          <span>لإدارة الاستلامات، استخدم <strong>صفحة إيصالات الاستلام</strong>.</span>
        </div>
      </Card>
            {/* ✅ v25.2: حوار الحذف النهائي */}
      <ConfirmDialog
        isOpen={confirmPermanentDelete}
        onClose={() => setConfirmPermanentDelete(false)}
        onConfirm={confirmPermanentDeleteAction}
        type="danger"
        title="حذف نهائي للمورد"
        message={`هل أنت متأكد من حذف "${supplier.name}" نهائياً؟ لا يمكن التراجع. سيتم رفض العملية إذا كانت هناك استلامات أو رصيد.`}
        confirmText="حذف نهائي"
        loading={deletingPermanent}
      />
    </div>
  );
}