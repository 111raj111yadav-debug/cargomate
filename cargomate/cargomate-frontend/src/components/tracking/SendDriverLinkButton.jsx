import { useMemo, useState } from 'react';
import { createDriverTrackingLink } from '../../tracking/trackingApi';
import './tracking.css';

const WHATSAPP_ENDPOINT = 'https://wa.me/';

const buildWhatsappUrl = (trackingLink) => {
  const message = encodeURIComponent(
    `CargoMate driver tracking link:\n${trackingLink}`,
  );
  return `${WHATSAPP_ENDPOINT}?text=${message}`;
};

export default function SendDriverLinkButton({
  tripId,
  role = 'agency',
  onLinkReady,
}) {
  const [trackingLink, setTrackingLink] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const hasLink = useMemo(() => Boolean(trackingLink), [trackingLink]);

  const handleGenerate = async () => {
    if (!tripId || loading) return;
    try {
      setLoading(true);
      setError('');
      const result = await createDriverTrackingLink(tripId, { role });
      const nextLink = String(result?.trackingLink || '').trim();
      if (!nextLink) {
        setError('Unable to create link');
        return;
      }
      setTrackingLink(nextLink);
      if (typeof onLinkReady === 'function') {
        onLinkReady(nextLink);
      }
    } catch (requestError) {
      setError(
        requestError?.response?.data?.detail
        || requestError?.message
        || 'Unable to create link',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!trackingLink) return;
    try {
      await navigator.clipboard.writeText(trackingLink);
    } catch {
      setError('Copy failed');
    }
  };

  return (
    <div className="tracking-quick-actions">
      <button
        type="button"
        className="tracking-quick-btn tracking-quick-btn--primary"
        onClick={handleGenerate}
        disabled={loading}
      >
        {loading ? 'Creating...' : hasLink ? 'Regenerate Link' : 'Send Driver Link'}
      </button>
      {hasLink && (
        <>
          <button
            type="button"
            className="tracking-quick-btn"
            onClick={handleCopy}
          >
            Copy
          </button>
          <a
            href={buildWhatsappUrl(trackingLink)}
            target="_blank"
            rel="noreferrer"
            className="tracking-quick-btn tracking-quick-btn--success"
          >
            WhatsApp
          </a>
        </>
      )}
      {error && (
        <span style={{ fontSize: 12, color: '#b91c1c' }}>{error}</span>
      )}
    </div>
  );
}
