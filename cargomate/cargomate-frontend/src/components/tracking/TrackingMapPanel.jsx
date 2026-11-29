import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import LiveDriverMarker from './LiveDriverMarker';
import './tracking.css';

const INDIA_CENTER = [22.9734, 78.6569];

const toLatLng = (point) => {
  const lat = Number(point?.lat);
  const lng = Number(point?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lat, lng];
};

const createPinIcon = (kind) =>
  L.divIcon({
    className: '',
    html: `<div class="tracking-pin ${kind}"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

function MapBoundsController({ points }) {
  const map = useMap();

  useEffect(() => {
    const valid = (points || []).filter(
      (point) => Array.isArray(point) && point.length === 2,
    );
    if (!valid.length) return;
    if (valid.length === 1) {
      map.setView(valid[0], 13, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(valid);
    map.fitBounds(bounds, { padding: [28, 28], animate: true });
  }, [map, points]);

  return null;
}

export default function TrackingMapPanel({
  pickup,
  drop,
  driver,
  isOnline = true,
  heading = 0,
  googleMapsUrl = '',
}) {
  const pickupPosition = toLatLng(pickup);
  const dropPosition = toLatLng(drop);
  const driverPosition = toLatLng(driver);

  const allPoints = useMemo(
    () => [pickupPosition, dropPosition, driverPosition].filter(Boolean),
    [driverPosition, dropPosition, pickupPosition],
  );

  const center = allPoints[0] || INDIA_CENTER;

  return (
    <div className="tracking-map-shell">
      <MapContainer center={center} zoom={5} className="tracking-map" scrollWheelZoom>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {pickupPosition && (
          <Marker position={pickupPosition} icon={createPinIcon('pickup')} />
        )}
        {dropPosition && (
          <Marker position={dropPosition} icon={createPinIcon('drop')} />
        )}
        {driverPosition && (
          <LiveDriverMarker
            position={{ lat: driverPosition[0], lng: driverPosition[1] }}
            isOnline={isOnline}
            heading={heading}
          />
        )}
        <MapBoundsController points={allPoints} />
      </MapContainer>

      <div className="tracking-map-footer">
        <span style={{ fontSize: 12, color: '#64748b' }}>
          Pickup (green) · Drop (orange) · Driver (blue)
        </span>
        {googleMapsUrl && (
          <a
            className="tracking-quick-btn"
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open in Google Maps
          </a>
        )}
      </div>
    </div>
  );
}
