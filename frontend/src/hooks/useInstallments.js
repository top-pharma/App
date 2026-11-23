/**
 * @file useInstallments.js
 * @description Hook لإدارة الأقساط المستحقة — #3.
 *
 * ✅ جديد (2026-11-23):
 * - يغلّف installmentsAPI.getAllDueInstallments + payInstallment.
 * - يدير state: items, loading, error, paying.
 * - يدير filters: status, salesRep, pharmacy, from, to.
 * - يعيد: fetchInstallments, pay, resetError, clearFilters.
 *
 * الاستخدام:
 *   const { items, loading, error, filters, fetchInstallments, pay } = useInstallments();
 *   useEffect(() => { fetchInstallments(); }, []);
 */

import { useCallback, useState } from 'react';
import * as installmentsAPI from '../api/installmentsAPI.js';
import { useToast } from './useToast.js';

const DEFAULT_FILTERS = {
  status: 'all',    // 'all' | 'pending' | 'overdue' | 'dueSoon'
  search: '',       // client-side search
  salesRep: '',
  pharmacy: '',
  from: '',
  to: '',
};

export function useInstallments() {
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 50, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);

  /**
   * جلب الأقساط.
   * @param {Object} [params] — تجاوز الفلاتر الحالية (اختياري)
   */
  const fetchInstallments = useCallback(async (params = {}) => {
    setLoading(true);
    setError(null);
    try {
      const merged = { ...filters, ...params };
      const result = await installmentsAPI.getAllDueInstallments({
        status: merged.status === 'all' ? undefined : merged.status,
        salesRep: merged.salesRep || undefined,
        pharmacy: merged.pharmacy || undefined,
        from: merged.from || undefined,
        to: merged.to || undefined,
        page: merged.page || 1,
        limit: merged.limit || 50,
      });
      setItems(result.items || []);
      setPagination(result.pagination || { page: 1, limit: 50, total: 0, totalPages: 1 });
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل الأقساط.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  /**
   * دفع قسط محدد.
   * @param {string} invoiceId
   * @param {number} installmentIndex
   * @param {Object} payload — { amount, paymentMethod, cashFundId, notes }
   * @returns {Promise<{ success: boolean, invoice?: object, error?: string }>}
   */
  const pay = useCallback(async (invoiceId, installmentIndex, payload) => {
    setPaying(true);
    try {
      const invoice = await installmentsAPI.payInstallment(invoiceId, installmentIndex, payload);
      toast.success('تم تسجيل الدفعة بنجاح.');
      // أعد جلب القائمة لتحديث الحالة
      await fetchInstallments();
      return { success: true, invoice };
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تسجيل الدفعة.';
      toast.error(msg);
      return { success: false, error: msg };
    } finally {
      setPaying(false);
    }
  }, [fetchInstallments, toast]);

  const resetError = useCallback(() => setError(null), []);

  const setFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  return {
    items,
    pagination,
    loading,
    paying,
    error,
    filters,
    fetchInstallments,
    pay,
    resetError,
    setFilter,
    clearFilters,
  };
}

export default useInstallments;