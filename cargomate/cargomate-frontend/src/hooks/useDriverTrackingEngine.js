import { useEffect, useMemo, useRef, useState } from 'react';
import createTrackingSocket from '../tracking/trackingSocket';

const MIN_MOVEMENT_METERS = 8;
const FAST_INTERVAL_MS = 5000;
const MEDIUM_INTERVAL_MS = 6000;
const SLOW_INTERVAL_MS = 8000;
const STATIONARY_HEARTBEAT_MS = 12000;
const MAX_OFFLINE_QUEUE = 120;

const normalizeSpeed = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const toRadians = (value) => (value * Math.PI) / 180;

const haversineMeters = (from, to) => {
  if (!from || !to) return Number.POSITIVE_INFINITY;
  const earthRadius = 6371000;
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a = (
    Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(from.lat))
    * Math.cos(toRadians(to.lat))
    * Math.sin(dLng / 2) ** 2
  );
  return earthRadius * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

const resolveDispatchIntervalMs = (speed) => {
  if (speed >= 16) return FAST_INTERVAL_MS;
  if (speed >= 7) return MEDIUM_INTERVAL_MS;
  return SLOW_INTERVAL_MS;
};

export default function useDriverTrackingEngine({
  tripId,
  token,
  enabled = true,
}) {
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [permissionState, setPermissionState] = useState('prompt');
  const [error, setError] = useState('');
  const [lastSentAt, setLastSentAt] = useState('');

  const socketRef = useRef(null);
  const queueRef = useRef([]);
  const watchIdRef = useRef(null);
  const heartbeatTimerRef = useRef(null);
  const latestPointRef = useRef(null);
  const lastDispatchRef = useRef({
    at: 0,
    point: null,
  });

  const canRun = useMemo(() => Boolean(enabled && tripId && token), [enabled, tripId, token]);
  const isGeolocationSupported = typeof navigator !== 'undefined' && Boolean(navigator.geolocation);

  useEffect(() => {
    if (!canRun) {
      return undefined;
    }

    const socket = createTrackingSocket({
      tripId,
      token,
      role: 'driver',
    });
    socketRef.current = socket;

    const flushQueue = () => {
      if (!socket.connected || queueRef.current.length === 0) return;
      while (queueRef.current.length > 0) {
        const nextPayload = queueRef.current.shift();
        socket.emit('tracking:location', nextPayload);
      }
    };

    socket.on('connect', () => {
      setIsSocketConnected(true);
      flushQueue();
    });

    socket.on('disconnect', () => {
      setIsSocketConnected(false);
    });

    const handleOnline = () => {
      flushQueue();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('online', handleOnline);
      socket.off('connect');
      socket.off('disconnect');
      socket.disconnect();
      socketRef.current = null;
      setIsSocketConnected(false);
    };
  }, [canRun, token, tripId]);

  useEffect(() => {
    if (!canRun) {
      return undefined;
    }
    if (!isGeolocationSupported) {
      return undefined;
    }

    const maybeEmitLocation = (payload) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        if (queueRef.current.length >= MAX_OFFLINE_QUEUE) {
          queueRef.current.shift();
        }
        queueRef.current.push(payload);
        return;
      }
      socket.emit('tracking:location', payload);
    };

    const shouldDispatch = (nextPoint, speed) => {
      const now = Date.now();
      const previousPoint = lastDispatchRef.current.point;
      const previousAt = lastDispatchRef.current.at || 0;

      const interval = resolveDispatchIntervalMs(speed);
      if (now - previousAt < interval) {
        return false;
      }
      if (previousPoint) {
        const movement = haversineMeters(previousPoint, nextPoint);
        if (movement < MIN_MOVEMENT_METERS && now - previousAt < STATIONARY_HEARTBEAT_MS) {
          return false;
        }
      }
      return true;
    };

    const handlePosition = (position) => {
      const latitude = Number(position?.coords?.latitude);
      const longitude = Number(position?.coords?.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

      setIsTracking((previous) => (previous ? previous : true));
      setPermissionState('granted');
      setError('');

      const nextPoint = { lat: latitude, lng: longitude };
      const speed = normalizeSpeed(position?.coords?.speed);
      if (!shouldDispatch(nextPoint, speed)) return;

      const payload = {
        lat: Number(latitude.toFixed(7)),
        lng: Number(longitude.toFixed(7)),
        accuracy: Number(position?.coords?.accuracy || 0),
        speed,
        heading: normalizeSpeed(position?.coords?.heading),
        timestamp: new Date(position?.timestamp || Date.now()).toISOString(),
      };
      latestPointRef.current = payload;

      maybeEmitLocation(payload);
      lastDispatchRef.current = { at: Date.now(), point: nextPoint };
      setLastSentAt(new Date().toISOString());
    };

    const handlePositionError = (positionError) => {
      if (positionError?.code === positionError.PERMISSION_DENIED) {
        setPermissionState('denied');
      }
      setError('Unable to capture location. Keep GPS enabled and retry.');
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      handlePosition,
      handlePositionError,
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 1200,
      },
    );

    heartbeatTimerRef.current = window.setInterval(() => {
      const latestPoint = latestPointRef.current;
      if (!latestPoint) return;

      const now = Date.now();
      if (now - (lastDispatchRef.current.at || 0) < STATIONARY_HEARTBEAT_MS) return;

      const heartbeatPayload = {
        ...latestPoint,
        timestamp: new Date().toISOString(),
        heartbeat: true,
      };
      maybeEmitLocation(heartbeatPayload);
      lastDispatchRef.current = {
        at: now,
        point: { lat: latestPoint.lat, lng: latestPoint.lng },
      };
      setLastSentAt(heartbeatPayload.timestamp);
    }, STATIONARY_HEARTBEAT_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && queueRef.current.length > 0) {
        const socket = socketRef.current;
        if (socket?.connected) {
          while (queueRef.current.length > 0) {
            socket.emit('tracking:location', queueRef.current.shift());
          }
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (heartbeatTimerRef.current !== null) {
        window.clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
      queueRef.current = [];
      latestPointRef.current = null;
      setIsTracking(false);
    };
  }, [canRun, isGeolocationSupported]);

  return {
    isSocketConnected,
    isTracking,
    permissionState,
    error: canRun && !isGeolocationSupported ? 'Geolocation is not supported on this device.' : error,
    lastSentAt,
  };
}
