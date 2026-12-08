/**
 * @file AppRoutes.jsx
 * @description تعريف مسارات التطبيق — Phase 1 → Phase 5 + تفاصيل.
 *
 * ✅ v11.4 (2026-12-08):
 * - حصر الطباعة في: الفاتورة (طويلة) + إيصال الاستلام.
 * - إزالة /print/supplier-return و /print/customer-return (المرتجعات).
 * - قائمة الأسعار تُطبع من داخل صفحتها (handlePrint).
 */

import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import Layout from '../components/Layout/Layout.jsx';
import Loading from '../components/UI/Loading.jsx';
import ProtectedRoute, { PublicRoute } from './ProtectedRoute.jsx';
import { useAuth } from '../hooks/useAuth.js';

// Phase 0 — Auth
const Login = lazy(() => import('../pages/Login.jsx'));
const ForgotPassword = lazy(() => import('../pages/ForgotPassword.jsx'));
const ResetPassword = lazy(() => import('../pages/ResetPassword.jsx'));
const NotFound = lazy(() => import('../pages/NotFound.jsx'));

// Dashboard
const Dashboard = lazy(() => import('../pages/Dashboard.jsx'));

// Phase 1 — Inventory
const Inventory = lazy(() => import('../pages/Inventory.jsx'));
const Categories = lazy(() => import('../pages/Categories.jsx'));
const Warehouses = lazy(() => import('../pages/Warehouses.jsx'));
const Items = lazy(() => import('../pages/Items.jsx'));
const ItemDetailPage = lazy(() => import('../pages/Items/ItemDetailPage.jsx'));
const Suppliers = lazy(() => import('../pages/Suppliers.jsx'));
const SupplierDetailPage = lazy(() => import('../pages/Suppliers/SupplierDetailPage.jsx'));
const Customers = lazy(() => import('../pages/Customers.jsx'));
const CustomerDetailPage = lazy(() => import('../pages/Customers/CustomerDetailPage.jsx'));
const Stock = lazy(() => import('../pages/Stock.jsx'));
const StocktakePage = lazy(() => import('../pages/StocktakePage.jsx'));
const StockAdjustmentsPage = lazy(() => import('../pages/StockAdjustments.jsx'));
const StockAdjustmentDetail = lazy(() => import('../pages/StockAdjustmentDetail.jsx'));

// Phase 2 — Sales
const Sales = lazy(() => import('../pages/Sales.jsx'));
const Invoices = lazy(() => import('../pages/Invoices.jsx'));
const InvoiceDetail = lazy(() => import('../pages/InvoiceDetail.jsx'));
const InstallmentsDuePage = lazy(() => import('../pages/InstallmentsDuePage.jsx'));
const CustomerReturns = lazy(() => import('../pages/CustomerReturns.jsx'));
const PurchaseReceipts = lazy(() => import('../pages/PurchaseReceipts.jsx'));
const SupplierReturns = lazy(() => import('../pages/SupplierReturns.jsx'));

// Phase 3 — Finance
const FinancePage = lazy(() => import('../pages/FinancePage.jsx'));
const CashFundsPage = lazy(() => import('../pages/CashFundsPage.jsx'));
const BankAccountsPage = lazy(() => import('../pages/BankAccountsPage.jsx'));
const CashTransactionsPage = lazy(() => import('../pages/CashTransactionsPage.jsx'));
const AccountingEntriesPage = lazy(() => import('../pages/AccountingEntriesPage.jsx'));

// Phase 4 — Reports
const ReportsPage = lazy(() => import('../pages/ReportsPage.jsx'));
const FinanceReportsPage = lazy(() => import('../pages/FinanceReportsPage.jsx'));
const SalesReportsPage = lazy(() => import('../pages/SalesReportsPage.jsx'));
const CustomerReportsPage = lazy(() => import('../pages/CustomerReportsPage.jsx'));
const SupplierReportsPage = lazy(() => import('../pages/SupplierReportsPage.jsx'));
const InventoryReportsPage = lazy(() => import('../pages/InventoryReportsPage.jsx'));
const PriceListReportPage = lazy(() => import('../pages/PriceListReportPage.jsx'));
const ItemMovementReportPage = lazy(() => import('../pages/ItemMovementReportPage.jsx'));
const ItemMovementIndexPage = lazy(() => import('../pages/ItemMovementIndexPage.jsx'));
const SalesRepTransactionsPage = lazy(() => import('../pages/SalesRepTransactionsPage.jsx'));

// Sales Reps
const SalesRepsPage = lazy(() => import('../pages/SalesRepsPage.jsx'));
const SalesRepDetailPage = lazy(() => import('../pages/SalesRepDetailPage.jsx'));

// Phase 5 — Notifications + Backup
const NotificationsPage = lazy(() => import('../pages/NotificationsPage.jsx'));
const BackupPage = lazy(() => import('../pages/BackupPage.jsx'));

// Phase C — Users + AuditLogs
const UsersPage = lazy(() => import('../pages/UsersPage.jsx'));
const AuditLogsPage = lazy(() => import('../pages/AuditLogsPage.jsx'));

// Phase C — Change Password
const ChangePasswordPage = lazy(() => import('../pages/ChangePasswordPage.jsx'));

// Phase D — Settings
const SettingsPage = lazy(() => import('../pages/SettingsPage.jsx'));

