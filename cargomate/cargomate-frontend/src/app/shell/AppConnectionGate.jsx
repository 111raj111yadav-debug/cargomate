import { useEffect, useState } from "react";
import {
  clearConnectionProblem,
  getConnectionProblemSnapshot,
  subscribeConnectionProblem,
  syncBrowserOnlineState,
} from "../../shared/system/connectionState";
import SystemStatusPage from "../../shared/ui/status/SystemStatusPage";

function AppConnectionGate({ children }) {
  const [snapshot, setSnapshot] = useState(getConnectionProblemSnapshot());

  useEffect(() => subscribeConnectionProblem(setSnapshot), []);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const handleOnline = () => syncBrowserOnlineState(true);
    const handleOffline = () => syncBrowserOnlineState(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    syncBrowserOnlineState(window.navigator?.onLine !== false);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (!snapshot.kind) {
    return children;
  }

  const detailValue = snapshot.kind === "server-unavailable"
    ? snapshot.url || snapshot.message
    : "";

  return (
    <SystemStatusPage
      variant={snapshot.kind}
      detailValue={detailValue}
      onPrimaryAction={() => {
        clearConnectionProblem();
        window.location.reload();
      }}
      onSecondaryAction={() => {
        clearConnectionProblem();
        window.location.assign("/");
      }}
    />
  );
}

export default AppConnectionGate;
