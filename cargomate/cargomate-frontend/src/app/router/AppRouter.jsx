import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoleRoute from "../routes/ProtectedRoleRoute";
import ProtectedTrackingRoute from "../routes/ProtectedTrackingRoute";
import AppConnectionGate from "../shell/AppConnectionGate";
import { GlobalTruckLoader } from "../../shared/ui/loaders";
import SystemStatusPage from "../../shared/ui/status/SystemStatusPage";
import LandingPage from "../../pages/LandingPage";
import LoginPage from "../../features/auth/pages/LoginPage";
import RegisterPage from "../../features/auth/pages/RegisterPage";
import AdminLoginPage from "../../features/auth/pages/AdminLoginPage";
import DriverProfile from "../../pages/DriverProfile";
import CustomerProfile from "../../pages/CustomerProfile";
import DriverTrackPage from "../../features/tracking/pages/DriverTrackPage";
import TripTrackingPage from "../../features/tracking/pages/TripTrackingPage";

const AgencyDashboardContainer = lazy(() => import("../../features/agency-dashboard/AgencyDashboardContainer"));
const CustomerDashboardContainer = lazy(() => import("../../features/customer-dashboard/CustomerDashboardContainer"));
const AdminDashboardContainer = lazy(() => import("../../features/admin-dashboard/AdminDashboardContainer"));

const withSuspense = (element) => <Suspense fallback={null}>{element}</Suspense>;

function AppRouter() {
  return (
    <BrowserRouter>
      <GlobalTruckLoader />
      <AppConnectionGate>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/driver/track/:tripId" element={<DriverTrackPage />} />
          <Route
            path="/tracking/trips/:tripId"
            element={(
              <ProtectedTrackingRoute>
                <TripTrackingPage />
              </ProtectedTrackingRoute>
            )}
          />
          <Route path="/admin" element={<Navigate to="/admin/login" replace />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route
            path="/admin/dashboard"
            element={(
              <ProtectedRoleRoute role="admin" loginPath="/admin/login">
                {withSuspense(<AdminDashboardContainer />)}
              </ProtectedRoleRoute>
            )}
          />
          <Route
            path="/agency"
            element={(
              <ProtectedRoleRoute role="agency" loginPath="/login">
                {withSuspense(<AgencyDashboardContainer />)}
              </ProtectedRoleRoute>
            )}
          />
          <Route
            path="/driver"
            element={(
              <ProtectedRoleRoute role="agency" loginPath="/login">
                {withSuspense(<AgencyDashboardContainer />)}
              </ProtectedRoleRoute>
            )}
          />
          <Route
            path="/customer"
            element={(
              <ProtectedRoleRoute role="customer" loginPath="/login">
                {withSuspense(<CustomerDashboardContainer />)}
              </ProtectedRoleRoute>
            )}
          />
          <Route
            path="/agency/agencyprofile"
            element={(
              <ProtectedRoleRoute role="agency" loginPath="/login">
                <DriverProfile />
              </ProtectedRoleRoute>
            )}
          />
          <Route
            path="/driver/driverprofile"
            element={(
              <ProtectedRoleRoute role="agency" loginPath="/login">
                <DriverProfile />
              </ProtectedRoleRoute>
            )}
          />
          <Route
            path="/customer/customerprofile"
            element={(
              <ProtectedRoleRoute role="customer" loginPath="/login">
                <CustomerProfile />
              </ProtectedRoleRoute>
            )}
          />
          <Route path="*" element={<SystemStatusPage variant="not-found" />} />
        </Routes>
      </AppConnectionGate>
    </BrowserRouter>
  );
}

export default AppRouter;
