/**
 * @file CustomerDetailPage.jsx
 * @description صفحة تفاصيل الصيدلية — بيانات + فواتير + مرتجعات + إجراءات.
 *
 * ✅ v1.1 (2026-12-05):
 * - زر "حذف نهائي" أصبح يعمل فعلياً (كان يستدعي handleDeactivate خطأً).
 * - استبدال .catch الصامت بـ Promise.allSettled + toast.error.
 * - إضافة ConfirmDialog للحذف النهائي.
 */
import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowRight, Building2, Phone, Mail, MapPin, Package,
  Search, Trash2, Receipt, FileText, Power, Ban, CircleCheckBig
} from 'lucide-react';

import Button from '../../components/UI/Button.jsx';
import Card from '../../components/UI/Card.jsx';
import Loading from '../../components/UI/Loading.jsx';
import Modal from '../../components/UI/Modal.jsx';
import ConfirmDialog from '../../components/UI/ConfirmDialog.jsx';

import { useToast } from '../../hooks/useToast.js';
import * as customersAPI from '../../api/customersAPI.js';

import { formatCurrency, formatDate } from '../../utils/formatters.js';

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

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [customer, setCustomer] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(true);

  // فلاتر
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatus, setInvoiceStatus] = useState('all');
  const [returnStatus, setReturnStatus] = useState('all');

  // حوار الحظر
  const [blockDialog, setBlockDialog] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [blocking, setBlocking] = useState(false);

  // ✅ حوار الحذف النهائي
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [deletingPermanent, setDeletingPermanent] = useState(false);

  // ═══════════════════════════════════════════
  // تحميل البيانات
  // ═══════════════════════════════════════════
  const loadData = async () => {
    setLoading(true);
    try {
      // ✅ لا نخفي الأخطاء — allSettled بدل .catch الصامت
      const [customerRes, invoicesRes, returnsRes] = await Promise.allSettled([
        customersAPI.getCustomer(id),
        customersAPI.getCustomerInvoices(id),
        customersAPI.getCustomerReturns(id),
      ]);

      // الصيدلية أساسية — إن فشلت، الصفحة لا معنى لها
      if (customerRes.status === 'rejected') {
        throw customerRes.reason;
      }
      setCustomer(customerRes.value);

      if (invoicesRes.status === 'fulfilled') {
        setInvoices(invoicesRes.value?.items || []);
      } else {
        toast.error('تعذّر تحميل الفواتير.');
        setInvoices([]);
      }

      if (returnsRes.status === 'fulfilled') {
        setReturns(returnsRes.value?.items || []);
      } else {
        toast.error('تعذّر تحميل المرتجعات.');
        setReturns([]);
      }
    } catch (err) {
      toast.error(err?.error?.message || 'فشل تحميل بيانات الصيدلية.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [id]);

  // ═══════════════════════════════════════════
  // إجراءات
  // ═══════════════════════════════════════════
  const updateCustomerState = (updates) => setCustomer((prev) => ({ ...prev, ...updates }));

  const handleReactivate = async () => {
    if (!window.confirm(`إعادة تنشيط "${customer.name}"؟`)) return;
    try {
      await customersAPI.updateCustomer(id, { isActive: true });
      updateCustomerState({ isActive: true });
      toast.success('تم التنشيط.');
    } catch (err) {
      toast.error(err?.error?.message || 'فشل التنشيط.');
    }
  };

  const handleDeactivate = async () => {
    if (!window.confirm(`تعطيل "${customer.name}"؟`)) return;
    try {
      await customersAPI.deleteCustomer(id);
      updateCustomerState({ isActive: false });
      toast.success('تم التعطيل.');
    } catch (err) {
      toast.error(err?.error?.message || 'فشل التعطيل.');
    }
  };

  const handleBlock = async () => {
    if (!blockReason.trim()) { toast.error('يجب إدخال سبب الحظر.'); return; }
    setBlocking(true);
    try {
      await customersAPI.updateCustomer(id, { isBlocked: true, blockReason: blockReason.trim() });
      updateCustomerState({ isBlocked: true, blockReason: blockReason.trim() });
      toast.success('تم الحظر.');
      setBlockDialog(false);
      setBlockReason('');
    } catch (err) {
      toast.error(err?.error?.message || 'فشل الحظر.');
    } finally {
      setBlocking(false);
    }
  };

  const handleUnblock = async () => {
    try {
      await customersAPI.updateCustomer(id, { isBlocked: false });
      updateCustomerState({ isBlocked: false, blockReason: '' });
      toast.success('تم إلغاء الحظر.');
    } catch (err) {
      toast.error(err?.error?.message || 'فشل إلغاء الحظر.');
    }
  };

  // ✅ الحذف النهائي
  const handlePermanentDelete = async () => {
    setDeletingPermanent(true);
    try {
      await customersAPI.deleteCustomerPermanent(id);
      toast.success('تم حذف الصيدلية نهائياً.');
      setConfirmPermanentDelete(false);
      navigate('/inventory/customers');
    } catch (err) {
      const msg =
        err?.error?.message ||
        err?.response?.data?.error?.message ||
        'فشل الحذف النهائي.';
      toast.error(msg);
    } finally {
      setDeletingPermanent(false);
    }
  };

  // ═══════════════════════════════════════════
  // فلاتر
  // ═══════════════════════════════════════════
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const matchesSearch = (inv.invoiceNumber || '').toLowerCase().includes(invoiceSearch.toLowerCase());
      let matchesStatus = true;
      if (invoiceStatus !== 'all') matchesStatus = inv.status === invoiceStatus;
      return matchesSearch && matchesStatus;
    });
  }, [invoices, invoiceSearch, invoiceStatus]);

  const filteredReturns = useMemo(() => {
    return returns.filter((ret) => {
      let matchesStatus = true;
      if (returnStatus !== 'all') matchesStatus = ret.status === returnStatus;
      return matchesStatus;
    });
  }, [returns, returnStatus]);

  // ═══════════════════════════════════════════
  // حالات التحميل
  // ═══════════════════════════════════════════
  if (loading) return <Loading fullScreen text="جاري تحميل بيانات الصيدلية..." />;
  if (!customer) return <div className="text-center py-10 font-bold">الصيدلية غير موجودة</div>;

  const totalInvoices = invoices.length;
  const totalReturns = returns.length;
  const totalSales = invoices
    .filter((i) => i.status === 'paid' || i.status === 'partial')
    .reduce((s, i) => s + (Number(i.total) || 0), 0);

  const getInvoiceBadge = (status) => {
    switch (status) {
      case 'draft': return { label: 'مسودة', class: 'bg-neutral-100 text-neutral-700' };
      case 'pending': return { label: 'معلقة', class: 'bg-warning-100 text-warning-800' };
      case 'paid': return { label: 'مدفوعة', class: 'bg-success-100 text-success-800' };
      case 'partial': return { label: 'جزئية', class: 'bg-info-100 text-info-800' };
      case 'overdue': return { label: 'متأخرة', class: 'bg-danger-100 text-danger-800' };
      case 'cancelled': return { label: 'ملغاة', class: 'bg-danger-100 text-danger-800' };
      default: return { label: status, class: 'bg-neutral-100 text-neutral-700' };
    }
  };

  const getReturnBadge = (status) => {
    switch (status) {
      case 'pending': return { label: 'معلق', class: 'bg-warning-100 text-warning-800' };
      case 'confirmed': return { label: 'معتمد', class: 'bg-success-100 text-success-800' };
      case 'rejected': return { label: 'مرفوض', class: 'bg-danger-100 text-danger-800' };
      default: return { label: status, class: 'bg-neutral-100 text-neutral-700' };
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" icon={ArrowRight} onClick={() => navigate('/inventory/customers')}>عودة</Button>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2 text-neutral-900">
              <Building2 className="text-primary-700" size={24} /> {customer.name}
            </h1>
            <p className="text-sm text-neutral-500">{customer.code}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!customer.isActive && <Button variant="success" icon={Power} onClick={handleReactivate}>تنشيط</Button>}
          {customer.isActive && <Button variant="warning" icon={Power} onClick={handleDeactivate}>تعطيل</Button>}
          {!customer.isBlocked ? (
            <Button variant="warning" icon={Ban} onClick={() => setBlockDialog(true)}>حظر</Button>
          ) : (
            <Button variant="success" icon={CircleCheckBig} onClick={handleUnblock}>إلغاء الحظر</Button>
          )}
          <Button
            variant="danger"
            icon={Trash2}
            onClick={() => setConfirmPermanentDelete(true)}
            disabled={!customer.isActive}
          >
            حذف نهائي
          </Button>
        </div>
      </div>

      {/* Grid 1 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title="الهوية" icon={Building2}>
          <InfoRow label="اسم الصيدلية" value={customer.name} />
          <InfoRow label="الكود" value={<code className="text-xs bg-neutral-100 px-2 py-0.5 rounded">{customer.code}</code>} />
          <InfoRow label="المالك" value={customer.ownerName} />
          <InfoRow label="المندوب المسؤول" value={customer.assignedSalesRep?.name || '—'} />
          <InfoRow label="الرقم الضريبي" value={customer.taxNumber} />
          <InfoRow label="السجل التجاري" value={customer.commercialRegister} />
          <InfoRow label="حالة الصيدلية" value={customer.isActive ? 'نشطة' : 'معطّلة'} valueClass={customer.isActive ? 'text-success-700 font-bold' : 'text-neutral-500'} />
          {customer.isBlocked && <InfoRow label="محظورة" value={`نعم — ${customer.blockReason}`} valueClass="text-danger-700 font-bold" />}
        </Card>
        <Card title="الاتصال" icon={Phone}>
          <InfoRow icon={Phone} label="الهاتف" value={customer.phone} />
          <InfoRow icon={Phone} label="هاتف بديل" value={customer.phone2} />
          <InfoRow icon={Mail} label="البريد الإلكتروني" value={customer.email} />
          <InfoRow icon={MapPin} label="العنوان" value={customer.address} />
          <InfoRow icon={MapPin} label="المدينة" value={customer.city} />
        </Card>
      </div>

      {/* Grid 2: المالية */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card title="الرصيد المالي" icon={Package}>
          <InfoRow label="الرصيد الحالي" value={formatCurrency(customer.currentBalance || 0)} valueClass="text-danger-700 font-bold" />
          <InfoRow label="حد الائتمان" value={formatCurrency(customer.creditLimit || 0)} />
          <InfoRow label="شروط الدفع" value={`${customer.paymentTerms || 30} يوم`} />
          <InfoRow label="فترة السماح" value={`${customer.returnGracePeriod || 7} يوم`} />
        </Card>
        <Card title="إحصائيات الفواتير" icon={FileText}>
          <InfoRow label="عدد الفواتير" value={totalInvoices} />
          <InfoRow label="إجمالي المبيعات" value={formatCurrency(totalSales)} valueClass="text-primary-700 font-bold" />
        </Card>
        <Card title="إحصائيات المرتجعات" icon={Receipt}>
          <InfoRow label="عدد المرتجعات" value={totalReturns} />
        </Card>
      </div>

      {/* جدول الفواتير */}
      <Card title="فواتير الصيدلية" noPadding>
        <div className="p-4 border-b border-neutral-200 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input type="text" placeholder="بحث برقم الفاتورة..." value={invoiceSearch} onChange={(e) => setInvoiceSearch(e.target.value)} className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm" />
          </div>
          <select value={invoiceStatus} onChange={(e) => setInvoiceStatus(e.target.value)} className="px-3 py-2 rounded-md border border-neutral-300 text-sm">
            <option value="all">كل الحالات</option>
            <option value="draft">مسودة</option>
            <option value="pending">معلقة</option>
            <option value="paid">مدفوعة</option>
            <option value="partial">جزئية</option>
            <option value="overdue">متأخرة</option>
            <option value="cancelled">ملغاة</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-4 py-3 text-right font-bold">رقم الفاتورة</th>
                <th className="px-4 py-3 text-center font-bold">التاريخ</th>
                <th className="px-4 py-3 text-left font-bold">الإجمالي</th>
                <th className="px-4 py-3 text-left font-bold">المدفوع</th>
                <th className="px-4 py-3 text-left font-bold">المتبقي</th>
                <th className="px-4 py-3 text-center font-bold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredInvoices.length === 0 ? (
                <tr><td colSpan="6" className="text-center py-8 text-neutral-500">لا توجد فواتير مطابقة.</td></tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const badge = getInvoiceBadge(inv.status);
                  return (
                    <tr key={inv._id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-primary-800">{inv.invoiceNumber}</td>
                      <td className="px-4 py-3 text-center text-xs">{formatDate(inv.invoiceDate)}</td>
                      <td className="px-4 py-3 text-left numeric">{formatCurrency(inv.total)}</td>
                      <td className="px-4 py-3 text-left numeric text-success-700">{formatCurrency(inv.paidAmount)}</td>
                      <td className="px-4 py-3 text-left numeric font-bold text-danger-700">{formatCurrency(inv.remainingAmount)}</td>
                      <td className="px-4 py-3 text-center"><span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.class}`}>{badge.label}</span></td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* جدول المرتجعات */}
      <Card title="مرتجعات الصيدلية" noPadding>
        <div className="p-4 border-b border-neutral-200 flex flex-col sm:flex-row gap-3">
          <select value={returnStatus} onChange={(e) => setReturnStatus(e.target.value)} className="px-3 py-2 rounded-md border border-neutral-300 text-sm">
            <option value="all">كل الحالات</option>
            <option value="pending">معلق</option>
            <option value="confirmed">معتمد</option>
            <option value="rejected">مرفوض</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-4 py-3 text-right font-bold">رقم المرتجع</th>
                <th className="px-4 py-3 text-center font-bold">التاريخ</th>
                <th className="px-4 py-3 text-left font-bold">الإجمالي</th>
                <th className="px-4 py-3 text-center font-bold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredReturns.length === 0 ? (
                <tr><td colSpan="4" className="text-center py-8 text-neutral-500">لا توجد مرتجعات.</td></tr>
              ) : (
                filteredReturns.map((ret) => {
                  const badge = getReturnBadge(ret.status);
                  return (
                    <tr key={ret._id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-primary-800">{ret.returnNumber}</td>
                      <td className="px-4 py-3 text-center text-xs">{formatDate(ret.returnDate)}</td>
                      <td className="px-4 py-3 text-left numeric">{formatCurrency(ret.total)}</td>
                      <td className="px-4 py-3 text-center"><span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.class}`}>{badge.label}</span></td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* حوار الحظر */}
      <Modal isOpen={blockDialog} onClose={() => setBlockDialog(false)} title="حظر الصيدلية" size="sm" footer={<><Button variant="ghost" onClick={() => setBlockDialog(false)} disabled={blocking}>إلغاء</Button><Button variant="warning" onClick={handleBlock} loading={blocking}>حظر</Button></>}>
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3 rounded-md bg-warning-50 border border-warning-200">
            <Ban size={20} className="text-warning-700" />
            <p className="text-sm text-warning-900">سيتم حظر "{customer.name}" من الشراء.</p>
          </div>
          <div>
            <label className="block mb-1.5 text-sm font-medium text-neutral-700">سبب الحظر <span className="text-danger-600">*</span></label>
            <textarea rows={3} value={blockReason} onChange={(e) => setBlockReason(e.target.value)} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm" />
          </div>
        </div>
      </Modal>

      {/* ✅ حوار الحذف النهائي */}
      <ConfirmDialog
        isOpen={confirmPermanentDelete}
        onClose={() => setConfirmPermanentDelete(false)}
        onConfirm={handlePermanentDelete}
        type="danger"
        title="حذف نهائي للصيدلية"
        message={`هل أنت متأكد من حذف "${customer.name}" نهائياً؟ لا يمكن التراجع. سيتم رفض العملية إذا كانت هناك فواتير أو مرتجعات أو رصيد.`}
        confirmText="حذف نهائي"
        loading={deletingPermanent}
      />
    </div>
  );
}