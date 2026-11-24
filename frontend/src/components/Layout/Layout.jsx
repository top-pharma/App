/**
 * @file Layout.jsx
 * @description الغلاف الرئيسي للتطبيق (Shell) — يربط Sidebar + Header + Outlet.
 *
 * ✅ v10.11 (2026-11-16):
 * - إضافة useIdleTimeout() — تسجيل خروج تلقائي بعد فترة خمول.
 *
 * ✅ v10.12 (2026-11-24):
 * - الشعار أصبح رابطاً → `/` (لوحة التحكم) — باستخدام `Link`.
 * - سهم الرجوع انتقل إلى **أقصى يسار** الهيدر (بعد البروفايل) — يعمل في جميع الصفحات.
 * - إزالة سهم الرجوع من اليمين (لتفادي التكرار).
 * - إضافة `title` + `aria-label` لسهم الرجوع (accessibility).
 * - تحسين ترتيب العناصر: [Menu] [Logo/Link] [Welcome] ... [Bell] [Profile] [Back].
 */

import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Menu, LogOut, User, X, Mail, Phone, Calendar, Shield, Copy, Check, ArrowRight, ChevronLeft,
} from 'lucide-react';
import NotificationBell from './NotificationBell.jsx';

import Sidebar from './Sidebar.jsx';
import Button from '../UI/Button.jsx';
import ToastContainer from '../UI/ToastContainer.jsx';
import Modal from '../UI/Modal.jsx';

import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import { useIdleTimeout } from '../../hooks/useIdleTimeout.js';

// ═══════════════════════════════════════════════
// 1. Header (الترويسة العلوية) — v10.12
// ═══════════════════════════════════════════════

