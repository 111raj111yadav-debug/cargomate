import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';
import './tracking.css';

const DEFAULT_DURATION_MS = 900;

const toCoord = (point) => {
  const lat = Number(point?.lat);
  const lng = Number(point?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
};

const createDriverIcon = (isOnline, heading) => {
  const safeHeading = Number.isFinite(Number(heading)) ? Number(heading) : 0;
  return L.divIcon({
    className: '',
    html: `<div class="tracking-driver-marker ${isOnline ? '' : 'offline'}" style="transform: rotate(${safeHeading}deg);">▲</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
};

export default function LiveDriverMarker({
  position,
  isOnline = true,
  heading = 0,
  durationMs = DEFAULT_DURATION_MS,
}) {
  const map = useMap();
  const markerRef = useRef(null);
  const rafRef = useRef(0);

  useEffect(() => () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const next = toCoord(position);
    if (!next) return;

    if (!markerRef.current) {
      markerRef.current = L.marker([next.lat, next.lng], {
        icon: createDriverIcon(isOnline, heading),
        pane: 'markerPane',
      }).addTo(map);
      return;
    }

    const marker = markerRef.current;
    marker.setIcon(createDriverIcon(isOnline, heading));
    const from = marker.getLatLng();
    const to = L.latLng(next.lat, next.lng);

    if (from.distanceTo(to) < 1) {
      marker.setLatLng(to);
      return;
    }

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
    }

    const startAt = performance.now();
    const startLat = from.lat;
    const startLng = from.lng;
    const deltaLat = to.lat - startLat;
    const deltaLng = to.lng - startLng;

    const step = (ts) => {
      const progress = Math.min((ts - startAt) / durationMs, 1);
      marker.setLatLng([
        startLat + deltaLat * progress,
        startLng + deltaLng * progress,
      ]);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = 0;
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [durationMs, heading, isOnline, map, position]);

  return null;
}
