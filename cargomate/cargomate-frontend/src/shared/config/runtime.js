const stripTrailingSlash = (value) => String(value || "").replace(/\/+$/, "");
const runtimeHostname = typeof window !== 'undefined' && window.location?.hostname
  ? window.location.hostname
  : 'localhost';
// Match the repo backend npm scripts, which run uvicorn on port 5000.
const defaultApiOrigin = `http://${runtimeHostname}:5000`;

export const API_ORIGIN = stripTrailingSlash(
  import.meta.env.VITE_API_ORIGIN || defaultApiOrigin,
);

export const API_BASE_URL = stripTrailingSlash(
  import.meta.env.VITE_API_BASE_URL || `${API_ORIGIN}/api`,
);

const configuredSocketPath = String(
  import.meta.env.VITE_SOCKET_IO_PATH || "/socket.io",
).trim();

export const SOCKET_IO_PATH = configuredSocketPath.startsWith("/")
  ? configuredSocketPath
  : `/${configuredSocketPath}`;
