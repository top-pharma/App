/**
 * @file ItemDetailPage.jsx
 * @description صفحة تفاصيل الصنف — بيانات وصفية + إدارة الدفعات (بحث/فلترة/حذف).
 * ✅ v2.1 (2026-12-04): إضافة زر التنشيط + عرض كل الدفعات (بدون availableOnly).
 */
import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Plus, ArrowRight, Package, Layers, ExternalLink, Tag, Factory,
  Globe, FileText, Pill, Thermometer, BarChart3, Percent, TrendingDown,
  ShieldCheck, AlertCircle, Calendar, Edit3, StickyNote, Trash2, Search, Filter,
  Power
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

import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters.js';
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

// ═══════════════════════════════════════════════
// Main Component
// ═══════════════════════════════════════════════

export default function ItemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [item, setItem] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [loading, setLoading] = useState(true);

  // فلاتر جدول الدفعات
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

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
  // تحميل البيانات (الصنف + الموردين + الدفعات)
  // ═══════════════════════════════════════════
  const loadData = async () => {
    setLoading(true);
    try {
      const [itemData, suppliersData, stocksData] = await Promise.all([
        itemsAPI.getItem(id),
        suppliersAPI.listSuppliers({ limit: 100 }).catch(() => ({ items: [] })),
        stocksAPI.listStocks({ itemId: id, limit: 100 }).catch(() => ({ items: [] })), // ✅ بدون availableOnly
      ]);
      setItem(itemData);
      setSuppliers(suppliersData.items || []);
      setStocks(stocksData.items || []);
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
      await loadData(); // ✅ تحديث فوري
    } catch (err) {
      toast.error(err?.error?.message || 'فشل إضافة الكمية');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ═══════════════════════════════════════════
  // حذف دفعة نهائياً
  // ═══════════════════════════════════════════
  const handleDeleteStock = async (stock) => {
    if (stock.quantity > 0) {
      toast.error(`لا يمكن حذف الدفعة ${stock.batch} لأن بها رصيد ${stock.quantity}.`);
      return;
    }
    if (!window.confirm(`هل أنت متأكد من حذف الدفعة ${stock.batch} نهائياً؟`)) return;

    try {
      await stocksAPI.deleteStockPermanent(stock.id || stock._id);
      toast.success('تم حذف الدفعة نهائياً.');
      await loadData(); // ✅ تحديث فوري
    } catch (err) {
      toast.error(err?.error?.message || 'فشل حذف الدفعة');
    }
  };

  // ═══════════════════════════════════════════
  // حذف الصنف نهائياً
  // ═══════════════════════════════════════════
  const handleDeleteItem = async () => {
    if (!window.confirm(`هل أنت متأكد من حذف الصنف "${item.tradeName}" نهائياً؟ هذا الإجراء لا يمكن التراجع عنه.`)) return;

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
    if (!window.confirm(`هل أنت متأكد من إعادة تنشيط الصنف "${item.tradeName}"؟`)) return;

    try {
      await itemsAPI.updateItem(id, { isActive: true });
      toast.success('تم تنشيط الصنف بنجاح.');
      await loadData(); // ✅ تحديث فوري
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.error?.message || err?.message || 'فشل تنشيط الصنف.');
    }
  };

  // ═══════════════════════════════════════════
  // دوال مساعدة
  // ═══════════════════════════════════════════
  const getBatchStatus = (expiryDate) => {
    const now = new Date();
    const expiry = new Date(expiryDate);
    const diffDays = Math.ceil((expiry - now) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return { label: 'منتهي', class: 'bg-danger-100 text-danger-800', type: 'expired' };
    if (diffDays <= 90) return { label: 'قارب الانتهاء', class: 'bg-warning-100 text-warning-800', type: 'near' };
    return { label: 'صالح', class: 'bg-success-100 text-success-800', type: 'valid' };
  };

  const filteredStocks = useMemo(() => {
    return stocks.filter((s) => {
      const status = getBatchStatus(s.expiry);
      const matchesSearch = (s.batch || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                            (s.supplier?.name || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === 'all' || status.type === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [stocks, searchTerm, statusFilter]);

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
  const totalQuantity = stocks.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);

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

          {/* ✅ زر التنشيط يظهر فقط إذا كان الصنف معطلاً */}
          {!item.isActive && (
            <Button variant="success" icon={Power} onClick={handleReactivate}>
              تنشيط الصنف
            </Button>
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

      {/* ═══ Grid 3: جدول الدفعات (مع البحث والفلترة) ═══ */}
      <Card title="الدفعات المتاحة في المخزون" noPadding>
        <div className="p-4 border-b border-neutral-200 flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input type="text" placeholder="بحث برقم الدفعة أو المورد..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 text-sm focus:ring-2 focus:ring-primary-200 outline-none" />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="text-neutral-500" size={18} />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white">
              <option value="all">كل الحالات</option>
              <option value="valid">صالح</option>
              <option value="near">قارب الانتهاء</option>
              <option value="expired">منتهي</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-4 py-3 text-right font-bold">رقم الدفعة</th>
                <th className="px-4 py-3 text-center font-bold">الكمية</th>
                <th className="px-4 py-3 text-center font-bold">تاريخ الصلاحية</th>
                <th className="px-4 py-3 text-center font-bold">الحالة</th>
                <th className="px-4 py-3 text-left font-bold">تكلفة الوحدة</th>
                <th className="px-4 py-3 text-center font-bold">المورد</th>
                <th className="px-4 py-3 text-center font-bold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredStocks.length === 0 ? (
                <tr><td colSpan="7" className="text-center py-8 text-neutral-500">لا توجد دفعات مطابقة.</td></tr>
              ) : (
                filteredStocks.map((s) => {
                  const status = getBatchStatus(s.expiry);
                  return (
                    <tr key={s.id || s._id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-primary-800">{s.batch}</td>
                      <td className="px-4 py-3 text-center font-bold numeric">{s.quantity}</td>
                      <td className="px-4 py-3 text-center text-xs">{formatDate(s.expiry)}</td>
                      <td className="px-4 py-3 text-center"><span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${status.class}`}>{status.label}</span></td>
                      <td className="px-4 py-3 text-left numeric">{formatCurrency(s.unitCost, false)}</td>
                      <td className="px-4 py-3 text-center text-xs">{s.supplier?.name || '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <button onClick={() => handleDeleteStock(s)} className={`p-1 rounded transition-colors ${s.quantity > 0 ? 'text-neutral-400 cursor-not-allowed' : 'text-danger-600 hover:bg-danger-50'}`} title={s.quantity > 0 ? 'لا يمكن حذف دفعة بها رصيد' : 'حذف نهائي'} disabled={s.quantity > 0}>
                          <Trash2 size={16} />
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
          <span>إجمالي الرصيد المتاح: <strong>{totalQuantity}</strong> {baseUnit.name || 'وحدة'}</span>
          <span>لرؤية جميع الدفعات (الفارغة والمنتهية)، استخدم <strong>صفحة المخزن</strong>.</span>
        </div>
      </Card>

      {/* ═══ Grid 4: الملاحظات + الحالة ═══ */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <Card title="ملاحظات" icon={StickyNote}>
            {item.notes ? <p className="text-sm text-neutral-700 whitespace-pre-wrap leading-relaxed">{item.notes}</p> : <p className="text-sm text-neutral-400 italic">لا توجد ملاحظات.</p>}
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
                  <button
                    onClick={handleReactivate}
                    className="text-xs text-primary-600 hover:text-primary-800 font-bold flex items-center gap-1"
                  >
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
          <div className="bg-info-50 border border-info-200 rounded p-3 text-xs text-info-800 mb-4">سيتم إنشاء رقم دفعة جديد تلقائياً، وتحديث المخزون والقيود المحاسبية.</div>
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