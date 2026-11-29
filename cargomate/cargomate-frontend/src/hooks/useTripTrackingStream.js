import { useEffect, useRef, useState } from 'react';
import createTrackingSocket from '../tracking/trackingSocket';

export default function useTripTrackingStream({
  tripId,
  token,
  role = 'watcher',
  enabled = true,
  initialTracking = null,
}) {
  const [tracking, setTracking] = useState(initialTracking || null);
  const [isConnected, setIsConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const socketRef = useRef(null);

  useEffect(() => {
    if (!enabled || !tripId || !token) {
      return undefined;
    }

    const socket = createTrackingSocket({ tripId, token, role });
    socketRef.current = socket;

    socket.on('connect', () => {
      setIsConnected(true);
      setConnectionError('');
    });

    socket.on('disconnect', (reason) => {
      setIsConnected(false);
      if (reason && reason !== 'io client disconnect') {
        setConnectionError('Live connection interrupted');
      }
    });

    socket.on('connect_error', (connectError) => {
      setIsConnected(false);
      setConnectionError(
        connectError?.message
        || 'Unable to connect to live tracking',
      );
    });

    socket.on('tracking:snapshot', (payload) => {
      const nextTracking = payload?.tracking || null;
      if (!nextTracking) return;
      setTracking(nextTracking);
      setLastEventAt(new Date().toISOString());
    });

    socket.on('tracking:update', (payload) => {
      setTracking((prev) => {
        const current = prev || {};
        const nextLocation = payload?.location || current.lastLocation || null;
        return {
          ...current,
          stage: payload?.stage || current.stage,
          status: payload?.status || current.status,
          lastLocation: nextLocation,
          isOnline: true,
          lastSeenAt: payload?.location?.timestamp || new Date().toISOString(),
        };
      });
      setLastEventAt(new Date().toISOString());
    });

    socket.on('tracking:stage', (payload) => {
      setTracking((prev) => ({
        ...(prev || {}),
        stage: payload?.stage || prev?.stage,
      }));
      setLastEventAt(new Date().toISOString());
    });

    socket.on('tracking:offline', (payload) => {
      setTracking((prev) => ({
        ...(prev || {}),
        isOnline: !(payload?.offline),
        lastSeenAt: payload?.at || prev?.lastSeenAt,
      }));
      setLastEventAt(new Date().toISOString());
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('connect_error');
      socket.off('tracking:snapshot');
      socket.off('tracking:update');
      socket.off('tracking:stage');
      socket.off('tracking:offline');
      socket.disconnect();
      socketRef.current = null;
      setIsConnected(false);
      setConnectionError('');
    };
  }, [enabled, tripId, token, role]);

  return {
    tracking,
    isConnected,
    lastEventAt,
    connectionError,
  };
}
