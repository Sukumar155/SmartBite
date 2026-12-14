import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AddressProvider } from './context/AddressContext';
import { CartProvider } from './context/CartContext';

// Layouts
import { CustomerLayout } from './layouts/CustomerLayout';
import { RestaurantLayout } from './layouts/RestaurantLayout';
import { DeliveryLayout } from './layouts/DeliveryLayout';
import { AdminLayout } from './layouts/AdminLayout';

// Customer Pages
import { DiscoveryPage } from './pages/customer/DiscoveryPage';
import { RestaurantDetailPage } from './pages/customer/RestaurantDetailPage';
import { CartPage } from './pages/customer/CartPage';
import { CheckoutPage } from './pages/customer/CheckoutPage';
import { AddressesPage } from './pages/customer/AddressesPage';
import { OrderTrackingPage } from './pages/customer/OrderTrackingPage';
import { OrderHistoryPage } from './pages/customer/OrderHistoryPage';
import { SupportPage } from './pages/customer/SupportPage';

// Fitness Pages
import { FitnessDashboardPage } from './pages/fitness/FitnessDashboardPage';
import { FitnessOnboardingPage } from './pages/fitness/FitnessOnboardingPage';
import { FitnessProfilePage } from './pages/fitness/FitnessProfilePage';
import { FitnessReportsPage } from './pages/fitness/FitnessReportsPage';

const FitnessCoachPage = lazy(() => import('./pages/fitness/FitnessCoachPage'));

// Restaurant Pages
import { RestaurantDashboard } from './pages/restaurant/RestaurantDashboard';
import { OrderQueue } from './pages/restaurant/OrderQueue';
import { MenuManager } from './pages/restaurant/MenuManager';

// Delivery Pages
import { DeliveryFeed } from './pages/delivery/DeliveryFeed';
import { ActiveDeliveryPage } from './pages/delivery/ActiveDeliveryPage';
import { DeliveryEarnings } from './pages/delivery/DeliveryEarnings';

// Admin Pages
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { RestaurantApprovals } from './pages/admin/RestaurantApprovals';
import { PartnerVerifications } from './pages/admin/PartnerVerifications';
import { OrdersModeration } from './pages/admin/OrdersModeration';
import { CouponManager } from './pages/admin/CouponManager';
import { SupportTicketManager } from './pages/admin/SupportTicketManager';
import { AuditLogsViewer } from './pages/admin/AuditLogsViewer';

// Auth Pages
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';

// Protected Route Guard Component
const ProtectedRoute: React.FC<{
  children: React.ReactElement;
  allowedRoles?: string[];
}> = ({ children, allowedRoles }) => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-500 font-bold text-sm">
        Authenticating session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AddressProvider>
          <CartProvider>
          <Routes>
            {/* Customer & Public Routes */}
            <Route path="/" element={<CustomerLayout />}>
              <Route index element={<DiscoveryPage />} />
              <Route path="restaurant/:id" element={<RestaurantDetailPage />} />
              <Route path="cart" element={<CartPage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route
                path="addresses"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER', 'ADMIN']}>
                    <AddressesPage />
                  </ProtectedRoute>
                }
              />
              <Route path="orders/:id" element={<OrderTrackingPage />} />
              <Route path="orders" element={<OrderHistoryPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="login" element={<LoginPage />} />
              <Route path="register" element={<RegisterPage />} />
              {/* Fitness Wellness Assistant Routes */}
              <Route
                path="fitness"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER', 'ADMIN']}>
                    <FitnessDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="fitness/onboarding"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER', 'ADMIN']}>
                    <FitnessOnboardingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="fitness/profile"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER', 'ADMIN']}>
                    <FitnessProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="fitness/reports"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER', 'ADMIN']}>
                    <FitnessReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="fitness/coach"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER', 'ADMIN']}>
                    <Suspense
                      fallback={
                        <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-3">
                          <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
                          <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                            Loading 3D Exercise Coach...
                          </p>
                        </div>
                      }
                    >
                      <FitnessCoachPage />
                    </Suspense>
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* Restaurant Portal */}
            <Route
              path="/restaurant"
              element={
                <ProtectedRoute allowedRoles={['RESTAURANT_OWNER', 'ADMIN']}>
                  <RestaurantLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<RestaurantDashboard />} />
              <Route path="queue" element={<OrderQueue />} />
              <Route path="menu" element={<MenuManager />} />
            </Route>

            {/* Delivery Partner Portal */}
            <Route
              path="/delivery"
              element={
                <ProtectedRoute allowedRoles={['DELIVERY_PARTNER', 'ADMIN']}>
                  <DeliveryLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DeliveryFeed />} />
              <Route path="orders/:id" element={<ActiveDeliveryPage />} />
              <Route path="earnings" element={<DeliveryEarnings />} />
            </Route>

            {/* Administrator Governance Portal */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminDashboard />} />
              <Route path="restaurants" element={<RestaurantApprovals />} />
              <Route path="partners" element={<PartnerVerifications />} />
              <Route path="orders" element={<OrdersModeration />} />
              <Route path="coupons" element={<CouponManager />} />
              <Route path="support" element={<SupportTicketManager />} />
              <Route path="audits" element={<AuditLogsViewer />} />
            </Route>

            {/* Catch-all */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </CartProvider>
        </AddressProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
