/**
 * @file ItemDetailPage.jsx
 * @description صفحة تفاصيل الصنف — بيانات + إحصائيات (بدون جدول دفعات).
 * ✅ v4.0 (2026-12-06): إزالة قسم "دفعات الصنف" (الاعتماد على صفحة المخزن).
 */

import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Plus, ArrowRight, Package, Layers, Tag, Factory,
  Globe, FileText, Thermometer, BarChart3, Percent, TrendingDown,
  ShieldCheck, AlertCircle, Calendar, Edit3, StickyNote, Trash2, Power,
  Boxes, Hash
} from 'lucide-react';

import Button from '../../components/UI/Button.jsx';
import Card from '../../components/UI/Card.jsx';
import Loading from '../../components/UI/Loading.jsx';
import Modal from '../../components/UI/Modal.jsx';
import Input from '../../components/UI/Input.jsx';

import { useToast } from '../../hooks/useToast.js';
import * as itemsAPI from '../../api/itemsAPI.js';
import * as suppliersAPI from '../../api/suppliersAPI.js';
import * as stocksAPI from '../../api/stocksAPI.js';

import { formatCurrency, formatDate, formatDateTime, formatNumber } from '../../utils/formatters.js';
import { ITEM_CATEGORY_LABELS_AR } from '../../utils/constants.js';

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

function StatBox({ icon: Icon, label, value, color = 'primary', subtitle }) {
  const colorMap = {
    primary: 'bg-primary-50 border-primary-200 text-primary-800',
    success: 'bg-success-50 border-success-200 text-success-800',
    warning: 'bg-warning-50 border-warning-200 text-warning-800',
    danger: 'bg-danger-50 border-danger-200 text-danger-800',
  };
  const iconBg = {
    primary: 'bg-primary-100 text-primary-700',
    success: 'bg-success-100 text-success-700',
    warning: 'bg-warning-100 text-warning-700',
    danger: 'bg-danger-100 text-danger-700',
  };

  return (
    <div className={`rounded-lg border p-3 ${colorMap[color]}`}>
      <div className="flex items-center gap-2 mb-1">
        <div className={`w-7 h-7 rounded-md flex items-center justify-center ${iconBg[color]}`}>
          <Icon size={14} />
        </div>
        <p className="text-[11px] font-medium opacity-90">{label}</p>
      </div>
      <p className="text-2xl font-bold numeric">{value}</p>
      {subtitle && <p className="text-[10px] opacity-75 mt-0.5">{subtitle}</p>}
    </div>
  );
}

// ═══════════════════════════════════════════════
// Main Component
// ═══════════════════════════════════════════════

