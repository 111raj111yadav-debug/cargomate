import React, { useEffect, useRef, useState } from 'react';
import { subscribeApiLoading } from '../../api/api';
import { getAuthSnapshot, subscribeAuthState } from '../../auth/authSession';
import './LogisticsLoader.css';

const TruckIcon = () => (
  <svg
    className="cm-loader-truck-icon"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path d="M3 6.5H13V14H3V6.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M13 9H17L20.5 12V14H13V9Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M7 17.5C8.10457 17.5 9 16.6046 9 15.5C9 14.3954 8.10457 13.5 7 13.5C5.89543 13.5 5 14.3954 5 15.5C5 16.6046 5.89543 17.5 7 17.5Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M17 17.5C18.1046 17.5 19 16.6046 19 15.5C19 14.3954 18.1046 13.5 17 13.5C15.8954 13.5 15 14.3954 15 15.5C15 16.6046 15.8954 17.5 17 17.5Z" stroke="currentColor" strokeWidth="1.8" />
    <path d="M9 15.5H15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const GlobalTruckLoader = () => {
  const [isActive, setIsActive] = useState(false);
  const isActiveRef = useRef(false);
  const shownAtRef = useRef(0);
  const hideTimerRef = useRef(null);
  const bootLoaderArmedRef = useRef(false);
  const bootLoaderConsumedRef = useRef(false);
  const MIN_VISIBLE_MS = 520;

  useEffect(() => {
    const hasAnyAuthSession = () => {
      const snapshot = getAuthSnapshot();
      return Object.values(snapshot?.sessions || {}).some((session) => Boolean(session?.token));
    };

    bootLoaderArmedRef.current = hasAnyAuthSession();
    bootLoaderConsumedRef.current = false;

    const showLoader = () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (!isActiveRef.current) {
        isActiveRef.current = true;
        shownAtRef.current = Date.now();
        setIsActive(true);
      }
    };

    const hideLoader = () => {
      if (!isActiveRef.current) return;
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }

      const elapsed = Date.now() - shownAtRef.current;
      const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);
      hideTimerRef.current = setTimeout(() => {
        isActiveRef.current = false;
        setIsActive(false);
        hideTimerRef.current = null;
        shownAtRef.current = 0;
      }, remaining);
    };

    const unsubscribeApiLoading = subscribeApiLoading((busy) => {
      if (busy) {
        if (!bootLoaderArmedRef.current || bootLoaderConsumedRef.current) {
          return;
        }
        bootLoaderConsumedRef.current = true;
        showLoader();
      } else {
        hideLoader();
        if (bootLoaderConsumedRef.current) {
          bootLoaderArmedRef.current = false;
        }
      }
    });

    const unsubscribeAuthState = subscribeAuthState((snapshot, detail) => {
      if (detail?.type === 'login') {
        bootLoaderArmedRef.current = true;
        bootLoaderConsumedRef.current = false;
        return;
      }

      const hasSession = Object.values(snapshot?.sessions || {}).some((session) => Boolean(session?.token));
      if (!hasSession) {
        bootLoaderArmedRef.current = false;
        bootLoaderConsumedRef.current = false;
      }
    });

    return () => {
      unsubscribeApiLoading();
      unsubscribeAuthState();
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, []);

  return (
    <div className={`cm-global-loader ${isActive ? 'cm-global-loader-active' : ''}`} aria-hidden={!isActive}>
      <div className="cm-global-loader-glass" role="status" aria-live="polite">
        <div className="cm-loader-ring" />
        <div className="cm-loader-core">
          <TruckIcon />
        </div>
      </div>
    </div>
  );
};

export const InlineLoader = ({
  label = 'Loading...',
  size = 'md',
}) => (
  <div className={`cm-inline-loader cm-inline-loader-${size}`} role="status" aria-live="polite">
    <span className="cm-inline-spinner" aria-hidden="true" />
    <span className="cm-inline-label">{label}</span>
  </div>
);
