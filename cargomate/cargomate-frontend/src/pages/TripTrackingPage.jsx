import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import TrackingMapPanel from '../components/tracking/TrackingMapPanel';
import TrackingStatusBadge from '../components/tracking/TrackingStatusBadge';
import FloatingTrackingIndicator from '../components/tracking/FloatingTrackingIndicator';
import useTripTrackingStream from '../hooks/useTripTrackingStream';
import {
  getTripTrackingSnapshot,
  markTripCompleted,
} from '../tracking/trackingApi';
import {
  getActiveAuthRole,
  getAuthSession,
} from '../auth/authSession';
import '../components/tracking/tracking.css';

const OFFLINE_STALE_MS = 25_000;

const toStageLabel = (value) =>
  String(value || 'Tracking')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatDateTime = (value) => {
  if (!value) return '--';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '--';
  return parsed.toLocaleString();
};

const resolveViewerSession = () => {
  const activeRole = getActiveAuthRole();
  const candidateOrder = [
    activeRole,
    activeRole === 'agency' ? 'customer' : 'agency',
  ].filter(Boolean);

  for (const role of candidateOrder) {
    const session = getAuthSession(role);
    if (session?.token) {
      return { role, token: session.token };
    }
  }

  const customer = getAuthSession('customer');
  if (customer?.token) return { role: 'customer', token: customer.token };
  const agency = getAuthSession('agency');
  if (agency?.token) return { role: 'agency', token: agency.token };
  return { role: '', token: '' };
};

export default function TripTrackingPage() {
  const { tripId = '' } = useParams();
  const stageRef = useRef('');

  const [snapshot, setSnapshot] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [completing, setCompleting] = useState(false);
  const [clock, setClock] = useState(Date.now());

  const viewer = useMemo(() => resolveViewerSession(), []);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const loadSnapshot = async () => {
      if (!tripId || !viewer.token || !viewer.role) {
        setError('Login required to view live tracking.');
        setIsLoading(false);
        return;
      }
      try {
        setIsLoading(true);
        setError('');
        const payload = await getTripTrackingSnapshot(tripId, { authRole: viewer.role });
        if (!active) return;
        setSnapshot(payload || null);
      } catch (requestError) {
        if (!active) return;
        setError(
          requestError?.response?.data?.detail
          || 'Unable to load trip tracking.',
        );
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadSnapshot();
    return () => {
      active = false;
    };
  }, [tripId, viewer.role, viewer.token]);

  const stream = useTripTrackingStream({
    tripId,
    token: viewer.token,
    role: 'watcher',
    enabled: Boolean(viewer.token && tripId && snapshot?.tracking && !error),
    initialTracking: snapshot?.tracking || null,
  });

  const tracking = stream.tracking || snapshot?.tracking || null;

  const isOnline = useMemo(() => {
    const backendOnline = Boolean(tracking?.isOnline);
    const lastSeen = Date.parse(tracking?.lastSeenAt || '');
    if (!backendOnline) return false;
    if (!Number.isFinite(lastSeen)) return backendOnline;
    return clock - lastSeen <= OFFLINE_STALE_MS;
  }, [clock, tracking?.isOnline, tracking?.lastSeenAt]);

  useEffect(() => {
    const nextStage = String(tracking?.stage || '').toUpperCase();
    if (!nextStage) return;
    if (!stageRef.current) {
      stageRef.current = nextStage;
      return;
    }
    if (stageRef.current !== nextStage) {
      if (nextStage === 'PICKUP_NEAR') {
        setToast('Driver is near pickup location');
      } else if (nextStage === 'PICKUP_ARRIVED') {
        setToast('Driver has arrived at pickup');
      } else if (nextStage === 'COMPLETED') {
        setToast('Trip marked as completed');
      }
      stageRef.current = nextStage;
    }
  }, [tracking?.stage]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleComplete = async () => {
    if (!tripId || completing || viewer.role !== 'agency') return;
    try {
      setCompleting(true);
      await markTripCompleted(tripId, { role: viewer.role });
      setToast('Trip completed');
    } catch (requestError) {
      setToast(
        requestError?.response?.data?.detail
        || requestError?.message
        || 'Unable to complete trip',
      );
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div className="tracking-page">
      {toast && <div className="tracking-toast">{toast}</div>}
      <div className="tracking-card">
        <h1 className="tracking-title">Live Driver Tracking</h1>
        <p className="tracking-subtitle">
          Trip: {tripId || '--'} | Realtime updates via Socket.IO
        </p>

        {isLoading && (
          <p style={{ fontSize: 13, color: '#475569' }}>Loading trip location...</p>
        )}
        {!isLoading && error && (
          <p style={{ fontSize: 13, color: '#b91c1c' }}>{error}</p>
        )}
        {!isLoading && !error && stream.connectionError && (
          <p style={{ fontSize: 13, color: '#b91c1c' }}>{stream.connectionError}</p>
        )}

        {tracking && !error && (
          <>
            <div className="tracking-grid">
              <div className="tracking-tile">
                <div className="tracking-tile-label">Current Stage</div>
                <div className="tracking-tile-value">{toStageLabel(tracking.stage)}</div>
              </div>
              <div className="tracking-tile">
                <div className="tracking-tile-label">Status</div>
                <div className="tracking-tile-value">
                  <TrackingStatusBadge
                    stage={tracking.stage}
                    status={tracking.status}
                    isOnline={isOnline}
                  />
                </div>
              </div>
              <div className="tracking-tile">
                <div className="tracking-tile-label">Last Seen</div>
                <div className="tracking-tile-value">{formatDateTime(tracking.lastSeenAt)}</div>
              </div>
              <div className="tracking-tile">
                <div className="tracking-tile-label">Viewer Socket</div>
                <div className="tracking-tile-value">
                  {stream.isConnected ? 'Connected' : 'Reconnecting...'}
                </div>
              </div>
            </div>

            {!isOnline && stream.isConnected && (
              <p style={{ marginTop: 10, fontSize: 13, color: '#64748b' }}>
                Viewer is connected, but driver location updates are stale. Keep the driver tracking link open with GPS allowed.
              </p>
            )}

            <TrackingMapPanel
              pickup={tracking.pickup}
              drop={tracking.drop}
              driver={tracking.lastLocation}
              isOnline={isOnline}
              heading={Number(tracking?.lastLocation?.heading || 0)}
              googleMapsUrl={tracking.googleMapsUrl}
            />

            {viewer.role === 'agency' && String(tracking.stage || '').toUpperCase() !== 'COMPLETED' && (
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="tracking-quick-btn tracking-quick-btn--success"
                  onClick={handleComplete}
                  disabled={completing}
                >
                  {completing ? 'Completing...' : 'Mark Completed'}
                </button>
              </div>
            )}

            <FloatingTrackingIndicator
              stage={tracking.stage}
              isOnline={isOnline}
              lastSeenAt={tracking.lastSeenAt}
            />
          </>
        )}
      </div>
    </div>
  );
}