function Header({ onMenuClick }) {
  const { user, userName, userRoleAr, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // ⚠️ B3: حالة Modal الملف الشخصي
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [copiedField, setCopiedField] = useState(null);

  // إغلاق القائمة عند النقر خارجها
  useEffect(() => {
    if (!isUserMenuOpen) return undefined;
    const handleClick = () => setIsUserMenuOpen(false);
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [isUserMenuOpen]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      toast.success('تم تسجيل الخروج.');
      navigate('/login', { replace: true });
    } catch {
      toast.error('فشل تسجيل الخروج.');
      setIsLoggingOut(false);
    }
  };

  // ⚠️ B3: نسخ قيمة للحافظة
  const handleCopy = async (label, value) => {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast.error('فشل النسخ إلى الحافظة');
    }
  };

  // الأحرف الأولى من الاسم (Avatar)
  const initials = userName
    ? userName.split(' ').map((w) => w.charAt(0)).slice(0, 2).join('').toUpperCase()
    : '؟';

  // ⚠️ B3: بيانات الملف الشخصي
  const profileRows = [
    { icon: Mail, label: 'البريد الإلكتروني', value: user?.email || '—' },
    { icon: Phone, label: 'الهاتف', value: user?.phone || '—' },
    { icon: Shield, label: 'الدور', value: userRoleAr || '—' },
    {
      icon: Calendar,
      label: 'آخر دخول',
      value: user?.lastLoginAt
        ? new Date(user.lastLoginAt).toLocaleString('en-GB')
        : '—',
    },
  ];

  // ✅ v10.12: سهم الرجوع — أقصى يسار (بعد البروفايل) — يعمل في جميع الصفحات
  const isDashboard = location.pathname === '/';
  const canGoBack = !isDashboard && window.history.length > 1;

  return (
    <>
      <header
        className="h-16 bg-white border-b border-neutral-200 flex items-center justify-between px-4 md:px-6 flex-shrink-0 sticky top-0 z-20 shadow-sm"
        role="banner"
      >
        {/* ─── اليمين: زر القائمة (mobile) + الشعار (رابط) + مرحباً ─── */}
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <button
            type="button"
            onClick={onMenuClick}
            className="lg:hidden p-2 rounded-md text-neutral-600 hover:bg-neutral-100 transition-colors flex-shrink-0"
            aria-label="فتح القائمة"
          >
            <Menu size={20} />
          </button>

          {/* ✅ v10.12: الشعار رابط → لوحة التحكم */}
          <Link
            to="/"
            className="flex items-center gap-2 min-w-0 rounded-md px-1 py-0.5 hover:bg-neutral-50 transition-colors"
            title="العودة إلى لوحة التحكم"
            aria-label="العودة إلى لوحة التحكم"
          >
            <img
              src="/logo.png"
              alt="شعار TOP PHARMA"
              className="w-9 h-9 object-contain flex-shrink-0"
              onError={(e) => {
                e.target.style.display = 'none';
              }}
            />
            <div className="hidden sm:block min-w-0">
              <p className="text-xs text-neutral-500">مرحباً بك في</p>
              <p className="text-sm font-bold text-neutral-900">نظام Pharma</p>
            </div>
          </Link>
        </div>

        {/* ─── اليسار: الإجراءات + سهم الرجوع (أقصى يسار) ─── */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <NotificationBell />

          {/* البروفايل */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsUserMenuOpen((prev) => !prev);
              }}
              className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-neutral-100 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-primary-800 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
                {initials}
              </div>
              <div className="hidden md:block text-right">
                <p className="text-sm font-medium text-neutral-900 leading-tight max-w-[120px] truncate">
                  {userName || user?.email || 'مستخدم'}
                </p>
                <p className="text-xs text-neutral-500 leading-tight">
                  {userRoleAr || user?.role}
                </p>
              </div>
            </button>

            {isUserMenuOpen && (
              <div
                className="absolute top-full left-0 mt-1 w-56 bg-white rounded-lg shadow-lg border border-neutral-200 py-1 z-30"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-2 border-b border-neutral-100">
                  <p className="text-sm font-bold text-neutral-900 truncate">
                    {userName || '—'}
                  </p>
                  <p className="text-xs text-neutral-500 truncate">{user?.email}</p>
                  <p className="text-xs text-primary-700 mt-1 font-medium">
                    {userRoleAr}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setIsProfileModalOpen(true);
                  }}
                  className="w-full text-right px-4 py-2 text-sm text-neutral-700 hover:bg-neutral-50 flex items-center gap-2"
                >
                  <User size={16} />
                  الملف الشخصي
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="w-full text-right px-4 py-2 text-sm text-danger-700 hover:bg-danger-50 flex items-center gap-2 disabled:opacity-50"
                >
                  <LogOut size={16} />
                  {isLoggingOut ? 'جارٍ الخروج...' : 'تسجيل الخروج'}
                </button>
              </div>
            )}
          </div>

          {/* ✅ v10.12: سهم الرجوع — أقصى يسار (بعد البروفايل) */}
          {canGoBack && (
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="p-2 rounded-md text-neutral-600 hover:bg-neutral-100 transition-colors flex-shrink-0"
              title="العودة إلى الصفحة السابقة"
              aria-label="العودة إلى الصفحة السابقة"
            >
              <ChevronLeft size={20} />
            </button>
          )}
        </div>
      </header>

      {/* ⚠️ B3: Modal الملف الشخصي */}
      <Modal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        title="الملف الشخصي"
        size="md"
        footer={
          <Button variant="ghost" onClick={() => setIsProfileModalOpen(false)}>
            إغلاق
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-4 pb-4 border-b border-neutral-200">
            <div className="w-16 h-16 rounded-full bg-primary-800 text-white flex items-center justify-center text-2xl font-bold flex-shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-lg font-bold text-neutral-900 truncate">
                {userName || '—'}
              </p>
              <p className="text-sm text-primary-700 font-medium">
                {userRoleAr || '—'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {profileRows.map(({ icon: Icon, label, value }) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3 p-3 bg-neutral-50 rounded-md"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon size={16} className="text-neutral-500 flex-shrink-0" />
                  <span className="text-sm text-neutral-600">{label}</span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="text-sm font-medium text-neutral-900 truncate max-w-[200px]"
                    dir="ltr"
                  >
                    {value}
                  </span>
                  {value && value !== '—' && (
                    <button
                      type="button"
                      onClick={() => handleCopy(label, value)}
                      className="p-1 rounded text-neutral-400 hover:text-primary-700 hover:bg-white transition-colors flex-shrink-0"
                      aria-label={`نسخ ${label}`}
                      title={`نسخ ${label}`}
                    >
                      {copiedField === label ? (
                        <Check size={14} className="text-success-600" />
                      ) : (
                        <Copy size={14} />
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </>
  );
}

// ═══════════════════════════════════════════════
// 2. Layout (الغلاف الرئيسي) — v10.12
// ═══════════════════════════════════════════════

function Layout() {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const location = useLocation();

  // ✅ v10.11 — تسجيل خروج تلقائي بعد فترة خمول
  useIdleTimeout();

  // إغلاق drawer عند تغيير المسار
  useEffect(() => {
    setIsMobileOpen(false);
  }, [location.pathname]);

  // منع تمرير الخلفية عند فتح drawer على mobile
  useEffect(() => {
    if (isMobileOpen) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
    return undefined;
  }, [isMobileOpen]);

  return (
    <div className="min-h-screen bg-neutral-50 flex" dir="rtl">
      {/* ─── Overlay (mobile فقط) ─── */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setIsMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ─── Sidebar ─── */}
      <aside
        className={`
          fixed top-0 right-0 z-40 h-screen w-64
          transition-transform duration-300 ease-in-out
          lg:static lg:translate-x-0 lg:z-0
          ${isMobileOpen ? 'translate-x-0' : 'translate-x-full'}
        `}
        aria-label="القائمة الجانبية"
      >
        <button
          type="button"
          onClick={() => setIsMobileOpen(false)}
          className="lg:hidden absolute top-3 left-3 p-1.5 rounded-md bg-white shadow-md text-neutral-700 hover:bg-neutral-100 z-50"
          aria-label="إغلاق القائمة"
        >
          <X size={18} />
        </button>
        <Sidebar />
      </aside>

      {/* ─── المحتوى الرئيسي ─── */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-screen lg:overflow-hidden">
        <Header onMenuClick={() => setIsMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto scrollbar-thin">
          <div className="p-4 md:p-6 max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>

      {/* ─── الإشعارات (Toast) ─── */}
      <ToastContainer />
    </div>
  );
}

export default Layout;