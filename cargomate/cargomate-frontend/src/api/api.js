import axios from "axios";
import {
  clearAuthSession,
  getTokenForRequest,
  normalizeAuthRole,
  resolveRequestAuthRole,
} from "../auth/authSession";
import { API_BASE_URL } from "../shared/config/runtime";
import {
  clearConnectionProblem,
  reportOfflineConnectionProblem,
  reportServerConnectionProblem,
} from "../shared/system/connectionState";

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

let agencyRouteAlias = "driver";
const loadingSubscribers = new Set();
let activeRequestCount = 0;

const notifyLoadingSubscribers = () => {
  const busy = activeRequestCount > 0;
  loadingSubscribers.forEach((listener) => {
    try {
      listener(busy, activeRequestCount);
    } catch {
      // ignore subscriber errors
    }
  });
};

const markRequestStarted = (config) => {
  if (config?.__skipGlobalLoading) return;
  activeRequestCount += 1;
  notifyLoadingSubscribers();
};

const markRequestFinished = (config) => {
  if (config?.__skipGlobalLoading) return;
  activeRequestCount = Math.max(0, activeRequestCount - 1);
  notifyLoadingSubscribers();
};

export const subscribeApiLoading = (listener) => {
  if (typeof listener !== "function") {
    return () => {};
  }
  loadingSubscribers.add(listener);
  listener(activeRequestCount > 0, activeRequestCount);
  return () => {
    loadingSubscribers.delete(listener);
  };
};

const mapPathPrefix = (path, fromPrefix, toPrefix) => {
  if (path === fromPrefix || path.startsWith(`${fromPrefix}/`)) {
    return `${toPrefix}${path.slice(fromPrefix.length)}`;
  }
  return null;
};

const mapAgencyPathToDriver = (path) => {
  if (!path) return null;
  return (
    mapPathPrefix(path, "/agency", "/driver")
    || mapPathPrefix(path, "/api/agency", "/api/driver")
    || mapPathPrefix(path, "/admin/agency-profiles", "/admin/driver-profiles")
    || mapPathPrefix(path, "/api/admin/agency-profiles", "/api/admin/driver-profiles")
    || null
  );
};

const mapDriverPathToAgency = (path) => {
  if (!path) return null;
  return (
    mapPathPrefix(path, "/driver", "/agency")
    || mapPathPrefix(path, "/api/driver", "/api/agency")
    || mapPathPrefix(path, "/admin/driver-profiles", "/admin/agency-profiles")
    || mapPathPrefix(path, "/api/admin/driver-profiles", "/api/admin/agency-profiles")
    || null
  );
};

const remapUrlPath = (url, mapper) => {
  if (!url || typeof url !== "string") return null;

  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      const mappedPath = mapper(parsed.pathname);
      if (!mappedPath) return null;
      parsed.pathname = mappedPath;
      return parsed.toString();
    } catch {
      return null;
    }
  }

  const hasLeadingSlash = url.startsWith("/");
  const path = hasLeadingSlash ? url : `/${url}`;
  const mappedPath = mapper(path);
  if (!mappedPath) return null;
  return hasLeadingSlash ? mappedPath : mappedPath.slice(1);
};

const getAliasUrlByPreference = (url) => (
  agencyRouteAlias === "driver"
    ? remapUrlPath(url, mapAgencyPathToDriver)
    : remapUrlPath(url, mapDriverPathToAgency)
);

const getCounterpartAliasUrl = (url) => (
  remapUrlPath(url, mapAgencyPathToDriver)
  || remapUrlPath(url, mapDriverPathToAgency)
);

const isDriverAliasUrl = (url) => {
  if (!url || typeof url !== "string") return false;
  const normalized = url.toLowerCase();
  return normalized.includes("/driver/") || normalized.endsWith("/driver");
};

api.interceptors.request.use(
  (config) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      reportOfflineConnectionProblem();
    }

    const preferredAliasUrl = getAliasUrlByPreference(config?.url);
    if (preferredAliasUrl) {
      config.url = preferredAliasUrl;
    }
    markRequestStarted(config);

    const resolvedAuthRole = resolveRequestAuthRole(config?.url, config?.__authRole);
    const token = getTokenForRequest(config?.url, resolvedAuthRole);
    config.__resolvedAuthRole = resolvedAuthRole || "";
    config.__authTokenAttached = Boolean(token);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    } else if (config.headers?.Authorization) {
      delete config.headers.Authorization;
    }
    return config;
  },
  (error) => {
    markRequestFinished(error?.config);
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => {
    clearConnectionProblem();

    if (response?.config?.__aliasProbe) {
      agencyRouteAlias = isDriverAliasUrl(response.config.url) ? "driver" : "agency";
    }
    markRequestFinished(response?.config);
    return response;
  },
  async (error) => {
    const originalConfig = error?.config;
    const statusCode = error?.response?.status;

    if (axios.isCancel(error)) {
      markRequestFinished(originalConfig);
      return Promise.reject(error);
    }

    if (
      statusCode === 404 &&
      originalConfig &&
      !originalConfig.__aliasRetried
    ) {
      const fallbackUrl = getCounterpartAliasUrl(originalConfig.url);
      if (fallbackUrl) {
        markRequestFinished(originalConfig);
        return api.request({
          ...originalConfig,
          url: fallbackUrl,
          __aliasRetried: true,
          __aliasProbe: true,
        });
      }
    }

    markRequestFinished(originalConfig);

    if (!statusCode) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        reportOfflineConnectionProblem();
      } else {
        reportServerConnectionProblem({
          url: originalConfig?.url || API_BASE_URL,
          message: error?.message,
        });
      }
    } else if ([502, 503, 504].includes(statusCode)) {
      reportServerConnectionProblem({
        statusCode,
        url: originalConfig?.url || API_BASE_URL,
        message: error?.response?.data?.detail || error?.message,
      });
    }

    const scopedRole = normalizeAuthRole(originalConfig?.__resolvedAuthRole);
    if (statusCode === 401 && scopedRole && originalConfig?.__authTokenAttached) {
      clearAuthSession(scopedRole);
    }
    return Promise.reject(error);
  }
);

export default api;