export default function ItemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [item, setItem] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  // إحصائيات من الـ Backend
  const [stockStats, setStockStats] = useState({
    totalBatches: 0,
    activeBatches: 0,
    totalQuantity: 0,
    expiredBatches: 0,
    nearExpiryBatches: 0,
    totalValue: 0,
  });

  // Modal إضافة كمية
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    quantity: '',
    unitCost: '',
    expiryDate: '',
    productionDate: '',
    supplierId: '',
  });

  // ═══════════════════════════════════════════
  // تحميل البيانات
  // ═══════════════════════════════════════════
  const loadData = async () => {
    setLoading(true);
    try {
      const [itemData, suppliersData, statsData] = await Promise.all([
        itemsAPI.getItem(id),
        suppliersAPI.listSuppliers({ limit: 100 }).catch(() => ({ items: [] })),
        stocksAPI.getItemStockStats(id).catch(() => null),
      ]);
      setItem(itemData);
      setSuppliers(suppliersData.items || []);
      if (statsData) setStockStats(statsData);
    } catch (err) {
      toast.error('فشل تحميل بيانات الصنف');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ═══════════════════════════════════════════
  // إضافة كمية
  // ═══════════════════════════════════════════
  const handleAddStock = async (e) => {
    e.preventDefault();
    if (!formData.quantity || !formData.unitCost || !formData.expiryDate) {
      toast.error('الكمية، التكلفة، وتاريخ الصلاحية مطلوبة');
      return;
    }

    setIsSubmitting(true);
    try {
      await itemsAPI.addStockToItem(id, formData);
      toast.success('تمت إضافة الكمية بنجاح');
      setIsAddOpen(false);
      setFormData({ quantity: '', unitCost: '', expiryDate: '', productionDate: '', supplierId: '' });
      await loadData();
    } catch (err) {
      toast.error(err?.error?.message || 'فشل إضافة الكمية');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ═══════════════════════════════════════════
  // حذف الصنف نهائياً
  // ═══════════════════════════════════════════
  const handleDeleteItem = async () => {
    if (!window.confirm(`هل أنت متأكد من حذف الصنف "${item.tradeName}" نهائياً؟ لا يمكن التراجع.`)) return;

    try {
      await itemsAPI.deleteItemPermanent(id);
      toast.success('تم حذف الصنف نهائياً.');
      navigate('/inventory/items');
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.error?.message || err?.message || 'فشل حذف الصنف.');
    }
  };

  // ═══════════════════════════════════════════
  // تنشيط الصنف
  // ═══════════════════════════════════════════
  const handleReactivate = async () => {
    if (!window.confirm(`إعادة تنشيط "${item.tradeName}"؟`)) return;

    try {
      await itemsAPI.updateItem(id, { isActive: true });
      toast.success('تم تنشيط الصنف.');
      await loadData();
    } catch (err) {
      toast.error(err?.error?.message || 'فشل تنشيط الصنف.');
    }
  };

  // ═══════════════════════════════════════════
  // حالات التحميل
  // ═══════════════════════════════════════════
  if (loading) return <Loading fullScreen text="جاري تحميل بيانات الصنف..." />;
  if (!item) return <div className="text-center py-10 font-bold">الصنف غير موجود</div>;

  const categoryLabel = ITEM_CATEGORY_LABELS_AR?.[item.category] || item.category || '—';
  const baseUnit = item.units?.base || {};
  const packagingUnit = item.units?.packaging;
  const smallestUnit = item.units?.smallest;
  const hasPackaging = Boolean(packagingUnit?.name);
  const hasSmallest = Boolean(smallestUnit?.name);
  const minMargin = item.minMarginPercent != null ? `${item.minMarginPercent}%` : '10% (عام)';
  const maxDiscount = item.maxDiscountPercent != null ? `${item.maxDiscountPercent}%` : '15% (عام)';

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* ═══ Header ═══ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" icon={ArrowRight} onClick={() => navigate('/inventory/items')}>عودة</Button>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2 text-neutral-900">
              <Package className="text-primary-700" size={24} /> {item.tradeName}
            </h1>
            <p className="text-sm text-neutral-500">{item.scientificName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" icon={Layers} onClick={() => navigate(`/inventory/stock?item=${id}`)}>عرض الدفعات</Button>
          <Button variant="primary" icon={Plus} onClick={() => setIsAddOpen(true)}>إضافة كمية</Button>
          {!item.isActive && (
            <Button variant="success" icon={Power} onClick={handleReactivate}>تنشيط</Button>
          )}
          <Button variant="danger" icon={Trash2} onClick={handleDeleteItem} title="حذف الصنف نهائياً">حذف</Button>
        </div>
      </div>

      {/* ═══ Grid 1: الهوية + التصنيع ═══ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title="الهوية" icon={Tag}>
          <InfoRow label="الاسم التجاري (عربي)" value={item.tradeName} />
          <InfoRow label="الاسم التجاري (EN)" value={item.tradeNameEn} />
          <InfoRow label="الاسم العلمي" value={item.scientificName} />
          <InfoRow label="التصنيف" value={categoryLabel} />
          <InfoRow label="الشكل الدوائي" value={item.dosageForm} />
          <InfoRow label="التركيز" value={item.strength} />
          <InfoRow label="الباركود" value={item.barcode ? <code className="text-xs px-2 py-0.5 rounded bg-neutral-100 text-neutral-700">{item.barcode}</code> : null} />
        </Card>
        <Card title="التصنيع والتسجيل" icon={Factory}>
          <InfoRow icon={Factory} label="الشركة المصنّعة" value={item.manufacturer} />
          <InfoRow icon={Globe} label="بلد المنشأ" value={item.originCountry} />
          <InfoRow icon={FileText} label="رقم التسجيل" value={item.registrationNumber} />
          <div className="mt-3 pt-3 border-t border-neutral-100">
            <InfoRow icon={ShieldCheck} label="يحتاج وصفة طبية" value={item.prescriptionRequired ? 'نعم' : 'لا'} valueClass={item.prescriptionRequired ? 'text-warning-700 font-bold' : 'text-neutral-700'} />
            <InfoRow icon={Thermometer} label="ظروف التخزين" value={item.storageConditions} />
          </div>
        </Card>
      </div>

      {/* ═══ Grid 2: الوحدات + السياسات ═══ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title="الوحدات" icon={Package}>
          <div className="bg-primary-50 border border-primary-200 rounded-md p-3 mb-3">
            <p className="text-xs text-primary-700 font-bold mb-1">الوحدة الأساسية</p>
            <p className="text-lg font-bold text-neutral-900">{baseUnit.name || '—'} <span className="text-sm text-neutral-500 font-normal">× {baseUnit.contains || 1}</span></p>
            <div className="flex gap-4 mt-2 text-sm">
              <div><p className="text-[10px] text-neutral-500">التكلفة</p><p className="numeric font-medium">{formatCurrency(baseUnit.cost || 0)}</p></div>
              <div><p className="text-[10px] text-neutral-500">السعر</p><p className="numeric font-medium text-primary-700">{formatCurrency(baseUnit.price || 0)}</p></div>
            </div>
          </div>
          {hasPackaging && (
            <div className="bg-neutral-50 border border-neutral-200 rounded-md p-3 mb-2">
              <p className="text-xs text-neutral-600 font-bold mb-1">الوحدة الوسطى</p>
              <p className="text-base font-bold text-neutral-900">{packagingUnit.name} <span className="text-sm text-neutral-500 font-normal">× {packagingUnit.contains || 1}</span></p>
              <div className="flex gap-4 mt-1 text-sm"><div><p className="text-[10px] text-neutral-500">السعر</p><p className="numeric font-medium">{formatCurrency(packagingUnit.price || 0)}</p></div></div>
            </div>
          )}
          {hasSmallest && (
            <div className="bg-neutral-50 border border-neutral-200 rounded-md p-3">
              <p className="text-xs text-neutral-600 font-bold mb-1">الوحدة الصغرى</p>
              <p className="text-base font-bold text-neutral-900">{smallestUnit.name} <span className="text-sm text-neutral-500 font-normal">× {smallestUnit.contains || 1}</span></p>
              <div className="flex gap-4 mt-1 text-sm"><div><p className="text-[10px] text-neutral-500">السعر</p><p className="numeric font-medium">{formatCurrency(smallestUnit.price || 0)}</p></div></div>
            </div>
          )}
          {!hasPackaging && !hasSmallest && <p className="text-xs text-neutral-400 text-center py-2">لا توجد وحدات إضافية.</p>}
        </Card>
        <Card title="السياسات" icon={ShieldCheck}>
          <InfoRow icon={BarChart3} label="حد إعادة الطلب" value={item.reorderLevel || 0} />
          <InfoRow icon={Percent} label="هامش الربح الأدنى" value={minMargin} valueClass={item.minMarginPercent != null ? 'text-info-700 font-bold' : ''} />
          <InfoRow icon={TrendingDown} label="أقصى خصم مسموح" value={maxDiscount} valueClass={item.maxDiscountPercent != null ? 'text-info-700 font-bold' : ''} />
          {item.minMarginPercent != null || item.maxDiscountPercent != null ? (
            <div className="mt-2 bg-info-50 border border-info-200 rounded p-2 text-[10px] text-info-800">✨ هذا الصنف له سياسات تسعير خاصة.</div>
          ) : (
            <div className="mt-2 bg-neutral-50 border border-neutral-200 rounded p-2 text-[10px] text-neutral-600">يستخدم الإعدادات العامة.</div>
          )}
        </Card>
      </div>

      {/* ═══ قسم الإحصائيات ═══ */}
      <Card title="إحصائيات المخزون" icon={BarChart3}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatBox
            icon={Hash}
            label="عدد الدفعات"
            value={stockStats.totalBatches}
            color="primary"
            subtitle={`${stockStats.activeBatches} نشطة`}
          />
          <StatBox
            icon={Boxes}
            label="إجمالي الكمية"
            value={formatNumber(stockStats.totalQuantity)}
            color="success"
            subtitle={baseUnit.name || 'وحدة'}
          />
          <StatBox
            icon={Calendar}
            label="منتهية"
            value={stockStats.expiredBatches}
            color="danger"
            subtitle="تحتاج سحب"
          />
          <StatBox
            icon={AlertCircle}
            label="قاربة الانتهاء"
            value={stockStats.nearExpiryBatches}
            color="warning"
            subtitle="خلال 90 يوماً"
          />
        </div>
      </Card>

      {/* ═══ Grid 4: الملاحظات + الحالة ═══ */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <Card title="ملاحظات" icon={StickyNote}>
            {item.notes ? (
              <p className="text-sm text-neutral-700 whitespace-pre-wrap leading-relaxed">{item.notes}</p>
            ) : (
              <p className="text-sm text-neutral-400 italic">لا توجد ملاحظات.</p>
            )}
          </Card>
        </div>
        <Card title="الحالة" icon={AlertCircle}>
          <div className="space-y-2">
            <div>
              <p className="text-[11px] text-neutral-500 mb-1">حالة الصنف</p>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-bold ${item.isActive ? 'bg-success-100 text-success-800' : 'bg-neutral-200 text-neutral-700'}`}>
                  <span className={`w-2 h-2 rounded-full ${item.isActive ? 'bg-success-600' : 'bg-neutral-500'}`} />
                  {item.isActive ? 'نشط' : 'معطّل'}
                </span>
                {!item.isActive && (
                  <button onClick={handleReactivate} className="text-xs text-primary-600 hover:text-primary-800 font-bold flex items-center gap-1">
                    <Power size={12} /> تنشيط
                  </button>
                )}
              </div>
            </div>
            <InfoRow icon={Calendar} label="تاريخ الإنشاء" value={item.createdAt ? formatDateTime(item.createdAt) : '—'} />
            <InfoRow icon={Edit3} label="آخر تعديل" value={item.updatedAt ? formatDateTime(item.updatedAt) : '—'} />
          </div>
        </Card>
      </div>

      {/* ═══ Modal إضافة كمية ═══ */}
      <Modal isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title={`إضافة كمية لـ ${item.tradeName}`}>
        <form onSubmit={handleAddStock} className="space-y-4">
          <div className="bg-info-50 border border-info-200 rounded p-3 text-xs text-info-800 mb-4">
            سيتم إنشاء رقم دفعة جديد تلقائياً، وتحديث المخزون والقيود المحاسبية.
          </div>
          <Input label="الكمية المضافة *" type="number" min="1" required value={formData.quantity} onChange={(e) => setFormData({ ...formData, quantity: e.target.value })} />
          <Input label="تكلفة الوحدة *" type="number" min="0" step="0.01" required value={formData.unitCost} onChange={(e) => setFormData({ ...formData, unitCost: e.target.value })} />
          <Input label="تاريخ الصلاحية *" type="date" required value={formData.expiryDate} onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })} />
          <Input label="تاريخ الإنتاج (اختياري)" type="date" value={formData.productionDate} onChange={(e) => setFormData({ ...formData, productionDate: e.target.value })} />
          <div>
            <label className="block mb-1.5 text-sm font-medium text-neutral-700">المورد (اختياري)</label>
            <select value={formData.supplierId} onChange={(e) => setFormData({ ...formData, supplierId: e.target.value })} className="w-full px-3 py-2 rounded-md border border-neutral-300 text-sm">
              <option value="">— بدون مورد —</option>
              {suppliers.map((sup) => <option key={sup.id || sup._id} value={sup.id || sup._id}>{sup.name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-4 border-t border-neutral-200 mt-6">
            <Button variant="ghost" type="button" onClick={() => setIsAddOpen(false)}>إلغاء</Button>
            <Button variant="primary" type="submit" loading={isSubmitting}>حفظ وإضافة للمخزون</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}