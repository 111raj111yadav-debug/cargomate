import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  decodeTokenPayload,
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

function ProtectedRoleRoute({ role, loginPath, children }) {
  const [isAuthorized, setIsAuthorized] = useState(() => hasValidRoleSession(role));

  useEffect(() => {
    const syncAuthorization = () => {
      const authorized = hasValidRoleSession(role);
      if (authorized) {
        setActiveAuthRole(role, { notify: false });
      }
      setIsAuthorized(authorized);
    };
    syncAuthorization();
    return subscribeAuthState(syncAuthorization);
  }, [role]);

  if (!isAuthorized) {
    return <Navigate to={loginPath} replace />;
  }
  return children;
}

export default ProtectedRoleRoute;
