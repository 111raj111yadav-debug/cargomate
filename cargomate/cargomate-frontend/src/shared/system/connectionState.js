const listeners = new Set();

const createSnapshot = (overrides = {}) => ({
  kind: null,
  statusCode: null,
  url: "",
  message: "",
  updatedAt: Date.now(),
  ...overrides,
});

let snapshot = createSnapshot(
  typeof navigator !== "undefined" && navigator.onLine === false
    ? { kind: "offline" }
    : {},
);

const emitChange = () => {
  listeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // ignore subscriber errors
    }
  });
};

const setSnapshot = (nextSnapshot) => {
  snapshot = createSnapshot(nextSnapshot);
  emitChange();
};

export const getConnectionProblemSnapshot = () => snapshot;

export const subscribeConnectionProblem = (listener) => {
  if (typeof listener !== "function") {
    return () => {};
  }

  listeners.add(listener);
  listener(snapshot);

  return () => {
    listeners.delete(listener);
  };
};

export const clearConnectionProblem = () => {
  if (!snapshot.kind) return;
  setSnapshot({});
};

export const reportOfflineConnectionProblem = () => {
  if (snapshot.kind === "offline") return;
  setSnapshot({
    kind: "offline",
    message: "Your internet connection appears to be unavailable.",
  });
};

export const reportServerConnectionProblem = (details = {}) => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    reportOfflineConnectionProblem();
    return;
  }

  setSnapshot({
    kind: "server-unavailable",
    statusCode: details.statusCode || null,
    url: String(details.url || ""),
    message: String(
      details.message || "CargoMate could not reach the backend server.",
    ),
  });
};

export const syncBrowserOnlineState = (isOnline) => {
  if (!isOnline) {
    reportOfflineConnectionProblem();
    return;
  }

  if (snapshot.kind === "offline") {
    clearConnectionProblem();
  }
};
