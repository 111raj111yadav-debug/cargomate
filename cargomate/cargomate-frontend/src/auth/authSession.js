const AUTH_ROLE_SESSION_PREFIX = "cargomate_auth_session_";
const ACTIVE_AUTH_ROLE_KEY = "cargomate_active_auth_role";
const AUTH_CHANGE_EVENT = "cargomate:auth-change";

const KNOWN_ROLES = ["customer", "agency", "admin"];
const LEGACY_SHARED_AUTH_KEYS = [
  "token",
  "userRole",
  "userId",
  "adminAuthenticated",
  "adminEmail",
  "adminName",
];

const ROLE_ALIASES = {
  customer: ["customer"],
  agency: ["agency", "driver"],
  admin: ["admin"],
};

const safeStorageAccess = (action, fallback = null) => {
  try {
    return action();
  } catch {
    return fallback;
  }
};

const safeJsonParse = (value) => {
  if (!value || typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const getSessionKey = (role) => `${AUTH_ROLE_SESSION_PREFIX}${role}`;

export const normalizeAuthRole = (role) => {
  const normalized = String(role || "").trim().toLowerCase();
  if (!normalized) return "";
  if (normalized === "driver") return "agency";
  return KNOWN_ROLES.includes(normalized) ? normalized : "";
};

const getRoleCandidates = (role) => {
  const normalizedRole = normalizeAuthRole(role);
  if (!normalizedRole) return [];
  return ROLE_ALIASES[normalizedRole] || [normalizedRole];
};

export const decodeTokenPayload = (token) => {
  try {
    const payloadPart = token?.split(".")?.[1];
    if (!payloadPart) return {};
    const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "=",
    );
    return JSON.parse(atob(padded));
  } catch {
    return {};
  }
};

export const isTokenExpired = (token) => {
  const payload = decodeTokenPayload(token);
  if (!payload?.exp) return false;
  return payload.exp * 1000 <= Date.now();
};

const isTokenRoleCompatible = (token, expectedRole) => {
  const payloadRole = normalizeAuthRole(decodeTokenPayload(token)?.role);
  if (!payloadRole) return true;
  return payloadRole === normalizeAuthRole(expectedRole);
};

const getStoredSessionForRole = (storage, role) => {
  const raw = safeStorageAccess(() => storage.getItem(getSessionKey(role)), null);
  const parsed = safeJsonParse(raw);
  if (!parsed || typeof parsed !== "object") return null;

  const token = String(parsed.token || "");
  if (!token) return null;
  const normalizedRole = normalizeAuthRole(parsed.role || role) || role;

  if (isTokenExpired(token)) {
    safeStorageAccess(() => storage.removeItem(getSessionKey(role)));
    return null;
  }

  if (!isTokenRoleCompatible(token, normalizedRole)) {
    safeStorageAccess(() => storage.removeItem(getSessionKey(role)));
    return null;
  }

  return {
    ...parsed,
    role: normalizedRole,
    token,
    persisted: storage === localStorage,
  };
};

const setStoredSessionForRole = (storage, role, session) => {
  const payload = {
    token: String(session?.token || ""),
    role: normalizeAuthRole(session?.role || role) || role,
    userId: session?.userId || null,
    email: session?.email || null,
    name: session?.name || null,
    updatedAt: Date.now(),
  };
  safeStorageAccess(() => storage.setItem(getSessionKey(role), JSON.stringify(payload)));
};

const removeStoredSessionForRole = (storage, role) => {
  safeStorageAccess(() => storage.removeItem(getSessionKey(role)));
};

const emitAuthChange = (detail = {}) => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(AUTH_CHANGE_EVENT, {
      detail: {
        ...detail,
        at: Date.now(),
      },
    }),
  );
};

const migrateLegacySharedSession = () => {
  [localStorage, sessionStorage].forEach((storage) => {
    const legacyToken = safeStorageAccess(() => storage.getItem("token"), null);
    if (!legacyToken) return;

    if (isTokenExpired(legacyToken)) {
      LEGACY_SHARED_AUTH_KEYS.forEach((key) =>
        safeStorageAccess(() => storage.removeItem(key)),
      );
      return;
    }

    const payload = decodeTokenPayload(legacyToken);
    const legacyRole = normalizeAuthRole(
      safeStorageAccess(() => storage.getItem("userRole"), null) || payload?.role,
    );
    if (!legacyRole) return;

    const hasScopedSession = getStoredSessionForRole(storage, legacyRole);
    if (!hasScopedSession) {
      setStoredSessionForRole(storage, legacyRole, {
        token: legacyToken,
        role: legacyRole,
        userId:
          safeStorageAccess(() => storage.getItem("userId"), null)
          || payload?.userId
          || payload?.sub
          || null,
        email: payload?.email || null,
        name: payload?.name || null,
      });
    }

    LEGACY_SHARED_AUTH_KEYS.forEach((key) =>
      safeStorageAccess(() => storage.removeItem(key)),
    );
  });
};

migrateLegacySharedSession();

export const getActiveAuthRole = () =>
  normalizeAuthRole(
    safeStorageAccess(() => sessionStorage.getItem(ACTIVE_AUTH_ROLE_KEY), ""),
  );

