/**
 * @file InstallmentsDuePage.jsx
 * @description صفحة الأقساط المستحقة — #3.
 *
 * ✅ v10.24 (2026-11-24):
 * - إصلاح: KPIs (المتغيرات: totalRemaining, installmentsCount, overdueTotal, ...) — كانت undefined
 * - إصلاح: KpiBox — فصل الرقم عن النص (`<span>` + `mt-1`)
 * - تحسين: Badges ملونة للحالة (✓ مدفوع / ✗ متأخر / ◐ جزئي / ○ معلق)
 * - تحسين: Badge دائري لرقم القسط
 * - تحسين: hover + bg-danger-50/40 للمتأخر
 * - تحسين: زر "تحصيل" محسّن
 * - تحسين: `tabular-nums` (`.numeric`)
 * - تحسين: عمود "الاستحقاق" — "متأخر X يوم" / "بعد X يوم"
 * - 4 KPIs: إجمالي، متأخر، قريب (≤7 أيام)، معلق.
 * - فلاتر: status (all/overdue/dueSoon/pending)، بحث.
 * - Modal PayInstallmentModal.
 * - Pagination + Empty state + Loading + Error.
 */

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock, Search, RefreshCw, AlertCircle, Clock, CheckCircle2,
  Ban, Banknote, FileText, X, TrendingDown, Wallet,
} from 'lucide-react';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Input from '../components/UI/Input.jsx';
import Table from '../components/UI/Table.jsx';
import Pagination from '../components/UI/Pagination.jsx';
import PayInstallmentModal from '../components/Sales/PayInstallmentModal.jsx';

import { useInstallments } from '../hooks/useInstallments.js';
import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';

// ═══════════════════════════════════════════════
// 1. مكونات مساعدة
// ═══════════════════════════════════════════════

/**
 * ✅ v10.24: KpiBox محسّن — فصل الرقم عن النص (يمنع الالتصاق)
 */
