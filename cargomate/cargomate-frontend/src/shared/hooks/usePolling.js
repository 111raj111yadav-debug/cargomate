import { useEffect, useRef } from "react";

function usePolling(callback, intervalMs, enabled = true) {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled || typeof callbackRef.current !== "function") return undefined;
    const timer = setInterval(() => {
      callbackRef.current();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs]);
}

export default usePolling;
