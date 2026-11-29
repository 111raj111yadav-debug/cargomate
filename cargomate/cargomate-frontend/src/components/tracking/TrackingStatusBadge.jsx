import './tracking.css';

const normalize = (value) => String(value || '').trim().toUpperCase();

const STAGE_META = {
  PICKUP_NEAR: { label: 'Driver Near Pickup', tone: 'near' },
  PICKUP_ARRIVED: { label: 'Driver Arrived', tone: 'arrived' },
  COMPLETED: { label: 'Completed', tone: 'default' },
  DRIVER_EN_ROUTE: { label: 'En Route', tone: 'default' },
  IN_TRANSIT: { label: 'In Transit', tone: 'default' },
};

export default function TrackingStatusBadge({
  stage,
  isOnline = true,
  status,
}) {
  if (!isOnline) {
    return (
      <span className="tracking-badge tracking-badge--offline">
        <span className="tracking-badge-dot" />
        Offline
      </span>
    );
  }

  const normalizedStage = normalize(stage || status);
  const meta = STAGE_META[normalizedStage] || {
    label: String(stage || status || 'Tracking'),
    tone: 'default',
  };

  return (
    <span className={`tracking-badge tracking-badge--${meta.tone}`}>
      <span className="tracking-badge-dot" />
      {meta.label}
    </span>
  );
}