// ✅ v11.4 — Print Pages (خارج Layout — بلا Sidebar/Header)
// ⚠️ فقط: الفاتورة (طويلة) + إيصال الاستلام. المرتجعات تُطبع لاحقًا إن لزم.
const PurchaseReceiptPrint = lazy(() => import('../pages/Print/PurchaseReceiptPrint.jsx'));
const SalesInvoicePrint = lazy(() => import('../pages/Print/SalesInvoicePrint.jsx'));

const SuspenseFallback = () => (
  <div className="flex items-center justify-center min-h-screen bg-neutral-50">
    <Loading size="lg" text="جاري تحميل الصفحة..." />
  </div>
);

function HomeRedirect() {
  const { hasPermission } = useAuth();
  if (hasPermission('reports.view')) return <Dashboard />;
  if (hasPermission('stocks.view')) return <Navigate to="/inventory/stock" replace />;
  if (hasPermission('invoices.view')) return <Navigate to="/sales/invoices" replace />;
  return <Navigate to="/not-found" replace />;
}

function AppRoutes() {
  return (
    <Suspense fallback={<SuspenseFallback />}>
      <Routes>
        <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
        <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
        <Route path="/reset-password/:token" element={<PublicRoute><ResetPassword /></PublicRoute>} />

        <Route
          path="/change-password"
          element={
            <ProtectedRoute>
              <ChangePasswordPage />
            </ProtectedRoute>
          }
        />

        {/* ═══════════════════════════════════════════════
            ✅ v11.4 — Print Routes (خارج Layout)
            فقط: إيصال الاستلام + الفاتورة
            ═══════════════════════════════════════════════ */}
        <Route
          path="/print/purchase-receipt/:id"
          element={<ProtectedRoute><PurchaseReceiptPrint /></ProtectedRoute>}
        />
        <Route
          path="/print/sales-invoice/:id"
          element={<ProtectedRoute><SalesInvoicePrint /></ProtectedRoute>}
        />

        <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
          <Route index element={<HomeRedirect />} />

          {/* Inventory */}
          <Route path="inventory" element={<Inventory />} />
          <Route path="inventory/categories" element={<Categories />} />
          <Route path="inventory/warehouses" element={<Warehouses />} />
          <Route path="inventory/items" element={<Items />} />
          <Route path="inventory/items/:id" element={<ItemDetailPage />} />
          <Route path="inventory/suppliers" element={<Suppliers />} />
          <Route path="inventory/suppliers/:id" element={<SupplierDetailPage />} />
          <Route path="inventory/customers" element={<Customers />} />
          <Route path="inventory/customers/:id" element={<CustomerDetailPage />} />
          <Route path="inventory/stock" element={<Stock />} />
          <Route path="inventory/stocktake" element={<StocktakePage />} />
          <Route path="inventory/stock-adjustments" element={<StockAdjustmentsPage />} />
          <Route path="inventory/stock-adjustments/:id" element={<StockAdjustmentDetail />} />

          {/* Sales */}
          <Route path="sales" element={<Sales />} />
          <Route path="sales/invoices" element={<Invoices />} />
          <Route path="sales/invoices/:id" element={<InvoiceDetail />} />
          <Route path="installments/due" element={<InstallmentsDuePage />} />
          <Route path="sales/customer-returns" element={<CustomerReturns />} />
          <Route path="sales/purchase-receipts" element={<PurchaseReceipts />} />
          <Route path="sales/supplier-returns" element={<SupplierReturns />} />
          <Route path="sales/rep-transactions" element={<SalesRepTransactionsPage />} />

          {/* Sales Reps */}
          <Route path="sales-reps" element={<SalesRepsPage />} />
          <Route path="sales-reps/:id" element={<SalesRepDetailPage />} />

          {/* Finance */}
          <Route path="finance" element={<FinancePage />} />
          <Route path="finance/cash-funds" element={<CashFundsPage />} />
          <Route path="finance/bank-accounts" element={<BankAccountsPage />} />
          <Route path="finance/cash-transactions" element={<CashTransactionsPage />} />
          <Route path="finance/accounting-entries" element={<AccountingEntriesPage />} />

          {/* Reports */}
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/finance" element={<FinanceReportsPage />} />
          <Route path="reports/sales" element={<SalesReportsPage />} />
          <Route path="reports/customers" element={<CustomerReportsPage />} />
          <Route path="reports/suppliers" element={<SupplierReportsPage />} />
          <Route path="reports/inventory" element={<InventoryReportsPage />} />
          <Route path="reports/price-list" element={<PriceListReportPage />} />
          <Route path="reports/item-movement" element={<ItemMovementIndexPage />} />
          <Route path="reports/item-movement/:itemId" element={<ItemMovementReportPage />} />

          {/* Notifications + Backup */}
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="backup" element={<BackupPage />} />

          {/* Users + AuditLogs */}
          <Route
            path="users"
            element={
              <ProtectedRoute requiredPermissions={['users.view']}>
                <UsersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="audit-logs"
            element={
              <ProtectedRoute requiredPermissions={['audit.view']}>
                <AuditLogsPage />
              </ProtectedRoute>
            }
          />

          {/* Settings */}
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route path="/not-found" element={<NotFound />} />
        <Route path="*" element={<Navigate to="/not-found" replace />} />
      </Routes>
    </Suspense>
  );
}

export default AppRoutes;