import { useEffect, useMemo, useRef, useState } from 'react';

const PINCODE_LOOKUP_ENDPOINT = 'https://api.postalpincode.in/pincode';
const PINCODE_CACHE = new Map();

const normalizePincode = (value) => String(value || '').replace(/\D/g, '').slice(0, 6);
const cleanText = (value) => String(value || '').trim();

const normalizePostOffices = (postOffices) => (
  (Array.isArray(postOffices) ? postOffices : [])
    .map((office, index) => ({
      id: `${cleanText(office?.Name) || 'area'}-${index}`,
      name: cleanText(office?.Name),
      city: cleanText(office?.District),
      state: cleanText(office?.State),
    }))
    .filter((office) => office.name && office.city && office.state)
);

const extractAreaOptions = (payload) => {
  if (!Array.isArray(payload) || payload.length === 0) {
    return { areaOptions: [], error: 'Invalid PIN code. Please check and retry.' };
  }

  const firstResult = payload[0] || {};
  const status = cleanText(firstResult.Status).toLowerCase();
  if (status !== 'success') {
    return { areaOptions: [], error: 'Invalid PIN code. Please check and retry.' };
  }

  const areaOptions = normalizePostOffices(firstResult.PostOffice);
  if (areaOptions.length === 0) {
    return { areaOptions: [], error: 'No service areas found for this PIN code.' };
  }

  return { areaOptions, error: '' };
};

export default function usePincodeLookup(
  pincode,
  {
    enabled = true,
    debounceMs = 500,
  } = {},
) {
  const [areaOptions, setAreaOptions] = useState([]);
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef(null);

  const resetLookupState = () => {
    setAreaOptions([]);
    setSelectedAreaId('');
    setError('');
    setIsLoading(false);
  };

  useEffect(() => {
    if (!enabled) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      resetLookupState();
      return undefined;
    }

    const normalizedPincode = normalizePincode(pincode);
    if (normalizedPincode.length !== 6) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      resetLookupState();
      return undefined;
    }

    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    const timer = setTimeout(async () => {
      const cachedAreaOptions = PINCODE_CACHE.get(normalizedPincode);
      if (cachedAreaOptions) {
        setAreaOptions(cachedAreaOptions);
        setSelectedAreaId(cachedAreaOptions[0]?.id || '');
        setError('');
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
        setAreaOptions([]);
        setSelectedAreaId('');

        const response = await fetch(`${PINCODE_LOOKUP_ENDPOINT}/${normalizedPincode}`, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
          },
        });

        if (!response.ok) {
          throw new Error(`PIN lookup failed with status ${response.status}`);
        }

        const payload = await response.json();
        const { areaOptions: mappedAreaOptions, error: mappedError } = extractAreaOptions(payload);
        if (!mappedAreaOptions.length) {
          setError(mappedError || 'Unable to fetch PIN details right now.');
          return;
        }

        PINCODE_CACHE.set(normalizedPincode, mappedAreaOptions);
        setAreaOptions(mappedAreaOptions);
        setSelectedAreaId(mappedAreaOptions[0]?.id || '');
      } catch (requestError) {
        if (requestError?.name === 'AbortError') return;
        setAreaOptions([]);
        setSelectedAreaId('');
        setError('Unable to fetch PIN details right now.');
      } finally {
        setIsLoading(false);
      }
    }, debounceMs);

    return () => {
      clearTimeout(timer);
    };
  }, [debounceMs, enabled, pincode]);

  useEffect(() => () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const selectedArea = useMemo(() => {
    if (!areaOptions.length || !selectedAreaId) return null;
    return areaOptions.find((area) => area.id === selectedAreaId) || areaOptions[0];
  }, [areaOptions, selectedAreaId]);

  return {
    areaOptions,
    selectedAreaId,
    setSelectedAreaId,
    selectedArea,
    area: selectedArea?.name || '',
    city: selectedArea?.city || '',
    state: selectedArea?.state || '',
    isLoading,
    error,
    isValid: areaOptions.length > 0 && !error,
  };
}
