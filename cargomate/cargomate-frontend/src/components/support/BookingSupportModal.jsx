import React, { useEffect, useState } from 'react';
import { InlineLoader } from '../loaders/LogisticsLoader';
import './BookingSupportModal.css';

const readOnlyValue = (value) => String(value || '').trim() || 'Not available';

const resolveCounterpartyTitle = (role) => (
  String(role || '').trim().toLowerCase() === 'agency' ? 'Agency Details' : 'Customer Details'
);

export default function BookingSupportModal({
  isOpen,
  loading = false,
  submitting = false,
  context = null,
  onClose,
  onSubmit,
}) {
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (isOpen) {
      setMessage('');
    }
  }, [isOpen, context?.booking?.id]);

  if (!isOpen) return null;

  const booking = context?.booking || {};
  const oppositeParty = context?.oppositeParty || {};

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || loading || submitting) return;
    onSubmit(trimmed);
  };

  return (
    <div className="booking-support-modal__overlay" onClick={onClose}>
      <div className="booking-support-modal__dialog" onClick={(event) => event.stopPropagation()}>
        <div className="booking-support-modal__header">
          <div>
            <h3 className="booking-support-modal__title">Help &amp; Support</h3>
            <p className="booking-support-modal__subtitle">
              Share your completed trip issue directly with admin.
            </p>
          </div>
          <button type="button" className="booking-support-modal__close" onClick={onClose}>
            x
          </button>
        </div>

        {loading ? (
          <div className="booking-support-modal__loader">
            <InlineLoader label="Loading support details..." size="sm" />
          </div>
        ) : (
          <form className="booking-support-modal__form" onSubmit={handleSubmit}>
            <div className="booking-support-modal__section">
              <div className="booking-support-modal__section-title">Trip Summary</div>
              <div className="booking-support-modal__grid">
                <label className="booking-support-modal__field">
                  <span>Booking ID</span>
                  <input readOnly value={readOnlyValue(booking.id ? `#${String(booking.id).slice(0, 8).toUpperCase()}` : '')} />
                </label>
                <label className="booking-support-modal__field">
                  <span>Route</span>
                  <input
                    readOnly
                    value={readOnlyValue(
                      booking.route || `${booking.fromCity || '-'} -> ${booking.toCity || '-'}`,
                    )}
                  />
                </label>
              </div>
            </div>

            <div className="booking-support-modal__section">
              <div className="booking-support-modal__section-title">
                {resolveCounterpartyTitle(oppositeParty.role)}
              </div>
              <div className="booking-support-modal__grid">
                <label className="booking-support-modal__field">
                  <span>Name</span>
                  <input readOnly value={readOnlyValue(oppositeParty.name)} />
                </label>
                <label className="booking-support-modal__field">
                  <span>Contact Person</span>
                  <input readOnly value={readOnlyValue(oppositeParty.contactName || oppositeParty.name)} />
                </label>
                <label className="booking-support-modal__field">
                  <span>Email</span>
                  <input readOnly value={readOnlyValue(oppositeParty.email)} />
                </label>
                <label className="booking-support-modal__field">
                  <span>Mobile</span>
                  <input readOnly value={readOnlyValue(oppositeParty.mobile)} />
                </label>
              </div>
            </div>

            <div className="booking-support-modal__section">
              <label className="booking-support-modal__field booking-support-modal__field-full">
                <span>Message To Admin</span>
                <textarea
                  rows="4"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Explain your issue clearly so admin can review and resolve it."
                  disabled={submitting}
                />
              </label>
            </div>

            <div className="booking-support-modal__actions">
              <button type="button" className="booking-support-modal__btn booking-support-modal__btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="booking-support-modal__btn booking-support-modal__btn-primary"
                disabled={submitting || !message.trim()}
              >
                {submitting ? 'Sending...' : 'Send To Admin'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
