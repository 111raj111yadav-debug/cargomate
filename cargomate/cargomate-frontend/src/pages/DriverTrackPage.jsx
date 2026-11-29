import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import useDriverTrackingEngine from '../hooks/useDriverTrackingEngine';
import { getDriverTrackingBootstrap } from '../tracking/trackingApi';
import '../components/tracking/tracking.css';

const formatStage = (value) =>
  String(value || 'Starting')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());

export default function DriverTrackPage() {
  const { tripId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const [bootstrap, setBootstrap] = useState(null);
  const [error, setError] = useState('');
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [openedNavigation, setOpenedNavigation] = useState(false);

  const token = useMemo(
    () => String(searchParams.get('token') || '').trim(),
    [searchParams],
  );

  useEffect(() => {
    let active = true;

    const load = async () => {
      if (!tripId || !token) {
        setError('Tracking link is invalid or expired.');
        setIsBootstrapping(false);
        return;
      }
      try {
        setIsBootstrapping(true);
        setError('');
        const payload = await getDriverTrackingBootstrap(tripId, token);
        if (!active) return;
        setBootstrap(payload || null);
      } catch (requestError) {
        if (!active) return;
        setError(
          requestError?.response?.data?.detail
          || 'Unable to start driver tracking.',
        );
      } finally {
        if (active) {
          setIsBootstrapping(false);
        }
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [token, tripId]);

  const tracking = bootstrap?.tracking || null;
  const googleMapsUrl = String(tracking?.googleMapsUrl || '').trim();

  useEffect(() => {
    if (!googleMapsUrl || openedNavigation || isBootstrapping) return;
    const timer = setTimeout(() => {
      try {
        window.open(googleMapsUrl, '_blank', 'noopener,noreferrer');
        setOpenedNavigation(true);
      } catch {
        setOpenedNavigation(false);
      }
    }, 2400);
    return () => clearTimeout(timer);
  }, [googleMapsUrl, isBootstrapping, openedNavigation]);

  const engine = useDriverTrackingEngine({
    tripId,
    token,
    enabled: Boolean(tracking && !error),
  });

  return (
    <div className="tracking-page">
      <div className="tracking-card" style={{ maxWidth: 720 }}>
        <h1 className="tracking-title">CargoMate Driver Tracking</h1>
        <p className="tracking-subtitle">
          Starting navigation. Please allow location access to continue live tracking.
        </p>

        <div className="tracking-grid">
          <div className="tracking-tile">
            <div className="tracking-tile-label">Trip</div>
            <div className="tracking-tile-value">{tripId || '--'}</div>
          </div>
          <div className="tracking-tile">
            <div className="tracking-tile-label">Stage</div>
            <div className="tracking-tile-value">{formatStage(tracking?.stage)}</div>
          </div>
          <div className="tracking-tile">
            <div className="tracking-tile-label">Socket</div>
            <div className="tracking-tile-value">
              {engine.isSocketConnected ? 'Connected' : 'Reconnecting...'}
            </div>
          </div>
          <div className="tracking-tile">
            <div className="tracking-tile-label">GPS Permission</div>
            <div className="tracking-tile-value">
              {String(engine.permissionState || 'prompt').toUpperCase()}
            </div>
          </div>
        </div>

        {isBootstrapping && (
          <p style={{ fontSize: 13, color: '#475569' }}>Preparing trip navigation...</p>
        )}
        {googleMapsUrl && !openedNavigation && !isBootstrapping && !error && (
          <p style={{ fontSize: 13, color: '#475569' }}>
            Opening Google Maps in a new tab...
          </p>
        )}
        {engine.error && (
          <p style={{ fontSize: 13, color: '#b91c1c' }}>{engine.error}</p>
        )}
        {error && (
          <p style={{ fontSize: 13, color: '#b91c1c' }}>{error}</p>
        )}
        {googleMapsUrl && (
          <a href={googleMapsUrl} target="_blank" rel="noreferrer" className="tracking-quick-btn">
            Open Navigation
          </a>
        )}
      </div>
    </div>
  );
}
