import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../shared/config/runtime';

const uniqueUrls = (values) => [...new Set(values.filter(Boolean))];

const buildEndpointCandidates = (pathSuffix) => {
  const normalizedBase = API_BASE_URL.replace(/\/$/, '');
  const withoutApiBase = normalizedBase.replace(/\/api$/i, '');
  const withApiBase = /\/api$/i.test(normalizedBase) ? normalizedBase : `${normalizedBase}/api`;
  return uniqueUrls([
    `${normalizedBase}${pathSuffix}`,
    `${withoutApiBase}${pathSuffix}`,
    `${withApiBase}${pathSuffix}`,
  ]);
};

const GOOGLE_AUTOCOMPLETE_ENDPOINTS = buildEndpointCandidates('/utils/google/places/autocomplete');
const GOOGLE_PLACE_DETAILS_ENDPOINTS = buildEndpointCandidates('/utils/google/places/details');

const normalizeSuggestions = (payload, limit) => {
  if (!Array.isArray(payload)) return [];
  return payload
    .slice(0, limit)
    .map((item) => {
      const placeId = String(item?.place_id || '').trim();
      const label = String(item?.description || '').trim();
      if (!placeId || !label) return null;
      return {
        id: placeId,
        placeId,
        label,
      };
    })
    .filter(Boolean);
};

const toResolvedSuggestion = (inputSuggestion, payload) => {
  const placeId = String(
    payload?.place_id
    || inputSuggestion?.placeId
    || inputSuggestion?.id
    || '',
  ).trim();
  const label = String(
    payload?.label
    || inputSuggestion?.label
    || '',
  ).trim();
  const lat = Number(payload?.lat);
  const lng = Number(payload?.lng);
  const address = payload?.address && typeof payload.address === 'object' ? payload.address : {};
  if (!placeId || !label || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return {
    id: placeId,
    placeId,
    label,
    lat,
    lng,
    lon: lng,
    address,
  };
};

const fetchWithEndpointFallback = async (endpoints, configureParams, options = {}) => {
  for (let index = 0; index < endpoints.length; index += 1) {
    const endpoint = endpoints[index];
    const requestUrl = new URL(endpoint);
    if (typeof configureParams === 'function') {
      configureParams(requestUrl.searchParams);
    }
    const response = await fetch(requestUrl.toString(), options);
    if (response.status === 404 && index < endpoints.length - 1) {
      continue;
    }
    return response;
  }
  return null;
};

const readResponseDetail = async (response) => {
  if (!response) return '';
  try {
    const payload = await response.clone().json();
    if (typeof payload?.detail === 'string' && payload.detail.trim()) {
      return payload.detail.trim();
    }
  } catch {
    // ignore json parse failures
  }
  try {
    const text = await response.clone().text();
    return String(text || '').trim();
  } catch {
    return '';
  }
};

export default function useGooglePlacesAutocomplete(
  query,
  {
    enabled = true,
    debounceMs = 400,
    minChars = 2,
    limit = 5,
  } = {},
) {
  const [suggestions, setSuggestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const detailsCacheRef = useRef(new Map());
  const serviceUnavailableRef = useRef(false);
  const serviceUnavailableMessageRef = useRef('Google Maps service is unavailable');

  useEffect(() => {
    if (!enabled) {
      setSuggestions([]);
      setError('');
      setIsLoading(false);
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      return undefined;
    }

    const normalizedQuery = String(query || '').trim();
    if (normalizedQuery.length < minChars) {
      setSuggestions([]);
      setError('');
      setIsLoading(false);
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      return undefined;
    }

    const timer = setTimeout(async () => {
      if (serviceUnavailableRef.current) {
        setSuggestions([]);
        setError(serviceUnavailableMessageRef.current);
        setIsLoading(false);
        return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        setIsLoading(true);
        setError('');
        const response = await fetchWithEndpointFallback(
          GOOGLE_AUTOCOMPLETE_ENDPOINTS,
          (params) => {
            params.set('q', normalizedQuery);
            params.set('limit', String(limit));
            params.set('country', 'in');
          },
          {
          method: 'GET',
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'Accept-Language': 'en',
          },
          },
        );

        if (!response || !response.ok) {
          const status = response?.status || 0;
          if (status === 404) {
            serviceUnavailableRef.current = true;
            serviceUnavailableMessageRef.current = 'Address service route not found. Restart backend with latest server.py.';
            setSuggestions([]);
            setError('Address service route not found. Restart backend with latest server.py.');
            return;
          }
          if (status === 503) {
            const detail = (await readResponseDetail(response)) || 'Google Maps service is unavailable';
            serviceUnavailableRef.current = true;
            serviceUnavailableMessageRef.current = detail;
            setSuggestions([]);
            setError(detail);
            return;
          }
          throw new Error(`Google autocomplete request failed with status ${status}`);
        }

        const payload = await response.json();
        setSuggestions(normalizeSuggestions(payload, limit));
      } catch (requestError) {
        if (requestError?.name === 'AbortError') return;
        setSuggestions([]);
        setError('');
      } finally {
        setIsLoading(false);
      }
    }, debounceMs);

    return () => {
      clearTimeout(timer);
    };
  }, [debounceMs, enabled, limit, minChars, query]);

  useEffect(() => () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const clearSuggestions = () => {
    setSuggestions([]);
    setError('');
  };

  const resolveSuggestion = async (suggestion) => {
    const placeId = String(suggestion?.placeId || suggestion?.id || '').trim();
    if (!placeId) return null;

    if (detailsCacheRef.current.has(placeId)) {
      return detailsCacheRef.current.get(placeId);
    }

    try {
      const response = await fetchWithEndpointFallback(
        GOOGLE_PLACE_DETAILS_ENDPOINTS,
        (params) => {
          params.set('placeId', placeId);
        },
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'Accept-Language': 'en',
          },
        },
      );

      if (!response || !response.ok) {
        return null;
      }
      const payload = await response.json();
      const resolved = toResolvedSuggestion(suggestion, payload);
      if (!resolved) return null;
      detailsCacheRef.current.set(placeId, resolved);
      return resolved;
    } catch {
      return null;
    }
  };

  return {
    suggestions,
    isLoading,
    error,
    clearSuggestions,
    resolveSuggestion,
  };
}