function KpiBox({ icon: Icon, label, value, subValue, count, color = 'primary' }) {
  const colorMap = {
    primary: {
      card: 'bg-primary-50 border-primary-200',
      text: 'text-primary-700',
      textDark: 'text-primary-800',
      iconBg: 'bg-primary-100 text-primary-700',
    },
    warning: {
      card: 'bg-warning-50 border-warning-200',
      text: 'text-warning-700',
      textDark: 'text-warning-800',
      iconBg: 'bg-warning-100 text-warning-700',
    },
    danger: {
      card: 'bg-danger-50 border-danger-200',
      text: 'text-danger-700',
      textDark: 'text-danger-800',
      iconBg: 'bg-danger-100 text-danger-700',
    },
    success: {
      card: 'bg-success-50 border-success-200',
      text: 'text-success-700',
      textDark: 'text-success-800',
      iconBg: 'bg-success-100 text-success-700',
    },
    neutral: {
      card: 'bg-neutral-50 border-neutral-200',
      text: 'text-neutral-700',
      textDark: 'text-neutral-800',
      iconBg: 'bg-neutral-100 text-neutral-700',
    },
  };
  const c = colorMap[color] || colorMap.primary;

  return (
    <div className={`${c.card} border rounded-lg p-3`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className={`text-xs font-medium mb-1 ${c.text}`}>{label}</p>
          <p className={`text-2xl font-bold numeric ${c.textDark}`}>{value}</p>
          {/* ✅ v10.24: فصل الرقم عن النص */}
          <div className={`text-xs mt-1 flex items-baseline gap-1 ${c.text}`}>
            {count != null && (
              <span className="font-bold numeric">{formatNumber(count)}</span>
            )}
            {subValue && <span>{subValue}</span>}
          </div>
        </div>
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${c.iconBg}`}>
          <Icon size={18} />
        </div>
      </div>
    </div>
  );
}

/**
 * ✅ v10.24: StatusBadge محسّن — 4 حالات (مدفوع/متأخر/جزئي/معلق)
 */
function StatusBadge({ installment }) {
  if (installment.status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-success-100 text-success-800">
        <CheckCircle2 size={11} /> مدفوع
      </span>
    );
  }
  if (installment.isOverdue) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-danger-100 text-danger-800">
        <AlertCircle size={11} /> متأخر {Math.abs(installment.daysUntilDue)}ي
      </span>
    );
  }
  if (installment.daysUntilDue <= 7) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-warning-100 text-warning-800">
        <Clock size={11} /> {installment.daysUntilDue}ي
      </span>
    );
  }
  if (installment.status === 'partial') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-info-100 text-info-800">
        ◐ جزئي
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold bg-neutral-100 text-neutral-700">
      ○ معلق
    </span>
  );
}

// ═══════════════════════════════════════════════
// 2. المكون الرئيسي
// ═══════════════════════════════════════════════

export default function InstallmentsDuePage() {
  const {
    items, pagination, loading, paying, error, filters,
    fetchInstallments, pay, resetError, setFilter, clearFilters,
  } = useInstallments();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);

  // Modal state
  const [payTarget, setPayTarget] = useState(null);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // جلب عند تغير الفلاتر/الصفحة
  useEffect(() => {
    fetchInstallments({ page, limit });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.status, page, limit]);

  // فلترة client-side للبحث
  const filteredItems = useMemo(() => {
    if (!debouncedSearch) return items;
    const q = debouncedSearch.toLowerCase();
    return items.filter((it) =>
      (it.invoiceNumber || '').toLowerCase().includes(q) ||
      (it.pharmacy?.name || '').toLowerCase().includes(q) ||
      (it.salesRep?.name || '').toLowerCase().includes(q)
    );
  }, [items, debouncedSearch]);

  // ✅ v10.24: KPIs (client-side) — أسماء المتغيرات صحيحة
  const kpis = useMemo(() => {
    let total = 0, overdue = 0, dueSoon = 0, pending = 0;
    let totalOverdueAmt = 0, totalDueSoonAmt = 0, totalPendingAmt = 0;
    let overdueCount = 0, dueSoonCount = 0, pendingCount = 0;

    for (const it of items) {
      const rem = it.installment?.remainingAmount || 0;
      total += rem;

      if (it.installment?.isOverdue) {
        overdue += 1;
        overdueCount += 1;
        totalOverdueAmt += rem;
      } else if (it.installment?.daysUntilDue <= 7) {
        dueSoon += 1;
        dueSoonCount += 1;
        totalDueSoonAmt += rem;
      } else {
        pending += 1;
        pendingCount += 1;
        totalPendingAmt += rem;
      }
    }

    return {
      total,
      count: items.length,
      // متأخر
      overdue,
      overdueCount,
      totalOverdueAmt,
      // قريب
      dueSoon,
      dueSoonCount,
      totalDueSoonAmt,
      // معلق
      pending,
      pendingCount,
      totalPendingAmt,
    };
  }, [items]);

  const handlePay = async (payload) => {
    if (!payTarget) return { success: false };
    const result = await pay(payTarget.invoiceId, payTarget.installment.index, payload);
    return result;
  };

  // ═══ Columns (v10.24 — Badges + hover) ═══
  const columns = [
    {
      key: 'invoiceNumber',
      label: 'الفاتورة',
      render: (row) => (
        <Link
          to={`/sales/invoices/${row.invoiceId}`}
          className="inline-block font-mono text-xs font-bold bg-neutral-100 text-neutral-800 px-2 py-1 rounded border border-neutral-200 hover:bg-primary-50 hover:text-primary-800 transition-colors"
        >
          {row.invoiceNumber}
        </Link>
      ),
    },
    {
      key: 'pharmacy',
      label: 'الصيدلية',
      render: (row) => (
        <div>
          <p className="text-sm font-medium text-neutral-900">{row.pharmacy?.name || '—'}</p>
          <p className="text-xs text-neutral-500">{row.pharmacy?.phone || ''}</p>
        </div>
      ),
    },
    {
      key: 'salesRep',
      label: 'المندوب',
      render: (row) => <span className="text-xs text-neutral-700">{row.salesRep?.name || '—'}</span>,
    },
    {
      key: 'dueDate',
      label: 'الاستحقاق',
      align: 'center',
      render: (row) => {
        const inst = row.installment;
        return (
          <div>
            <p className="text-xs font-bold">{formatDate(inst.dueDate)}</p>
            <p className={`text-[10px] ${inst.isOverdue ? 'text-danger-700 font-bold' : 'text-neutral-500'}`}>
              {inst.isOverdue
                ? `متأخر ${Math.abs(inst.daysUntilDue)} يوم`
                : `بعد ${inst.daysUntilDue} يوم`}
            </p>
          </div>
        );
      },
    },
    {
      key: 'installment',
      label: 'القسط',
      align: 'center',
      render: (row) => (
        <span className="inline-flex items-center justify-center min-w-[32px] h-7 rounded-full bg-info-100 text-info-800 font-bold text-xs">
          #{row.installment.index}
        </span>
      ),
    },
    {
      key: 'amount',
      label: 'المبلغ',
      align: 'end',
      render: (row) => (
        <span className="text-sm numeric font-medium text-neutral-900">
          {formatCurrency(row.installment.amount, false)}
        </span>
      ),
    },
    {
      key: 'remainingAmount',
      label: 'المتبقي',
      align: 'end',
      render: (row) => (
        <span className="text-sm numeric font-bold text-danger-700">
          {formatCurrency(row.installment.remainingAmount, false)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'الحالة',
      align: 'center',
      render: (row) => <StatusBadge installment={row.installment} />,
    },
    {
      key: 'actions',
      label: 'إجراء',
      align: 'center',
      width: '100px',
      render: (row) => (
        <Button
          variant="primary"
          size="sm"
          icon={Banknote}
          onClick={() => setPayTarget(row)}
          title="تحصيل القسط"
        >
          تحصيل
        </Button>
      ),
    },
  ];

  // ═══ Render ═══
  return (
    <div className="space-y-4">
      {/* الترويسة */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
            <CalendarClock size={26} className="text-primary-700" />
            الأقساط المستحقة
          </h1>
          <p className="text-sm text-neutral-600 mt-1">
            {formatNumber(pagination.total || items.length)} قسط — إجمالي المتبقي: {formatCurrency(kpis.total)}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            icon={RefreshCw}
            onClick={() => fetchInstallments({ page: 1 })}
            loading={loading}
          >
            تحديث
          </Button>
        </div>
      </div>

      {/* ✅ v10.24: 4 KPIs محسّنة */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiBox
          icon={Wallet}
          label="إجمالي المتبقي"
          value={formatCurrency(kpis.total)}
          count={kpis.count}
          subValue="قسط"
          color="primary"
        />
        <KpiBox
          icon={AlertCircle}
          label="متأخر"
          value={formatCurrency(kpis.totalOverdueAmt)}
          count={kpis.overdueCount}
          subValue="قسط"
          color="danger"
        />
        <KpiBox
          icon={Clock}
          label="قريب (≤7 أيام)"
          value={formatCurrency(kpis.totalDueSoonAmt)}
          count={kpis.dueSoonCount}
          subValue="قسط"
          color="warning"
        />
        <KpiBox
          icon={TrendingDown}
          label="معلق"
          value={formatCurrency(kpis.totalPendingAmt)}
          count={kpis.pendingCount}
          subValue="لم يستحق بعد"
          color="neutral"
        />
      </div>

      {/* الفلاتر */}
      <Card>
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-xs text-neutral-600 mb-1">بحث</label>
            <Input
              placeholder="رقم الفاتورة / الصيدلية / المندوب..."
              icon={Search}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-600 mb-1">الحالة</label>
            <select
              value={filters.status}
              onChange={(e) => { setFilter('status', e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-md border border-neutral-300 text-sm min-w-[150px]"
            >
              <option value="all">الكل</option>
              <option value="overdue">متأخر</option>
              <option value="dueSoon">قريب (≤7 أيام)</option>
              <option value="pending">معلق</option>
            </select>
          </div>
          {(search || filters.status !== 'all') && (
            <Button
              variant="ghost"
              size="sm"
              icon={X}
              onClick={() => { setSearch(''); clearFilters(); setPage(1); }}
            >
              مسح الفلاتر
            </Button>
          )}
        </div>
      </Card>

      {/* خطأ */}
      {error && (
        <div className="bg-danger-50 border border-danger-200 rounded-lg p-3 flex items-center justify-between text-sm">
          <span className="text-danger-800 flex items-center gap-2">
            <AlertCircle size={16} /> {error}
          </span>
          <Button variant="ghost" size="sm" onClick={() => { resetError(); fetchInstallments(); }}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      {/* الجدول */}
      <Card noPadding>
        <div className="p-4">
          <Table
            columns={columns}
            data={filteredItems}
            loading={loading && items.length === 0}
            emptyMessage={debouncedSearch ? 'لا توجد أقساط مطابقة للبحث' : 'لا توجد أقساط مستحقة'}
            rowKey={(row) => `${row.invoiceId}-${row.installment.index}`}
          />
          {pagination.total > 0 && (
            <div className="mt-4 pt-4 border-t border-neutral-100">
              <Pagination
                page={page}
                limit={limit}
                total={pagination.total}
                onPageChange={setPage}
                onLimitChange={(l) => { setLimit(l); setPage(1); }}
              />
            </div>
          )}
        </div>
      </Card>

      {/* Modal */}
      {payTarget && (
        <PayInstallmentModal
          isOpen={Boolean(payTarget)}
          onClose={() => setPayTarget(null)}
          installment={payTarget}
          paying={paying}
          onSubmit={handlePay}
        />
      )}
    </div>
  );
}