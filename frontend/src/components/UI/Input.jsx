/**
 * @file Input.jsx
 * @description حقل إدخال موحد يدعم: label, error, help, icon, className, containerClassName.
 *
 * ✅ v10.24: دعم className (لأحجام مخصصة مثل text-lg py-3).
 * ✅ v10.25 (2026-11-24): دعم containerClassName (لتفادي تحذير React).
 *   - يُطبَّق على `<div>` الجذر (وليس `<input>`).
 *   - يحل: "React does not recognize the `containerClassName` prop on a DOM element"
 *     في FinanceReportsPage (w-40) وغيرها.
 */

import { forwardRef } from 'react';

const Input = forwardRef(function Input(
  {
    label,
    type = 'text',
    value,
    onChange,
    error,
    help,
    icon: Icon,
    className = '',
    containerClassName = '',
    disabled,
    required,
    placeholder,
    dir,
    ...rest
  },
  ref
) {
  return (
    <div className={containerClassName}>
      {label && (
        <label className="block mb-1.5 text-sm font-medium text-neutral-700">
          {label}
          {required && <span className="text-danger-600 mr-1">*</span>}
        </label>
      )}
      <div className="relative">
        {Icon && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
            <Icon size={16} className="text-neutral-400" />
          </div>
        )}
        <input
          ref={ref}
          type={type}
          value={value}
          onChange={onChange}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          dir={dir}
          className={`w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 transition-colors ${
            error
              ? 'border-danger-500 focus:ring-danger-200'
              : 'border-neutral-300 focus:ring-primary-200 focus:border-primary-500'
          } ${disabled ? 'bg-neutral-100 cursor-not-allowed' : 'bg-white'} ${
            Icon ? 'pr-10' : ''
          } ${className}`}
          {...rest}
        />
      </div>
      {error && <p className="mt-1 text-xs text-danger-600">{error}</p>}
      {help && !error && <p className="mt-1 text-xs text-neutral-500">{help}</p>}
    </div>
  );
});

export default Input;