export const setActiveAuthRole = (role, options = {}) => {
  const normalizedRole = normalizeAuthRole(role);
  const shouldNotify = options?.notify !== false;

  if (!normalizedRole) {
    safeStorageAccess(() => sessionStorage.removeItem(ACTIVE_AUTH_ROLE_KEY));
    if (shouldNotify) emitAuthChange({ type: "active-role-cleared" });
    return;
  }

  safeStorageAccess(() => sessionStorage.setItem(ACTIVE_AUTH_ROLE_KEY, normalizedRole));
  if (shouldNotify) emitAuthChange({ type: "active-role-set", role: normalizedRole });
};

export const getAuthSession = (role) => {
  const candidates = role
    ? getRoleCandidates(role)
    : (() => {
      const activeRole = getActiveAuthRole();
      return activeRole ? [activeRole] : [];
    })();

  for (const candidateRole of candidates) {
    const aliasCandidates = getRoleCandidates(candidateRole);
    for (const aliasRole of aliasCandidates) {
      const sessionScoped = getStoredSessionForRole(sessionStorage, aliasRole);
      if (sessionScoped) return sessionScoped;
      const localScoped = getStoredSessionForRole(localStorage, aliasRole);
      if (localScoped) return localScoped;
    }
  }

  return null;
};

export const hasRoleSession = (role) => Boolean(getAuthSession(role)?.token);

export const getAuthSnapshot = () => ({
  activeRole: getActiveAuthRole(),
  sessions: KNOWN_ROLES.reduce((acc, role) => {
    acc[role] = getAuthSession(role);
    return acc;
  }, {}),
});

export const subscribeAuthState = (listener) => {
  if (typeof listener !== "function" || typeof window === "undefined") {
    return () => {};
  }

  const notify = (detail = {}) => {
    try {
      listener(getAuthSnapshot(), detail);
    } catch {
      // ignore listener errors
    }
  };

  const handleAuthEvent = (event) => {
    notify(event?.detail || { type: "event" });
  };

  const handleStorageEvent = (event) => {
    const key = String(event?.key || "");
    if (
      key === ACTIVE_AUTH_ROLE_KEY
      || key.startsWith(AUTH_ROLE_SESSION_PREFIX)
      || LEGACY_SHARED_AUTH_KEYS.includes(key)
    ) {
      migrateLegacySharedSession();
      notify({ type: "storage", key });
    }
  };

  window.addEventListener(AUTH_CHANGE_EVENT, handleAuthEvent);
  window.addEventListener("storage", handleStorageEvent);
  notify({ type: "init" });

  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthEvent);
    window.removeEventListener("storage", handleStorageEvent);
  };
};

export const setAuthSession = (role, sessionData = {}, options = {}) => {
  const token = String(sessionData?.token || "");
  const requestedRole = normalizeAuthRole(role);
  const sessionRole = normalizeAuthRole(sessionData?.role);
  const tokenRole = normalizeAuthRole(decodeTokenPayload(token)?.role);
  if (!requestedRole || !token) return null;
  if (sessionRole && sessionRole !== requestedRole) return null;
  if (tokenRole && tokenRole !== requestedRole) return null;
  if (isTokenExpired(token)) return null;

  const persist = Boolean(options?.persist);
  const storage = persist ? localStorage : sessionStorage;

  getRoleCandidates(requestedRole).forEach((candidateRole) => {
    removeStoredSessionForRole(localStorage, candidateRole);
    removeStoredSessionForRole(sessionStorage, candidateRole);
  });

  setStoredSessionForRole(storage, requestedRole, {
    ...sessionData,
    token,
    role: requestedRole,
  });
  setActiveAuthRole(requestedRole, { notify: false });
  emitAuthChange({ type: "login", role: requestedRole });

  return requestedRole;
};

export const clearAuthSession = (role) => {
  const normalizedRole = normalizeAuthRole(role);
  if (!normalizedRole) return;

  getRoleCandidates(normalizedRole).forEach((candidateRole) => {
    removeStoredSessionForRole(localStorage, candidateRole);
    removeStoredSessionForRole(sessionStorage, candidateRole);
  });

  const activeRole = getActiveAuthRole();
  if (activeRole === normalizedRole) {
    safeStorageAccess(() => sessionStorage.removeItem(ACTIVE_AUTH_ROLE_KEY));
  }

  emitAuthChange({ type: "logout", role: normalizedRole });
};

export const clearAllAuthSessions = () => {
  KNOWN_ROLES.forEach((role) => clearAuthSession(role));
};

const parsePathFromUrl = (url) => {
  if (!url || typeof url !== "string") return "";
  if (/^https?:\/\//i.test(url)) {
    try {
      return new URL(url).pathname || "";
    } catch {
      return "";
    }
  }
  return url.startsWith("/") ? url : `/${url}`;
};

export const inferRoleFromRequestUrl = (url) => {
  const parsedPath = parsePathFromUrl(url).toLowerCase();
  if (!parsedPath) return "";
  const path = parsedPath.startsWith("/api/") ? parsedPath.slice(4) : parsedPath;

  if (path === "/admin" || path.startsWith("/admin/")) return "admin";
  if (path === "/customer" || path.startsWith("/customer/")) return "customer";
  if (
    path === "/agency"
    || path.startsWith("/agency/")
    || path === "/driver"
    || path.startsWith("/driver/")
  ) {
    return "agency";
  }
  return "";
};

export const resolveRequestAuthRole = (url, explicitRole = "") =>
  normalizeAuthRole(explicitRole) || inferRoleFromRequestUrl(url) || null;

export const getTokenForRequest = (url, explicitRole = "") => {
  void url;
  const scopedRole = normalizeAuthRole(explicitRole);
  if (!scopedRole) return null;
  return getAuthSession(scopedRole)?.token || null;
};
