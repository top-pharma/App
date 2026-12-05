/**
 * @file ItemsPage.jsx
 * @description صفحة إدارة الأصناف — قائمة + بحث + إنشاء + تعديل + تعطيل.
 * ✅ v10.25 (2026-12-04):
 * - تحسين رسالة رفض التعطيل بسبب وجود رصيد.
 * - إضافة Modal توضيحي مع روابط بديلة.
 */

import { useEffect, useState, useMemo } from 'react';
import {
  AlertTriangle, ArrowRight, Pencil, Plus, History, PackageCheck,
  Search, Trash2, Eye, Layers, Factory, X, ArrowLeft
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import ItemForm from '../components/Inventory/ItemForm.jsx';
import Button from '../components/UI/Button.jsx';
import Card from '../components/UI/Card.jsx';
import ConfirmDialog from '../components/UI/ConfirmDialog.jsx';
import Modal from '../components/UI/Modal.jsx';
import Pagination from '../components/UI/Pagination.jsx';
import Table from '../components/UI/Table.jsx';

import { useAuth } from '../hooks/useAuth.js';
import { useCategories } from '../hooks/useCategories.js';
import { useItems } from '../hooks/useItems.js';
import { useToast } from '../hooks/useToast.js';

import { PAGINATION } from '../utils/constants.js';
import { formatCurrency } from '../utils/formatters.js';

function ItemsPage() {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const { categories, fetchCategories } = useCategories();
  const {
    items, pagination, loading, error,
    fetchItems, deleteItem, reactivateItem, resetError,
  } = useItems();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterActive, setFilterActive] = useState('all');
  const [filterAvailable, setFilterAvailable] = useState(false);
  const [filterLowStock, setFilterLowStock] = useState(false);
  const [page, setPage] = useState(PAGINATION.DEFAULT_PAGE);
  const [limit, setLimit] = useState(PAGINATION.DEFAULT_LIMIT);

  // فلتر الشركة
  const [filterByManufacturer, setFilterByManufacturer] = useState(false);
  const [filterManufacturer, setFilterManufacturer] = useState('');
  const [manufacturers, setManufacturers] = useState([]);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);

  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // ✅ جديد: حالة Modal رفض التعطيل
  const [stockWarningItem, setStockWarningItem] = useState(null);

  // ═══════════════════════════════════════════════
  // 1. جلب قائمة الشركات (من الأصناف الحالية)
  // ═══════════════════════════════════════════════
  useEffect(() => {
    const unique = [...new Set(
      items
        .map((i) => i.manufacturer)
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'ar'));
    setManufacturers(unique);
  }, [items]);

  // ═══════════════════════════════════════════════
  // 2. تحميل القائمة
  // ═══════════════════════════════════════════════
  useEffect(() => {
    if (categories.length === 0 && typeof fetchCategories === 'function') {
      fetchCategories();
    }

    const params = { page, limit };
    if (search) params.search = search;
    if (filterCategory) params.category = filterCategory;
    if (filterActive !== 'all') params.isActive = filterActive === 'active';
    if (filterAvailable) params.available = true;
    if (filterLowStock) params.lowStock = true;
    if (filterByManufacturer && filterManufacturer) params.manufacturer = filterManufacturer;

    fetchItems(params);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, search, filterCategory, filterActive, filterAvailable, filterLowStock, filterByManufacturer, filterManufacturer]);

  // ═══════════════════════════════════════════════
  // 3. فتح/إغلاق النموذج
  // ═══════════════════════════════════════════════
  const openCreateForm = () => {
    setEditingItem(null);
    setIsFormOpen(true);
  };

  const openEditForm = (item) => {
    setEditingItem(item);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingItem(null);
  };

  // ═══════════════════════════════════════════════
  // 4. نجاح الحفظ
  // ═══════════════════════════════════════════════
  const handleFormSuccess = () => {
    const wasEditing = Boolean(editingItem);
    closeForm();
    toast.success(wasEditing ? 'تم تعديل الصنف بنجاح.' : 'تم إنشاء الصنف بنجاح.');
  };

  // ═══════════════════════════════════════════════
  // 5. تعطيل (مع تمييز خطأ الرصيد)
  // ═══════════════════════════════════════════════
  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    const result = await deleteItem(confirmDelete.id);
    setDeleting(false);
    if (result.success) {
      toast.success('تم تعطيل الصنف.');
      setConfirmDelete(null);
    } else {
      // ✅ إذا كان الخطأ هو وجود رصيد، افتح Modal مخصص
      if (result.error && result.error.includes('يوجد رصيد')) {
        setStockWarningItem(confirmDelete);
        setConfirmDelete(null); // إغلاق ConfirmDialog
      } else {
        toast.error(result.error);
      }
    }
  };

  // ═══════════════════════════════════════════════
  // 6. إعادة تفعيل
  // ═══════════════════════════════════════════════
  const handleReactivate = async (item) => {
    const result = await reactivateItem(item.id);
    if (result.success) {
      toast.success(`تم إعادة تفعيل "${item.tradeName}".`);
    } else {
      toast.error(result.error);
    }
  };

  // ═══════════════════════════════════════════════
  // 7. خريطة التصنيفات
  // ═══════════════════════════════════════════════
  const categoryLabels = Object.fromEntries(
    categories.map((c) => [c.name, c.label])
  );

  // ═══════════════════════════════════════════════
  // 8. أعمدة الجدول
  // ═══════════════════════════════════════════════
  const columns = [
    // ... (نفس الأعمدة السابقة، لا تغيير عليها)
    {
      key: 'tradeName',
      label: 'الصنف',
      render: (row) => (
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-medium text-neutral-900">{row.tradeName}</p>
            {row.isAvailable === false && (
              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-danger-100 text-danger-800">
                غير متاح
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-500">{row.scientificName}</p>
          {row.manufacturer && (
            <p className="text-[10px] text-neutral-400 flex items-center gap-1 mt-0.5">
              <Factory size={10} /> {row.manufacturer}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'category',
      label: 'التصنيف',
      render: (row) => (
        <span className="text-xs px-2 py-0.5 rounded bg-primary-50 text-primary-800">
          {categoryLabels[row.category] || row.category}
        </span>
      ),
    },
    {
      key: 'units',
      label: 'الوحدة الأساسية',
      render: (row) => (
        <div>
          <p className="text-sm">{row.units?.base?.name || '—'}</p>
          <p className="text-xs text-neutral-500">
            {formatCurrency(row.units?.base?.price || 0)}
          </p>
        </div>
      ),
    },
    {
      key: 'barcode',
      label: 'الباركود',
      render: (row) =>
        row.barcode ? (
          <code className="text-xs px-2 py-0.5 rounded bg-neutral-100 text-neutral-700">
            {row.barcode}
          </code>
        ) : (
          <span className="text-neutral-400">—</span>
        ),
    },
    {
      key: 'reorderLevel',
      label: 'حد الطلب',
      align: 'center',
      render: (row) => <span className="numeric text-sm">{row.reorderLevel || 0}</span>,
    },
    {
      key: 'isActive',
      label: 'الحالة',
      align: 'center',
      render: (row) => (
        <span className={`inline-block text-xs font-medium px-2 py-1 rounded-full ${row.isActive ? 'bg-success-50 text-success-700' : 'bg-neutral-100 text-neutral-500'}`}>
          {row.isActive ? 'نشط' : 'معطّل'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'إجراءات',
      align: 'center',
      width: '220px',
      render: (row) => {
        const rowId = row.id || row._id;
        return (
          <div className="flex items-center justify-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              icon={Eye}
              onClick={() => {
                if (!rowId) { toast.error('معرّف الصنف مفقود.'); return; }
                navigate(`/inventory/items/${rowId}`);
              }}
              title="عرض تفاصيل الصنف"
            >
              {''}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              icon={Layers}
              onClick={() => {
                if (!rowId) { toast.error('معرّف الصنف مفقود.'); return; }
                navigate(`/inventory/stock?item=${rowId}`);
              }}
              title="عرض الدفعات في المخزون"
              className="text-primary-600 hover:bg-primary-50"
            >
              {''}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              icon={History}
              onClick={() => {
                if (!rowId || rowId === 'undefined' || rowId === 'null' || rowId === '') {
                  toast.error('معرّف الصنف مفقود. أعد تحميل الصفحة.');
                  return;
                }
                navigate(`/reports/item-movement/${rowId}`);
              }}
              title="حركة الصنف (تتبع batch)"
              className="text-info-600 hover:bg-info-50"
            >
              {''}
            </Button>

            <Button variant="ghost" size="sm" icon={Pencil} onClick={() => openEditForm(row)} title="تعديل">
              {''}
            </Button>

            {isAdmin && row.isActive && (
              <Button
                variant="ghost"
                size="sm"
                icon={Trash2}
                onClick={() => setConfirmDelete(row)}
                title="تعطيل"
                className="text-danger-600 hover:bg-danger-50"
              >
                {''}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  // ═══════════════════════════════════════════════
  // 9. Render
  // ═══════════════════════════════════════════════
  return (
    <div className="space-y-6">
      {/* ... (نفس الترويسة والفلاتر السابقة) */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Link to="/inventory" className="p-2 rounded-md text-neutral-500 hover:bg-neutral-100 transition-colors" title="رجوع">
            <ArrowRight size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900">الأصناف</h1>
            <p className="text-sm text-neutral-500 mt-0.5">إدارة الأصناف الدوائية والوحدات والباركود</p>
          </div>
        </div>
        <Button icon={Plus} onClick={openCreateForm}>صنف جديد</Button>
      </div>

      <Card noPadding>
        <div className="p-4 space-y-3">
          {/* ... (نفس الفلاتر السابقة) */}
          <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
            <div className="flex-1 min-w-[200px]">
              <div className="relative">
                <div className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
                  <Search size={18} />
                </div>
                <input
                  type="text"
                  placeholder="بحث بالاسم/الباركود/المصنّع..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  className="w-full pr-10 pl-3 py-2 rounded-md border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-200 text-sm"
                />
              </div>
            </div>
            <select value={filterCategory} onChange={(e) => { setFilterCategory(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-neutral-300 text-sm">
              <option value="">كل التصنيفات</option>
              {categories.filter((c) => c.isActive).map((c) => (
                <option key={c.id} value={c.name}>{c.label}</option>
              ))}
            </select>
            <select value={filterActive} onChange={(e) => { setFilterActive(e.target.value); setPage(1); }} className="px-3 py-2 rounded-md border border-neutral-300 text-sm">
              <option value="all">كل الحالات</option>
              <option value="active">نشط</option>
              <option value="inactive">معطّل</option>
            </select>
            <label className="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-md border border-neutral-300 bg-white hover:bg-neutral-50">
              <input
                type="checkbox"
                checked={filterAvailable}
                onChange={(e) => { setFilterAvailable(e.target.checked); setPage(1); }}
                className="w-4 h-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
              />
              <span className="text-sm text-neutral-700 flex items-center gap-1.5 whitespace-nowrap">
                <PackageCheck size={14} className="text-success-600" />
                المتاحة فقط
              </span>
            </label>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={filterByManufacturer}
                onChange={(e) => {
                  setFilterByManufacturer(e.target.checked);
                  if (!e.target.checked) setFilterManufacturer('');
                  setPage(1);
                }}
                className="w-4 h-4 rounded border-neutral-300 text-primary-600"
              />
              <span className="text-sm text-neutral-700 flex items-center gap-1.5">
                <Factory size={14} className="text-primary-600" />
                فلترة حسب الشركة الموردة
              </span>
            </label>

            {filterByManufacturer && (
              <select
                value={filterManufacturer}
                onChange={(e) => { setFilterManufacturer(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-md border border-neutral-300 text-sm bg-white min-w-[200px]"
              >
                <option value="">كل الشركات</option>
                {manufacturers.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            )}
          </div>

          <label className="flex items-center gap-2 cursor-pointer w-fit">
            <input
              type="checkbox"
              checked={filterLowStock}
              onChange={(e) => { setFilterLowStock(e.target.checked); setPage(1); }}
              className="w-4 h-4 rounded border-neutral-300 text-warning-600"
            />
            <span className="text-sm text-neutral-700 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-warning-600" />
              الأصناف تحت حد الطلب فقط
            </span>
          </label>
        </div>
      </Card>

      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded-lg p-3 flex items-center justify-between text-sm">
          <span className="text-danger-800">{error}</span>
          <Button variant="ghost" size="sm" onClick={() => { resetError?.(); }}>مسح</Button>
        </div>
      )}

      <Card noPadding>
        <div className="p-4">
          <Table
            columns={columns}
            data={items}
            loading={loading && items.length === 0}
            emptyMessage="لا توجد أصناف مطابقة."
            rowKey="id"
          />
          {items.length > 0 && (
            <div className="mt-4 pt-4 border-t border-neutral-100">
              <Pagination
                page={pagination.page}
                limit={pagination.limit}
                total={pagination.total}
                onPageChange={setPage}
                onLimitChange={(newLimit) => { setLimit(newLimit); setPage(1); }}
              />
            </div>
          )}
        </div>
      </Card>

      <Modal
        isOpen={isFormOpen}
        onClose={closeForm}
        title={editingItem ? 'تعديل الصنف' : 'إنشاء صنف جديد'}
        size="full"
        closeOnOverlay={false}
      >
        <ItemForm
          item={editingItem}
          onSuccess={handleFormSuccess}
          onCancel={closeForm}
        />
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        type="danger"
        title="تعطيل الصنف"
        message={confirmDelete ? `هل أنت متأكد من تعطيل "${confirmDelete.tradeName}"؟ لن يظهر في القوائم النشطة.` : ''}
        confirmText="تعطيل"
        loading={deleting}
      />

      {/* ✅ Modal جديد: رفض التعطيل بسبب وجود رصيد */}
      <Modal
        isOpen={Boolean(stockWarningItem)}
        onClose={() => setStockWarningItem(null)}
        title="لا يمكن تعطيل الصنف"
        size="md"
      >
        <div className="space-y-4">
          <div className="bg-warning-50 border border-warning-200 rounded-lg p-4 flex items-start gap-3">
            <AlertTriangle className="text-warning-600 flex-shrink-0 mt-0.5" size={20} />
            <div className="text-sm text-warning-800">
              <p className="font-bold mb-1">هذا الصنف له رصيد في المخزون</p>
              <p>
                لا يمكن تعطيل الصنف <strong>"{stockWarningItem?.tradeName}"</strong> لأن هناك دفعات
                بها رصيد. يجب بيع هذا الرصيد أو تحويله أولاً.
              </p>
            </div>
          </div>

          <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-4 text-sm text-neutral-700">
            <p className="font-bold mb-2">ماذا يمكنك أن تفعل؟</p>
            <ul className="list-disc list-inside space-y-1">
              <li>عرض الدفعات لمعرفة الكميات المتبقية.</li>
              <li>بيع الكميات أو تحويلها بين المخازن.</li>
              <li>بعد تصفية الرصيد، يمكنك تعطيل الصنف.</li>
            </ul>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-neutral-200">
            <Button variant="ghost" onClick={() => setStockWarningItem(null)}>
              إغلاق
            </Button>
            <Button
              variant="primary"
              icon={Layers}
              onClick={() => {
                setStockWarningItem(null);
                navigate(`/inventory/stock?item=${stockWarningItem?.id || stockWarningItem?._id}`);
              }}
            >
              عرض الدفعات
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default ItemsPage;