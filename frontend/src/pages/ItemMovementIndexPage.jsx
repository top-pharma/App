/**
 * @file ItemMovementIndexPage.jsx
 * @description
 * صفحة اختيار صنف لحركة الصنف — #5.
 *
 * ✅ جديد (2026-11-23) — الخيار 1:
 * - تُعرض من `/reports/item-movement` (بدون `:itemId`).
 * - تسمح للمستخدم باختيار صنف (بحث + قائمة).
 * - عند الاختيار → `navigate('/reports/item-movement/<id>')`.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight, Search, Package, History, ChevronLeft,
} from 'lucide-react';

import { useToast } from '../hooks/useToast.js';
import * as itemsAPI from '../api/itemsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Loading from '../components/UI/Loading.jsx';
import Pagination from '../components/UI/Pagination.jsx';

import { formatCurrency } from '../utils/formatters.js';

export default function ItemMovementIndexPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Debounce البحث
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // تحميل الأصناف
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await itemsAPI.listItems({
        page,
        limit,
        search: debouncedSearch || undefined,
        isActive: 'true',
      });
      setItems(result.items || []);
      setPagination(result.pagination || { page: 1, limit: 20, total: 0 });
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل تحميل الأصناف.');
    } finally {
      setLoading(false);
    }
  }, [page, limit, debouncedSearch, toast]);

  useEffect(() => { load(); }, [load]);

  const handlePick = (item) => {
    const targetId = item._id || item.id;
    if (!targetId) {
      toast.error('معرّف الصنف مفقود.');
      return;
    }
    navigate(`/reports/item-movement/${targetId}`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="p-2 rounded-md text-neutral-500 hover:bg-neutral-100"
          title="رجوع"
        >
          <ArrowRight size={20} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <History size={26} className="text-primary-700" />
            حركة صنف
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            اختر صنفاً لعرض حركاته (batch-level traceability)
          </p>
        </div>
      </div>

      {/* Search */}
      <Card>
        <div className="relative">
          <div className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
            <Search size={18} />
          </div>
          <input
            type="text"
            placeholder="ابحث بالاسم/الباركود/المصنّع..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-10 pl-3 py-2.5 rounded-md border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-200 text-sm"
          />
        </div>
      </Card>

      {/* Items List */}
      {loading ? (
        <Loading text="جاري تحميل الأصناف..." />
      ) : items.length === 0 ? (
        <Card>
          <div className="text-center py-12">
            <Package size={48} className="mx-auto text-neutral-300 mb-3" />
            <p className="text-neutral-700 font-bold">لا توجد أصناف مطابقة</p>
            <p className="text-sm text-neutral-500 mt-1">
              {debouncedSearch ? 'جرّب كلمة بحث أخرى.' : 'لا توجد أصناف نشطة.'}
            </p>
          </div>
        </Card>
      ) : (
        <Card noPadding>
          <div className="divide-y divide-neutral-100">
            {items.map((item) => {
              const targetId = item._id || item.id;
              return (
                <button
                  key={targetId}
                  type="button"
                  onClick={() => handlePick(item)}
                  className="w-full text-right px-4 py-3 hover:bg-primary-50 transition-colors flex items-center gap-3"
                >
                  <div className="w-10 h-10 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
                    <Package size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-neutral-900 truncate">
                      {item.tradeName || '—'}
                    </p>
                    <p className="text-xs text-neutral-500 truncate">
                      {item.scientificName || ''}
                      {item.manufacturer ? ` · ${item.manufacturer}` : ''}
                      {item.barcode ? ` · ${item.barcode}` : ''}
                    </p>
                  </div>
                  <div className="text-left flex-shrink-0">
                    <p className="text-xs text-neutral-500">السعر</p>
                    <p className="font-bold numeric text-sm">
                      {formatCurrency(item.units?.base?.price || 0, false)}
                    </p>
                  </div>
                  <ChevronLeft size={20} className="text-neutral-400 flex-shrink-0" />
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Pagination */}
      {pagination.total > limit && (
        <Pagination
          page={page}
          limit={limit}
          total={pagination.total}
          onPageChange={setPage}
          onLimitChange={(l) => { setLimit(l); setPage(1); }}
        />
      )}
    </div>
  );
}