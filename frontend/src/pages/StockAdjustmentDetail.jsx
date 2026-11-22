/**
 * @file StockAdjustmentDetail.jsx
 * @description تفاصيل مستند ضبط المخزون — #2.
 *
 * ✅ جديد (2026-11-19).
 *
 * المسار: /inventory/stock-adjustments/:id
 * - عرض البنود + الفروقات + الأثر المالي
 * - اعتماد (كـ accountant) → يطبّق على Stock + قيد محاسبي
 * - رفض (كـ accountant)
 * - إلغاء (كـ creator)
 * - طباعة
 */

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, XCircle, Printer, AlertCircle, FileText,
  TrendingUp, TrendingDown, Package, Clock, Ban, RefreshCw,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import * as stockAdjustmentsAPI from '../api/stockAdjustmentsAPI.js';

import Card from '../components/UI/Card.jsx';
import Button from '../components/UI/Button.jsx';
import Loading from '../components/UI/Loading.jsx';
import Modal from '../components/UI/Modal.jsx';
import StockAdjustmentPrint from '../components/Inventory/StockAdjustmentPrint.jsx';

import { formatCurrency, formatDate, formatNumber } from '../utils/formatters.js';

const TYPE_LABELS = {
  stocktake: 'جرد',
  damage: 'تلف',
  theft: 'سرقة',
  expiry: 'انتهاء صلاحية',
  data_entry_error: 'خطأ إدخال',
  other: 'أخرى',
};

const STATUS_LABELS = {
  draft: { label: 'مسودة', color: 'bg-neutral-200 text-neutral-700' },
  pending_approval: { label: 'معلّق للاعتماد', color: 'bg-warning-100 text-warning-800' },
  approved: { label: 'معتمد', color: 'bg-success-100 text-success-800' },
  rejected: { label: 'مرفوض', color: 'bg-danger-100 text-danger-800' },
  cancelled: { label: 'ملغى', color: 'bg-neutral-200 text-neutral-700' },
};

