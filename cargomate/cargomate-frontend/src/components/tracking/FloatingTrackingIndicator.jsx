import './tracking.css';

const toStageLabel = (value) =>
  String(value || 'Tracking')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatTime = (value) => {
  if (!value) return '--';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '--';
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export default function FloatingTrackingIndicator({
  stage,
  isOnline,
  lastSeenAt,
}) {
  return (
    <div className="tracking-float-indicator" aria-live="polite">
      <div className="tracking-float-row">
        <span className="tracking-float-status">
          <span className={`tracking-float-dot ${!isOnline ? 'is-offline' : ''}`} />
          {isOnline ? 'Live' : 'Offline'}
        </span>
        <span>{toStageLabel(stage)}</span>
      </div>
      <div className="tracking-float-row">
        <span>Last update</span>
        <span>{formatTime(lastSeenAt)}</span>
      </div>
    </div>
  );
}
