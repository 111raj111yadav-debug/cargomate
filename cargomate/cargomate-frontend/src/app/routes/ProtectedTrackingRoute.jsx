import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  decodeTokenPayload,
  getActiveAuthRole,
  getAuthSession,
  isTokenExpired,
  normalizeAuthRole,
  setActiveAuthRole,
  subscribeAuthState,
} from "../../shared/auth/session";

const hasValidRoleSession = (role) => {
  const expectedRole = normalizeAuthRole(role);
  const session = getAuthSession(expectedRole);
  if (!expectedRole || !session?.token) return false;
  if (isTokenExpired(session.token)) return false;

  const sessionRole = normalizeAuthRole(session?.role);
  if (sessionRole && sessionRole !== expectedRole) return false;

  const tokenRole = normalizeAuthRole(decodeTokenPayload(session.token)?.role);
  if (tokenRole && tokenRole !== expectedRole) return false;

  return true;
};

function ProtectedTrackingRoute({ children }) {
  const hasAuthorizedViewer = () =>
    hasValidRoleSession("customer") || hasValidRoleSession("agency");

  const [isAuthorized, setIsAuthorized] = useState(() => hasAuthorizedViewer());

  useEffect(() => {
    const syncAuthorization = () => {
      const hasAgency = hasValidRoleSession("agency");
      const hasCustomer = hasValidRoleSession("customer");
      const authorized = hasAgency || hasCustomer;
      const activeRole = normalizeAuthRole(getActiveAuthRole());
      const preferredRole = activeRole && hasValidRoleSession(activeRole)
        ? activeRole
        : (hasAgency ? "agency" : "customer");
      if (authorized) {
        setActiveAuthRole(preferredRole, { notify: false });
      }
      setIsAuthorized(authorized);
    };
    syncAuthorization();
    return subscribeAuthState(syncAuthorization);
  }, []);

  if (!isAuthorized) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default ProtectedTrackingRoute;