export default function StockAdjustmentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { isAdmin, isAccountant, isStorekeeper } = useAuth();

  const [adjustment, setAdjustment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [processing, setProcessing] = useState(false);

  const [printOpen, setPrintOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await stockAdjustmentsAPI.getAdjustment(id);
      setAdjustment(data);
    } catch (err) {
      setError(err?.error?.message || err?.message || 'فشل تحميل المستند.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleSubmit = async () => {
    setProcessing(true);
    try {
      await stockAdjustmentsAPI.submitAdjustment(id);
      toast.success('تم إرسال المستند للاعتماد.');
      load();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الإرسال.');
    } finally {
      setProcessing(false);
    }
  };

  const handleApprove = async () => {
    setProcessing(true);
    try {
      await stockAdjustmentsAPI.approveAdjustment(id);
      toast.success('تم اعتماد المستند وتطبيقه على المخزون.');
      load();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الاعتماد.');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) { toast.error('سبب الرفض مطلوب.'); return; }
    setProcessing(true);
    try {
      await stockAdjustmentsAPI.rejectAdjustment(id, { rejectionReason: rejectReason });
      toast.success('تم رفض المستند.');
      setRejectModalOpen(false);
      setRejectReason('');
      load();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الرفض.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelReason.trim()) { toast.error('سبب الإلغاء مطلوب.'); return; }
    setProcessing(true);
    try {
      await stockAdjustmentsAPI.cancelAdjustment(id, { cancelReason });
      toast.success('تم إلغاء المستند.');
      setCancelModalOpen(false);
      setCancelReason('');
      load();
    } catch (err) {
      toast.error(err?.error?.message || err?.message || 'فشل الإلغاء.');
    } finally {
      setProcessing(false);
    }
  };

  if (loading) return <Loading text="جاري تحميل المستند..." />;

  if (error || !adjustment) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" icon={ArrowRight} onClick={() => navigate('/inventory/stock-adjustments')}>عودة</Button>
        <Card>
          <div className="text-center py-8">
            <AlertCircle size={48} className="text-danger-500 mx-auto mb-3" />
            <p className="text-danger-700 mb-3">{error || 'المستند غير موجود'}</p>
            <Button variant="primary" icon={RefreshCw} onClick={load}>إعادة المحاولة</Button>
          </div>
        </Card>
      </div>
    );
  }

  const statusInfo = STATUS_LABELS[adjustment.status] || STATUS_LABELS.draft;
  const canSubmit = adjustment.status === 'draft' && (isAdmin || isStorekeeper);
  const canApprove = adjustment.status === 'pending_approval' && (isAdmin || isAccountant);
  const canReject = adjustment.status === 'pending_approval' && (isAdmin || isAccountant);
  const canCancel = ['draft', 'pending_approval'].includes(adjustment.status) && (isAdmin || isStorekeeper);
  const canPrint = adjustment.status === 'approved';

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Button variant="ghost" size="sm" icon={ArrowRight} onClick={() => navigate('/inventory/stock-adjustments')}>
            عودة
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 flex items-center gap-2">
              <FileText size={24} className="text-primary-700" />
              {adjustment.adjustmentNumber}
            </h1>
            <p className="text-sm text-neutral-500 mt-1">{formatDate(adjustment.createdAt)}</p>
          </div>
          <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-bold ${statusInfo.color}`}>
            {statusInfo.label}
          </span>
        </div>

        <div className="flex gap-2 flex-wrap">
          {canPrint && <Button variant="outline" icon={Printer} onClick={() => setPrintOpen(true)}>طباعة</Button>}
          {canSubmit && <Button variant="primary" icon={FileText} onClick={handleSubmit} loading={processing}>إرسال للاعتماد</Button>}
          {canApprove && <Button variant="success" icon={CheckCircle2} onClick={handleApprove} loading={processing}>اعتماد وتطبيق</Button>}
          {canReject && <Button variant="danger" icon={XCircle} onClick={() => setRejectModalOpen(true)}>رفض</Button>}
          {canCancel && <Button variant="ghost" icon={Ban} onClick={() => setCancelModalOpen(true)}>إلغاء</Button>}
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded bg-primary-50 text-primary-700 flex items-center justify-center"><Package size={20} /></div>
            <div>
              <p className="text-xs text-neutral-500">البنود</p>
              <p className="text-xl font-bold numeric">{formatNumber(adjustment.itemsCount)}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded bg-success-50 text-success-700 flex items-center justify-center"><TrendingUp size={20} /></div>
            <div>
              <p className="text-xs text-neutral-500">زيادة</p>
              <p className="text-xl font-bold numeric text-success-700">{formatNumber(adjustment.totalIncrease)}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded bg-danger-50 text-danger-700 flex items-center justify-center"><TrendingDown size={20} /></div>
            <div>
              <p className="text-xs text-neutral-500">نقصان</p>
              <p className="text-xl font-bold numeric text-danger-700">{formatNumber(adjustment.totalDecrease)}</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded flex items-center justify-center ${adjustment.costImpact >= 0 ? 'bg-success-50 text-success-700' : 'bg-danger-50 text-danger-700'}`}>
              <FileText size={20} />
            </div>
            <div>
              <p className="text-xs text-neutral-500">الأثر المالي</p>
              <p className={`text-xl font-bold numeric ${adjustment.costImpact >= 0 ? 'text-success-700' : 'text-danger-700'}`}>
                {formatCurrency(adjustment.costImpact)}
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Info */}
      <Card>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div>
            <p className="text-neutral-500 text-xs">المخزن</p>
            <p className="font-medium">{adjustment.warehouse?.name || '—'}</p>
          </div>
          <div>
            <p className="text-neutral-500 text-xs">النوع</p>
            <p className="font-medium">{TYPE_LABELS[adjustment.adjustmentType] || adjustment.adjustmentType}</p>
          </div>
          <div>
            <p className="text-neutral-500 text-xs">السبب</p>
            <p className="font-medium">{adjustment.reason || '—'}</p>
          </div>
        </div>
      </Card>

      {/* Items */}
      <Card title="البنود" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 border-b">
              <tr>
                <th className="px-3 py-2 text-center text-xs font-bold w-10">#</th>
                <th className="px-3 py-2 text-right text-xs font-bold">الصنف</th>
                <th className="px-3 py-2 text-center text-xs font-bold">الدفعة</th>
                <th className="px-3 py-2 text-center text-xs font-bold">قبل</th>
                <th className="px-3 py-2 text-center text-xs font-bold">بعد</th>
                <th className="px-3 py-2 text-center text-xs font-bold">الفرق</th>
                <th className="px-3 py-2 text-left text-xs font-bold">التكلفة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(adjustment.items || []).map((it, idx) => (
                <tr key={idx} className={it.difference < 0 ? 'bg-danger-50/30' : it.difference > 0 ? 'bg-success-50/30' : ''}>
                  <td className="px-3 py-2 text-center text-xs">{idx + 1}</td>
                  <td className="px-3 py-2 text-xs">
                    <p className="font-medium">{it.item?.tradeName || '—'}</p>
                    <p className="text-[10px] text-neutral-500">{it.item?.scientificName || ''}</p>
                  </td>
                  <td className="px-3 py-2 text-center text-xs font-mono">{it.batch}</td>
                  <td className="px-3 py-2 text-center text-xs numeric">{formatNumber(it.quantityBefore)}</td>
                  <td className="px-3 py-2 text-center text-xs numeric">{formatNumber(it.quantityAfter)}</td>
                  <td className={`px-3 py-2 text-center text-xs numeric font-bold ${it.difference > 0 ? 'text-success-700' : 'text-danger-700'}`}>
                    {it.difference > 0 ? '+' : ''}{formatNumber(it.difference)}
                  </td>
                  <td className="px-3 py-2 text-left text-xs numeric">{formatCurrency(it.unitCost, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Approval info */}
      {adjustment.approvedBy && (
        <div className="bg-success-50 border border-success-200 rounded p-3 text-sm text-success-900">
          <CheckCircle2 size={16} className="inline ml-1" />
          اعتمد بواسطة: <strong>{adjustment.approvedBy?.name || '—'}</strong> — {formatDate(adjustment.approvedAt)}
        </div>
      )}
      {adjustment.rejectedBy && (
        <div className="bg-danger-50 border border-danger-200 rounded p-3 text-sm text-danger-900">
          <XCircle size={16} className="inline ml-1" />
          رُفض بواسطة: <strong>{adjustment.rejectedBy?.name || '—'}</strong> — {adjustment.rejectionReason}
        </div>
      )}

      {/* Print Modal */}
      {printOpen && (
        <StockAdjustmentPrint
          adjustment={adjustment}
          company={{
            name: 'شركة توب فارما التجارية لتوزيع الأدوية',
            subtitle: 'أدوية - مستلزمات طبية - كوزمتك',
            phone: '+249 123 456 789',
            email: 'info@toppharma.sd',
            address: 'الخرطوم - السودان',
            logoUrl: '/logo.png',
          }}
          onClose={() => setPrintOpen(false)}
        />
      )}

      {/* Reject Modal */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => { setRejectModalOpen(false); setRejectReason(''); }}
        title="رفض مستند الضبط"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setRejectModalOpen(false); setRejectReason(''); }}>رجوع</Button>
            <Button variant="danger" onClick={handleReject} loading={processing} disabled={!rejectReason.trim()}>تأكيد الرفض</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="bg-danger-50 border border-danger-200 rounded p-3 text-sm text-danger-800">
            <AlertCircle size={16} className="inline ml-1" />
            لن يُطبَّق المستند على المخزون بعد الرفض.
          </div>
          <div>
            <label className="block mb-1 text-sm font-medium">سبب الرفض *</label>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
              maxLength={500}
            />
          </div>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        isOpen={cancelModalOpen}
        onClose={() => { setCancelModalOpen(false); setCancelReason(''); }}
        title="إلغاء مستند الضبط"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setCancelModalOpen(false); setCancelReason(''); }}>رجوع</Button>
            <Button variant="danger" onClick={handleCancel} loading={processing} disabled={!cancelReason.trim()}>تأكيد الإلغاء</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block mb-1 text-sm font-medium">سبب الإلغاء *</label>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded border border-neutral-300 text-sm"
              maxLength={500}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}