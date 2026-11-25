/**
 * @file InvoiceItemsTable.jsx
 * @description جدول بنود الفاتورة القابل للتعديل.
 */
import { Trash2, Package, AlertCircle, AlertTriangle } from 'lucide-react';
import { formatCurrency, formatDate } from '../../utils/formatters.js';

function InvoiceItemsTable({
  items,
  onChange,
  disabled = false,
  emptyMessage = 'لا توجد بنود بعد. اضغط "إضافة بند" للبدء.',
  showBatchWarning = true,
}) {
  const updateItem = (index, field, value) => {
    const newItems = [...items];
    const updated = { ...newItems[index] };

    if (field === 'quantity') {
      const val = value === '' ? 0 : parseFloat(value) || 0;
      updated[field] = Math.max(0, val);
    } else if (field === 'unitPrice') {
      updated[field] = value === '' ? 0 : parseFloat(value) || 0;
    } else {
      updated[field] = value;
    }

    if (field === 'quantity' || field === 'unitPrice') {
      const qty = field === 'quantity' ? updated[field] : (updated.quantity || 0);
      const price = field === 'unitPrice' ? updated[field] : (updated.unitPrice || 0);
      updated.total = Math.round(qty * price * 100) / 100;
    }

    newItems[index] = updated;
    onChange(newItems);
  };

  // ✅ دالة تغيير الوحدة (مرنة)
  const handleUnitChange = (index, newUnitType) => {
    const item = items[index];
    if (!item.units) return;
    const unitInfo = item.units[newUnitType];
    if (!unitInfo) return;

    const newItems = [...items];
    const updated = { ...newItems[index] };
    updated.unitType = newUnitType;
    updated.unit = unitInfo.name;
    updated.unitPrice = unitInfo.price || 0;
    updated.unitCost = unitInfo.cost || 0;

    const qty = updated.quantity || 0;
    updated.total = Math.round(qty * updated.unitPrice * 100) / 100;

    newItems[index] = updated;
    onChange(newItems);
  };

  const removeItem = (index) => {
    const newItems = items.filter((_, i) => i !== index);
    onChange(newItems);
  };

  const grandTotal = items.reduce((sum, item) => sum + (parseFloat(item.total) || 0), 0);
  const totalQuantity = items.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);
  const belowRecommendedCount = items.filter((it) => it.isBelowRecommended === true).length;

  if (!items || items.length === 0) {
    return (
      <div className="border-2 border-dashed border-neutral-300 rounded-lg p-12 text-center bg-neutral-50">
        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-neutral-100 text-neutral-400 flex items-center justify-center">
          <Package size={32} />
        </div>
        <p className="text-neutral-600">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="border border-neutral-200 rounded-lg overflow-hidden bg-white">
      {belowRecommendedCount > 0 && (
        <div className="bg-warning-50 border-b border-warning-200 px-3 py-2 flex items-center gap-2 text-xs text-warning-800">
          <AlertTriangle size={14} className="flex-shrink-0" />
          <span>
            <strong>{belowRecommendedCount}</strong> صف بأسعار أقل من الحد الموصى به — راجع السعر قبل الحفظ.
          </span>
        </div>
      )}

      <div className="overflow-x-auto">
        {/* ✅ إضافة min-w-[900px] لمنع الحقول من التداخل على الشاشات الصغيرة */}
        <table className="w-full text-sm min-w-[900px]">
          <thead className="bg-neutral-50 border-b border-neutral-200">
            <tr>
              <th className="px-3 py-3 text-center font-bold text-neutral-700 w-10">#</th>
              <th className="px-3 py-3 text-right font-bold text-neutral-700 min-w-[200px]">الصنف</th>
              <th className="px-3 py-3 text-center font-bold text-neutral-700 w-32">الدفعة</th>
              <th className="px-3 py-3 text-center font-bold text-neutral-700 w-28">الصلاحية</th>
              <th className="px-3 py-3 text-center font-bold text-neutral-700 w-24">الكمية</th>
              <th className="px-3 py-3 text-center font-bold text-neutral-700 w-28">الوحدة</th>
              <th className="px-3 py-3 text-center font-bold text-neutral-700 w-28">السعر</th>
              <th className="px-3 py-3 text-center font-bold text-neutral-700 w-32">الإجمالي</th>
              <th className="px-3 py-3 text-center w-12" />
            </tr>
          </thead>

          <tbody className="divide-y divide-neutral-100">
            {items.map((item, index) => {
              const itemName = item.itemName || item.item?.tradeName || '—';
              const scientificName = item.item?.scientificName || '';
              const hasBatch = Boolean(item.batch);
              const isExpired = item.expiry && new Date(item.expiry) < new Date();
              const unit = item.unit || item.item?.units?.base?.name || 'وحدة';
              const isBelow = item.isBelowRecommended === true;

              // ✅ عرض اسم الدفعة الحقيقي أو "تلقائي (FEFO)" بدلاً من FEFO-AUTO
              const displayBatch = item.displayBatch
                || (item.batch === 'FEFO-AUTO' ? 'تلقائي (FEFO)' : item.batch);
              return (
                <tr
                  key={`${index}-${item.item?._id || item.item}-${item.batch || 'auto'}`}
                  className={`hover:bg-neutral-50/50 ${isBelow ? 'bg-warning-50/40' : ''}`}
                >
                  <td className="px-3 py-2 text-center align-middle text-neutral-500 numeric">{index + 1}</td>

                  <td className="px-3 py-2 align-middle">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-neutral-900">{itemName}</p>
                      {isBelow && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-warning-200 text-warning-900 border border-warning-300"
                          title={item.overrideReason || 'السعر أقل من الحد الموصى به'}
                        >
                          <AlertTriangle size={10} />
                          سعر أقل من الحد
                        </span>
                      )}
                    </div>
                    {scientificName && <p className="text-xs text-neutral-500">{scientificName}</p>}
                  </td>

                  <td className="px-3 py-2 text-center align-middle">
                    {hasBatch ? (
                      <span className="inline-block font-mono text-[11px] px-2 py-1 bg-neutral-100 rounded leading-tight" title={item.batch}>
                        {displayBatch}
                      </span>
                    ) : showBatchWarning ? (
                      <span className="inline-flex items-center gap-1 text-xs text-warning-700 font-medium" title="سيُختار تلقائياً بـ FEFO">
                        <AlertCircle size={12} />تلقائي
                      </span>
                    ) : (
                      <span className="text-xs text-neutral-400">—</span>
                    )}
                  </td>

                  <td className="px-3 py-2 text-center align-middle text-xs">
                    {item.expiry ? (
                      <span className={isExpired ? 'text-danger-700 font-bold' : 'text-neutral-700'}>
                        {formatDate(item.expiry)}
                      </span>
                    ) : (
                      <span className="text-neutral-400">—</span>
                    )}
                  </td>

                  <td className="px-2 py-2 align-middle text-center">
                    <input
                      type="number"
                      value={item.quantity || ''}
                      onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                      disabled={disabled}
                      min="0.01"
                      step="any"
                      className="w-20 mx-auto block px-2 py-1.5 text-center rounded border border-neutral-300 text-sm numeric focus:outline-none focus:ring-2 focus:ring-primary-200 disabled:bg-neutral-100"
                    />
                  </td>

                  {/* ✅ حقل الوحدة المرن */}
                  <td className="px-2 py-2 align-middle text-center">
                    {item.units && Object.keys(item.units).length > 0 ? (
                      <select
                        value={item.unitType || 'base'}
                        onChange={(e) => handleUnitChange(index, e.target.value)}
                        disabled={disabled}
                        className="w-24 mx-auto block px-1 py-1.5 text-xs rounded border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-200 disabled:bg-neutral-100"
                      >
                        {item.units.base?.name && <option value="base">{item.units.base.name}</option>}
                        {item.units.packaging?.name && <option value="packaging">{item.units.packaging.name}</option>}
                        {item.units.smallest?.name && <option value="smallest">{item.units.smallest.name}</option>}
                      </select>
                    ) : (
                      <span className="text-xs text-neutral-700 font-medium">{unit}</span>
                    )}
                  </td>

                  <td className="px-2 py-2 align-middle text-center">
                    <input
                      type="number"
                      value={item.unitPrice || ''}
                      onChange={(e) => updateItem(index, 'unitPrice', e.target.value)}
                      disabled={disabled}
                      min="0"
                      step="any"
                      className={`w-24 mx-auto block px-2 py-1.5 text-left rounded border text-sm numeric focus:outline-none focus:ring-2 disabled:bg-neutral-100 ${isBelow
                          ? 'border-warning-400 bg-warning-50 focus:ring-warning-200'
                          : 'border-neutral-300 focus:ring-primary-200'
                        }`}
                    />
                  </td>

                  <td className="px-3 py-2 align-middle text-center numeric font-bold text-neutral-900">
                    {formatCurrency(item.total || 0, false)}
                  </td>

                  <td className="px-3 py-2 align-middle text-center">
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      disabled={disabled}
                      className="p-1.5 rounded text-danger-600 hover:bg-danger-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      aria-label="حذف البند"
                      title="حذف البند"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot className="bg-neutral-50 border-t-2 border-neutral-300">
            <tr>
              <td colSpan={4} className="px-3 py-3 text-left text-sm text-neutral-600">
                إجمالي البنود: <strong className="numeric">{items.length}</strong>
                {' '}&middot;{' '}
                إجمالي الكمية: <strong className="numeric">{totalQuantity}</strong>
                {belowRecommendedCount > 0 && (
                  <span className="mr-2 text-warning-700 font-medium">
                    &middot; {belowRecommendedCount} سعر أقل من الحد
                  </span>
                )}
              </td>
              <td colSpan={5} className="px-3 py-3 text-left">
                <span className="text-sm text-neutral-600 ml-2">المجموع الفرعي:</span>
                <span className="text-lg font-bold numeric text-primary-800">{formatCurrency(grandTotal)}</span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export default InvoiceItemsTable;