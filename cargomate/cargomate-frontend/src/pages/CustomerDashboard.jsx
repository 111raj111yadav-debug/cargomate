import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import './CustomerDashboard.css';
import useGooglePlacesAutocomplete from '../hooks/useGooglePlacesAutocomplete';
import usePincodeLookup from '../hooks/usePincodeLookup';
import { InlineLoader } from '../components/loaders/LogisticsLoader';
import BookingSupportModal from '../components/support/BookingSupportModal';
import { createBookingSupportRequest, getBookingSupportContext } from '../support/supportApi';
import {
  clearAuthSession,
  getAuthSession,
  setActiveAuthRole,
  subscribeAuthState,
} from '../auth/authSession';

const normalizeProfileStatus = (value) => {
  const normalized = String(value || '').toLowerCase();
  return ['approved', 'pending', 'rejected', 'not_submitted'].includes(normalized)
    ? normalized
    : 'not_submitted';
};

const cleanText = (value) => {
  const normalized = String(value || '').trim();
  return normalized || '';
};

const getInitial = (value) => {
  const normalized = cleanText(value);
  return normalized ? normalized[0].toUpperCase() : 'C';
};

const getCustomerProfilePhotoRequestKey = (profile) => {
  const profilePhoto = profile?.documents?.profilePhoto;
  return [
    cleanText(profile?.customerUserId),
    cleanText(profilePhoto?.fileId),
    cleanText(profilePhoto?.uploadedAt),
    cleanText(profile?.updatedAt),
  ]
    .filter(Boolean)
    .join(':');
};

const normalizePincode = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.slice(0, 6);
};

const extractAddressPartsFromSuggestion = (suggestion) => {
  const address = suggestion?.address || {};
  const city = cleanText(
    address.city
    || address.town
    || address.village
    || address.municipality
    || address.suburb
    || address.county
    || address.state_district,
  );
  const state = cleanText(
    address.state
    || address.region
    || address.province
    || address.union_territory,
  );
  const pincode = normalizePincode(address.postcode);
  return { city, state, pincode };
};

const ICONS = {
  brandTruck: '\u{1F69A}',
  bell: '\u{1F514}',
  search: '\u{1F50D}',
  package: '\u{1F4E6}',
  truck: '\u{1F69B}',
  check: '\u2705',
  money: '\u{1F4B0}',
  pin: '\u{1F4CD}',
  calendar: '\u{1F4C5}',
  star: '\u2B50',
  close: '\u2715',
  phone: '\u{1F4F1}',
  card: '\u{1F4B3}',
  bank: '\u{1F3E6}',
  tick: '\u2713',
};

const SYMBOLS = {
  rupee: '\u20B9',
  arrow: '\u2192',
  bullet: '\u2022',
};

const CARGO_TYPE_OPTIONS = [
  'General Goods',
  'Electronics',
  'Perishables',
  'Furniture',
  'Industrial Equipment',
  'Raw Materials',
  'Other',
];

const BOOKING_FLOW_STEPS = [
  { id: 'pending', label: 'Pending' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'pickup', label: 'Pickup' },
  { id: 'transit', label: 'Transit' },
  { id: 'completed', label: 'Completed' },
];

const normalizeBookingState = (booking) => {
  const status = String(booking?.status || '').trim().toLowerCase();
  const stage = String(booking?.trackingStage || '').trim().toUpperCase();

  if (status === 'pending' || stage === 'PENDING') return 'pending';
  if (['completed', 'delivered'].includes(status) || stage === 'COMPLETED') return 'completed';
  if (['in_transit', 'in-transit'].includes(status) || stage === 'IN_TRANSIT') return 'transit';
  if (['pickup_started', 'pickup_arrived'].includes(status) || stage === 'PICKUP_ARRIVED') return 'pickup';
  if (
    ['accepted', 'confirmed', 'driver_en_route', 'pickup_near'].includes(status)
    || ['DRIVER_EN_ROUTE', 'PICKUP_NEAR'].includes(stage)
  ) {
    return 'accepted';
  }
  return 'pending';
};

const isCompletedBooking = (booking) => normalizeBookingState(booking) === 'completed';

const BOOKING_FLOW_INDEX_BY_STATE = {
  pending: 0,
  accepted: 1,
  pickup: 2,
  transit: 3,
  completed: 4,
};

const TRUCK_TYPE_ALIAS_MAP = {
  mini: 'mini',
  pickup: 'pickup',
  '14ft': '14ft',
  '17ft': '17ft',
  '22ft': '22ft',
  trailer: 'trailer',
  truck: '17ft',
  container: '22ft',
  tempo: 'pickup',
};

const CARGO_TYPE_TRUCK_FILTER_MAP = {
  'General Goods': [],
  Electronics: ['pickup', '14ft', '17ft', '22ft', 'trailer'],
  Perishables: ['pickup', '14ft', '17ft'],
  Furniture: ['14ft', '17ft', '22ft', 'trailer'],
  'Industrial Equipment': ['17ft', '22ft', 'trailer'],
  'Raw Materials': ['17ft', '22ft', 'trailer'],
  Other: [],
};

const normalizeTruckType = (value) => {
  const normalized = cleanText(value).toLowerCase();
  return TRUCK_TYPE_ALIAS_MAP[normalized] || normalized;
};

const EMPTY_SHIPMENT_FORM = {
  pickupFullAddress: '',
  pickupLat: '',
  pickupLng: '',
  pickupArea: '',
  pickupCity: '',
  pickupState: '',
  pickupPincode: '',
  pickupPhone: '',
  pickupDate: '',
  pickupTimeWindowFrom: '',
  pickupTimeWindowTo: '',
  dropFullAddress: '',
  dropLat: '',
  dropLng: '',
  dropArea: '',
  dropCity: '',
  dropState: '',
  dropPincode: '',
  receiverName: '',
  receiverPhone: '',
  weight: '',
  cargoType: '',
  fragile: false,
  helpersRequired: false,
};

const CustomerDashboard = () => {
  const defaultConfig = {
    background_color: "#f8fafc",
    surface_color: "#ffffff",
    text_color: "#1e293b",
    primary_action_color: "#f97316",
    secondary_action_color: "#64748b",
    font_family: "Inter",
    font_size: 16,
    dashboard_title: "CargoMate",
    welcome_message: "Welcome back, Customer",
    search_title: "Find Available Trucks",
    search_subtitle: "Apply filters by pickup date and cargo type"
  };

  const navigate = useNavigate();
  const [config] = useState({ ...defaultConfig });
  const [bookingsData, setBookingsData] = useState([]);
  const [currentView, setCurrentView] = useState('search');
  const [filterForm, setFilterForm] = useState({
    pickupDate: '',
    cargoType: '',
  });
  const [shipmentForm, setShipmentForm] = useState(EMPTY_SHIPMENT_FORM);
  const [isBooking, setIsBooking] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isVehiclesLoading, setIsVehiclesLoading] = useState(false);
  const [isFilterApplied, setIsFilterApplied] = useState(false);
  const [availableVehicles, setAvailableVehicles] = useState([]);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [profileStatus, setProfileStatus] = useState('not_submitted');
  const [profileMessage, setProfileMessage] = useState('Complete your profile details to continue');
  const [customerProfile, setCustomerProfile] = useState(null);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [supportsProfilePhotoEndpoint, setSupportsProfilePhotoEndpoint] = useState(true);
  const [canBook, setCanBook] = useState(false);
  const [supportModalState, setSupportModalState] = useState({
    open: false,
    loading: false,
    submitting: false,
    booking: null,
    context: null,
  });
  const isBookingModalOpenRef = useRef(false);
  const bookingInFlightRef = useRef(false);
  const profilePhotoObjectUrlRef = useRef(null);
  const pickupAutocompleteRef = useRef(null);
  const dropAutocompleteRef = useRef(null);
  const [pickupAutocompleteOpen, setPickupAutocompleteOpen] = useState(false);
  const [dropAutocompleteOpen, setDropAutocompleteOpen] = useState(false);
  const pickupAutocomplete = useGooglePlacesAutocomplete(shipmentForm.pickupFullAddress, {
    enabled: false,
    debounceMs: 400,
  });
  const dropAutocomplete = useGooglePlacesAutocomplete(shipmentForm.dropFullAddress, {
    enabled: false,
    debounceMs: 400,
  });
  const isPinLookupEnabled = currentView === 'search' && isBookingModalOpen;
  const pickupPincodeLookup = usePincodeLookup(shipmentForm.pickupPincode, {
    enabled: isPinLookupEnabled,
    debounceMs: 500,
  });
  const dropPincodeLookup = usePincodeLookup(shipmentForm.dropPincode, {
    enabled: isPinLookupEnabled,
    debounceMs: 500,
  });
  const normalizedPickupPincode = useMemo(
    () => normalizePincode(shipmentForm.pickupPincode),
    [shipmentForm.pickupPincode],
  );
  const normalizedDropPincode = useMemo(
    () => normalizePincode(shipmentForm.dropPincode),
    [shipmentForm.dropPincode],
  );
  const pendingBookingCount = useMemo(
    () => bookingsData.filter((booking) => booking.status === 'pending').length,
    [bookingsData],
  );
  const visibleBookingCount = useMemo(
    () => bookingsData.length,
    [bookingsData],
  );
  const activeBookingCount = useMemo(
    () => bookingsData.filter((booking) => ['assigned', 'confirmed', 'accepted', 'pickup_started', 'in-transit', 'in_transit'].includes(booking.status)).length,
    [bookingsData],
  );
  const showPickupAutocomplete = currentView === 'search'
    && isBookingModalOpen
    && pickupAutocompleteOpen
    && String(shipmentForm.pickupFullAddress || '').trim().length >= 2
    && (pickupAutocomplete.isLoading || pickupAutocomplete.error || pickupAutocomplete.suggestions.length > 0);
  const showDropAutocomplete = currentView === 'search'
    && isBookingModalOpen
    && dropAutocompleteOpen
    && String(shipmentForm.dropFullAddress || '').trim().length >= 2
    && (dropAutocomplete.isLoading || dropAutocomplete.error || dropAutocomplete.suggestions.length > 0);

  const customFont = config.font_family || defaultConfig.font_family;
  const baseSize = config.font_size || defaultConfig.font_size;
  const backgroundColor = config.background_color || defaultConfig.background_color;
  const surfaceColor = config.surface_color || defaultConfig.surface_color;
  const textColor = config.text_color || defaultConfig.text_color;
  const primaryColor = config.primary_action_color || defaultConfig.primary_action_color;
  const secondaryColor = config.secondary_action_color || defaultConfig.secondary_action_color;

  const showToast = (message, type = "info") => {
    const colors = {
      success: { bg: "#d1fae5", text: "#065f46", border: "#10b981" },
      error: { bg: "#fee2e2", text: "#991b1b", border: "#ef4444" },
      info: { bg: "#dbeafe", text: "#1e40af", border: "#3b82f6" }
    };
    
    const color = colors[type] || colors.info;
    
    const toast = document.createElement('div');
    toast.style.cssText = `
      position: fixed;
      bottom: 24px;
      right: 24px;
      background-color: ${color.bg};
      color: ${color.text};
      padding: 16px 24px;
      border-radius: 8px;
      border: 1px solid ${color.border};
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      font-size: ${baseSize * 0.875}px;
      font-family: ${customFont}, system-ui, -apple-system, sans-serif;
      animation: cdash-slideInRight 0.3s ease;
      z-index: 2000;
      max-width: 400px;
    `;
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'cdash-slideInRight 0.3s ease reverse';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  };

  const profileStatusMeta = {
    approved: { label: 'Profile Verified', className: 'cdash-status-approved' },
    pending: { label: 'Pending Admin Review', className: 'cdash-status-pending' },
    rejected: { label: 'Profile Rejected', className: 'cdash-status-rejected' },
    not_submitted: { label: 'Profile Not Submitted', className: 'cdash-status-not-submitted' }
  };

  const activeProfileStatus = profileStatusMeta[profileStatus] || profileStatusMeta.not_submitted;
  const customerDisplayName = useMemo(
    () => cleanText(customerProfile?.formData?.fullName) || cleanText(customerProfile?.customerName) || 'Customer',
    [customerProfile],
  );
  const customerSubtitle = useMemo(() => {
    const userType = cleanText(customerProfile?.formData?.userType).toLowerCase();
    const businessName = cleanText(customerProfile?.formData?.businessName);
    if (userType === 'business' && businessName) {
      return businessName;
    }
    return cleanText(customerProfile?.formData?.email) || cleanText(customerProfile?.customerEmail) || 'Customer Account';
  }, [customerProfile]);

  // Initial fetch for search view only.
  useEffect(() => {
    const ensureCustomerSession = () => {
      const session = getAuthSession('customer');
      if (!session?.token) return false;
      setActiveAuthRole('customer', { notify: false });
      return true;
    };

    if (!ensureCustomerSession()) {
      navigate('/login', { replace: true });
      return undefined;
    }

    return subscribeAuthState(() => {
      if (!ensureCustomerSession()) {
        navigate('/login', { replace: true });
      }
    });
  }, [navigate]);

  // Polling cadence is intentionally scoped to view/filter controls.
  useEffect(() => {
    let isMounted = true;
    const revokeProfilePhotoUrl = () => {
      if (profilePhotoObjectUrlRef.current) {
        URL.revokeObjectURL(profilePhotoObjectUrlRef.current);
        profilePhotoObjectUrlRef.current = null;
      }
    };

    const clearProfilePhoto = () => {
      revokeProfilePhotoUrl();
      setProfilePhotoUrl('');
    };

    const applyProfilePhotoFromDataUrl = (profile) => {
      const dataUrl = cleanText(profile?.documents?.profilePhoto?.dataUrl);
      if (!dataUrl) {
        clearProfilePhoto();
        return false;
      }
      revokeProfilePhotoUrl();
      setProfilePhotoUrl(dataUrl);
      return true;
    };

    const loadProfilePhotoFallback = async ({ skipGlobalLoading = false } = {}) => {
      try {
        const fallbackResponse = await api.get('/customer/profile', {
          __skipGlobalLoading: skipGlobalLoading,
          params: {
            includeDocuments: true,
            includeDocumentData: true,
          },
        });
        if (!isMounted) return;
        const fallbackProfile = fallbackResponse.data?.profile || null;
        if (fallbackProfile) {
          setCustomerProfile((prev) => ({
            ...(prev || {}),
            ...fallbackProfile,
            documents: fallbackProfile.documents || prev?.documents || {},
          }));
        }
        applyProfilePhotoFromDataUrl(fallbackProfile);
      } catch {
        if (!isMounted) return;
        clearProfilePhoto();
      }
    };

    const loadProfile = async ({ isPolling = false } = {}) => {
      const requestConfig = isPolling ? { __skipGlobalLoading: true } : {};
      try {
        const [statusResult, profileResult, bookingsResult] = await Promise.allSettled([
          api.get('/customer/profile-status', requestConfig),
          api.get('/customer/profile', {
            ...requestConfig,
            params: {
              includeDocuments: true,
              includeDocumentData: false,
            },
          }),
          api.get('/customer/bookings', requestConfig)
        ]);

        if (!isMounted) return;

        let fallbackProfileStatus = 'not_submitted';

        if (profileResult.status === 'fulfilled') {
          const profileData = profileResult.value.data || {};
          const profile = profileData.profile || null;
          const profilePhotoRequestKey = getCustomerProfilePhotoRequestKey(profile);
          setCustomerProfile(profile);
          fallbackProfileStatus = normalizeProfileStatus(
            profileData.verificationStatus || profile?.verificationStatus,
          );

          if (supportsProfilePhotoEndpoint) {
            try {
              const profilePhotoResponse = await api.get('/customer/profile-photo', {
                ...requestConfig,
                params: profilePhotoRequestKey ? { v: profilePhotoRequestKey } : undefined,
                responseType: 'blob',
              });
              if (!isMounted) return;

              const photoBlob = profilePhotoResponse.data;
              const hasPhoto = photoBlob instanceof Blob && photoBlob.size > 0;
              if (!hasPhoto) {
                clearProfilePhoto();
              } else {
                revokeProfilePhotoUrl();
                const objectUrl = URL.createObjectURL(photoBlob);
                profilePhotoObjectUrlRef.current = objectUrl;
                setProfilePhotoUrl(objectUrl);
              }
            } catch (error) {
              if (!isMounted) return;
              if (error?.response?.status === 404) {
                setSupportsProfilePhotoEndpoint(false);
                await loadProfilePhotoFallback({
                  skipGlobalLoading: Boolean(requestConfig.__skipGlobalLoading),
                });
              } else {
                clearProfilePhoto();
              }
            }
          } else {
            if (!applyProfilePhotoFromDataUrl(profile)) {
              await loadProfilePhotoFallback({
                skipGlobalLoading: Boolean(requestConfig.__skipGlobalLoading),
              });
            }
          }
        } else {
          const statusCode = profileResult.reason?.response?.status;
          if (statusCode === 401 || statusCode === 403) {
          clearAuthSession('customer');
          navigate('/login', { replace: true });
            return;
          }
          setCustomerProfile(null);
          clearProfilePhoto();
        }

        if (statusResult.status === 'fulfilled') {
          const statusData = statusResult.value.data || {};
          const normalizedStatus = normalizeProfileStatus(statusData.verificationStatus);
          setProfileStatus(normalizedStatus);
          setProfileMessage(statusData.message || 'Complete your profile details to continue');
          setCanBook(Boolean(statusData.canBook));
        } else {
          const statusCode = statusResult.reason?.response?.status;
          if (statusCode === 401 || statusCode === 403) {
          clearAuthSession('customer');
          navigate('/login', { replace: true });
            return;
          }
          setProfileStatus(fallbackProfileStatus);
          setProfileMessage(
            fallbackProfileStatus === 'approved'
              ? 'Profile verified. You can book transport now.'
              : fallbackProfileStatus === 'pending'
                ? 'Profile submitted. Waiting for admin approval.'
                : fallbackProfileStatus === 'rejected'
                  ? 'Profile rejected. Please update details and resubmit.'
                  : 'Complete your profile details to continue',
          );
          setCanBook(fallbackProfileStatus === 'approved');
        }

        if (bookingsResult.status === 'fulfilled') {
          setBookingsData(Array.isArray(bookingsResult.value.data?.bookings) ? bookingsResult.value.data.bookings : []);
        } else {
          const statusCode = bookingsResult.reason?.response?.status;
          if (statusCode === 401 || statusCode === 403) {
          clearAuthSession('customer');
          navigate('/login', { replace: true });
            return;
          }
          setBookingsData([]);
        }
      } catch (error) {
        const statusCode = error?.response?.status;
        if (statusCode === 401 || statusCode === 403) {
          clearAuthSession('customer');
          navigate('/login', { replace: true });
          return;
        }
      }
    };

    loadProfile();
    const refreshTimer = setInterval(() => {
      void loadProfile({ isPolling: true });
    }, 20000);
    return () => {
      isMounted = false;
      revokeProfilePhotoUrl();
      clearInterval(refreshTimer);
    };
  }, [navigate, supportsProfilePhotoEndpoint]);

  useEffect(() => {
    isBookingModalOpenRef.current = isBookingModalOpen;
  }, [isBookingModalOpen]);

  useEffect(() => {
    if (currentView !== 'search') {
      setPickupAutocompleteOpen(false);
      setDropAutocompleteOpen(false);
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (!isBookingModalOpenRef.current) return;
      const target = event.target;
      if (pickupAutocompleteRef.current && !pickupAutocompleteRef.current.contains(target)) {
        setPickupAutocompleteOpen(false);
      }
      if (dropAutocompleteRef.current && !dropAutocompleteRef.current.contains(target)) {
        setDropAutocompleteOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [currentView]);

  useEffect(() => {
    if (normalizedPickupPincode.length !== 6 || pickupPincodeLookup.error || !pickupPincodeLookup.selectedAreaId) {
      setShipmentForm((prev) => {
        if (!prev.pickupArea && !prev.pickupCity && !prev.pickupState) return prev;
        return { ...prev, pickupArea: '', pickupCity: '', pickupState: '' };
      });
      return;
    }
    if (!pickupPincodeLookup.area || !pickupPincodeLookup.city || !pickupPincodeLookup.state) return;
    setShipmentForm((prev) => {
      if (
        prev.pickupArea === pickupPincodeLookup.area
        && prev.pickupCity === pickupPincodeLookup.city
        && prev.pickupState === pickupPincodeLookup.state
      ) {
        return prev;
      }
      return {
        ...prev,
        pickupArea: pickupPincodeLookup.area,
        pickupCity: pickupPincodeLookup.city,
        pickupState: pickupPincodeLookup.state,
      };
    });
  }, [
    normalizedPickupPincode,
    pickupPincodeLookup.area,
    pickupPincodeLookup.city,
    pickupPincodeLookup.state,
    pickupPincodeLookup.error,
    pickupPincodeLookup.selectedAreaId,
  ]);

  useEffect(() => {
    if (normalizedDropPincode.length !== 6 || dropPincodeLookup.error || !dropPincodeLookup.selectedAreaId) {
      setShipmentForm((prev) => {
        if (!prev.dropArea && !prev.dropCity && !prev.dropState) return prev;
        return { ...prev, dropArea: '', dropCity: '', dropState: '' };
      });
      return;
    }
    if (!dropPincodeLookup.area || !dropPincodeLookup.city || !dropPincodeLookup.state) return;
    setShipmentForm((prev) => {
      if (
        prev.dropArea === dropPincodeLookup.area
        && prev.dropCity === dropPincodeLookup.city
        && prev.dropState === dropPincodeLookup.state
      ) {
        return prev;
      }
      return {
        ...prev,
        dropArea: dropPincodeLookup.area,
        dropCity: dropPincodeLookup.city,
        dropState: dropPincodeLookup.state,
      };
    });
  }, [
    normalizedDropPincode,
    dropPincodeLookup.area,
    dropPincodeLookup.city,
    dropPincodeLookup.state,
    dropPincodeLookup.error,
    dropPincodeLookup.selectedAreaId,
  ]);

  const filteredVehicles = useMemo(() => availableVehicles, [availableVehicles]);

  const updateFilterField = (field, value) => {
    setFilterForm((prev) => ({ ...prev, [field]: value }));
  };

  const updateShipmentField = (field, value) => {
    setShipmentForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'pickupFullAddress') {
        next.pickupLat = '';
        next.pickupLng = '';
      } else if (field === 'dropFullAddress') {
        next.dropLat = '';
        next.dropLng = '';
      }
      return next;
    });
  };

  const resetBookingForm = (overrides = {}) => {
    setShipmentForm({
      ...EMPTY_SHIPMENT_FORM,
      pickupDate: cleanText(filterForm.pickupDate),
      cargoType: cleanText(filterForm.cargoType),
      ...overrides,
    });
  };

  const openBookingModal = (vehicle) => {
    if (!vehicle) return;
    if (!canBook) {
      showToast("Complete your profile and wait for admin approval to book transport", "info");
      return;
    }
    if (Number(vehicle.availableCapacity || 0) <= 0) {
      showToast('Selected truck has no available capacity', 'error');
      return;
    }
    setSelectedVehicle(vehicle);
    resetBookingForm();
    setPickupAutocompleteOpen(false);
    setDropAutocompleteOpen(false);
    setIsBookingModalOpen(true);
  };

  const closeBookingModal = () => {
    setIsBookingModalOpen(false);
    setSelectedVehicle(null);
    setPickupAutocompleteOpen(false);
    setDropAutocompleteOpen(false);
    pickupAutocomplete.clearSuggestions();
    dropAutocomplete.clearSuggestions();
  };

  const handleAddressSuggestionSelect = async (field, suggestion) => {
    const resolver = field === 'pickupFullAddress' ? pickupAutocomplete : dropAutocomplete;
    const resolvedSuggestion = await resolver.resolveSuggestion(suggestion);
    if (!resolvedSuggestion) {
      showToast('Unable to resolve selected address. Please choose another suggestion.', 'error');
      return;
    }

    const parts = extractAddressPartsFromSuggestion(resolvedSuggestion);
    setShipmentForm((prev) => {
      const next = { ...prev, [field]: resolvedSuggestion.label };
      if (field === 'pickupFullAddress') {
        next.pickupLat = String(resolvedSuggestion.lat);
        next.pickupLng = String(resolvedSuggestion.lng);
        next.pickupArea = '';
        next.pickupCity = parts.city || prev.pickupCity || '';
        next.pickupState = parts.state || prev.pickupState || '';
        next.pickupPincode = parts.pincode || prev.pickupPincode || '';
      } else {
        next.dropLat = String(resolvedSuggestion.lat);
        next.dropLng = String(resolvedSuggestion.lng);
        next.dropArea = '';
        next.dropCity = parts.city || prev.dropCity || '';
        next.dropState = parts.state || prev.dropState || '';
        next.dropPincode = parts.pincode || prev.dropPincode || '';
      }
      return next;
    });
    if (field === 'pickupFullAddress') {
      setPickupAutocompleteOpen(false);
      pickupAutocomplete.clearSuggestions();
    } else {
      setDropAutocompleteOpen(false);
      dropAutocomplete.clearSuggestions();
    }
  };

  const validateShipmentForm = () => {
    if (pickupPincodeLookup.isLoading || dropPincodeLookup.isLoading) {
      showToast('Please wait while PIN code details are loading', 'info');
      return false;
    }

    const requiredFields = [
      ['pickupFullAddress', 'source (pickup) address'],
      ['pickupPhone', 'pickup phone'],
      ['pickupDate', 'pickup date'],
      ['pickupTimeWindowFrom', 'pickup time window start'],
      ['pickupTimeWindowTo', 'pickup time window end'],
      ['dropFullAddress', 'destination (drop) address'],
      ['receiverName', 'receiver name'],
      ['receiverPhone', 'receiver phone'],
      ['weight', 'cargo weight'],
      ['cargoType', 'cargo type'],
    ];

    for (const [key, label] of requiredFields) {
      if (!cleanText(shipmentForm[key])) {
        showToast(`Please enter ${label}`, 'error');
        return false;
      }
    }

    const numericWeight = Number(shipmentForm.weight);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0) {
      showToast('Enter a valid cargo weight', 'error');
      return false;
    }
    if (shipmentForm.pickupTimeWindowFrom > shipmentForm.pickupTimeWindowTo) {
      showToast('Pickup time window is invalid', 'error');
      return false;
    }
    const pickupPincode = normalizePincode(shipmentForm.pickupPincode);
    const dropPincode = normalizePincode(shipmentForm.dropPincode);
    if (pickupPincode && pickupPincode.length !== 6) {
      showToast('Pickup pincode must be 6 digits when provided', 'error');
      return false;
    }
    if (dropPincode && dropPincode.length !== 6) {
      showToast('Drop pincode must be 6 digits when provided', 'error');
      return false;
    }
    return true;
  };

  const applyCargoTypeFilter = (vehicles, cargoType) => {
    const selectedCargoType = cleanText(cargoType);
    if (!selectedCargoType) return vehicles;
    const allowedTruckTypes = CARGO_TYPE_TRUCK_FILTER_MAP[selectedCargoType] || [];
    if (allowedTruckTypes.length === 0) return vehicles;
    return vehicles.filter((vehicle) => {
      const vehicleType = normalizeTruckType(vehicle.truckType || vehicle.type || vehicle.vehicleType);
      return allowedTruckTypes.includes(vehicleType);
    });
  };

  const fetchAllTransports = async ({ silent = false } = {}) => {
    try {
      if (!silent) setIsVehiclesLoading(true);
      const response = await api.get('/customer/transports', {
        __skipGlobalLoading: silent,
        __authRole: 'customer',
      });
      setAvailableVehicles(Array.isArray(response.data?.vehicles) ? response.data.vehicles : []);
      setIsFilterApplied(false);
    } catch (error) {
      const statusCode = error?.response?.status;
      if (statusCode === 401 || statusCode === 403) {
        clearAuthSession('customer');
        navigate('/login', { replace: true });
        return;
      }
      if (!silent) {
        showToast(error?.response?.data?.detail || 'Unable to load transports', 'error');
      }
    } finally {
      if (!silent) setIsVehiclesLoading(false);
    }
  };

  const getFilterParams = () => {
    const params = {};
    const pickupDate = cleanText(filterForm.pickupDate);
    const cargoType = cleanText(filterForm.cargoType);
    if (pickupDate) params.pickupDate = pickupDate;
    return { params, cargoType, error: null };
  };

  const showAllTrucks = () => {
    setFilterForm({ pickupDate: '', cargoType: '' });
    void fetchAllTransports({ silent: false });
  };

  const findMatchedTrucks = async ({ silent = false } = {}) => {
    const { params, cargoType, error } = getFilterParams();
    if (error) {
      if (!silent) showToast(error, 'error');
      return;
    }
    const hasFilters = Boolean(cleanText(filterForm.pickupDate) || cleanText(filterForm.cargoType));
    if (!hasFilters) {
      await fetchAllTransports({ silent });
      return;
    }

    try {
      if (!silent) setIsSearching(true);
      const response = await api.get('/customer/transports', {
        __skipGlobalLoading: silent,
        __authRole: 'customer',
        params,
      });
      const vehicles = Array.isArray(response.data?.vehicles) ? response.data.vehicles : [];
      const filteredByCargoType = applyCargoTypeFilter(vehicles, cargoType);
      setAvailableVehicles(filteredByCargoType);
      setIsFilterApplied(true);
      if (!silent && filteredByCargoType.length === 0) {
        showToast('No matching trucks found for selected filters', 'info');
      }
    } catch (error) {
      const statusCode = error?.response?.status;
      if (statusCode === 401 || statusCode === 403) {
        clearAuthSession('customer');
        navigate('/login', { replace: true });
        return;
      }
      if (!silent) {
        showToast(error?.response?.data?.detail || 'Unable to find matching trucks', 'error');
      }
    } finally {
      if (!silent) setIsSearching(false);
    }
  };

  useEffect(() => {
    if (currentView !== 'search') return undefined;
    void fetchAllTransports();
    return undefined;
  }, [currentView]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (currentView !== 'search') return undefined;
    let isMounted = true;

    const timer = setInterval(() => {
      if (!isMounted) return;
      if (isFilterApplied) {
        void findMatchedTrucks({ silent: true });
      } else {
        void fetchAllTransports({ silent: true });
      }
    }, 20000);

    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  // Polling dependency list intentionally excludes function references.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentView,
    isFilterApplied,
    filterForm.pickupDate,
    filterForm.cargoType,
  ]);

  const switchView = (view) => {
    setCurrentView(view);
    if (view !== 'search') {
      closeBookingModal();
    }
  };

  const bookTransport = async () => {
    if (bookingInFlightRef.current || isBooking) {
      return;
    }
    const vehicle = selectedVehicle;
    if (!vehicle) {
      showToast('Please select a truck first', 'error');
      return;
    }
    if (bookingsData.length >= 999) {
      showToast("Maximum limit of 999 bookings reached", "error");
      return;
    }
    if (!canBook) {
      showToast("Complete your profile and wait for admin approval to book transport", "info");
      return;
    }
    if (!validateShipmentForm()) return;

    const numericWeight = Number(shipmentForm.weight);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0) {
      showToast('Enter a valid cargo weight', 'error');
      return;
    }
    if (numericWeight > Number(vehicle.availableCapacity || 0)) {
      showToast(`Weight exceeds available capacity of ${vehicle.availableCapacity} kg`, "error");
      return;
    }

    bookingInFlightRef.current = true;
    setIsBooking(true);
    try {
      const response = await api.post('/customer/bookings', {
        vehicleId: vehicle.id,
        cargoWeight: numericWeight,
        weight: numericWeight,
        cargoType: shipmentForm.cargoType,
        pickupFullAddress: shipmentForm.pickupFullAddress,
        pickupArea: shipmentForm.pickupArea,
        pickupCity: shipmentForm.pickupCity,
        pickupState: shipmentForm.pickupState,
        pickupPincode: normalizePincode(shipmentForm.pickupPincode),
        pickupLat: shipmentForm.pickupLat,
        pickupLng: shipmentForm.pickupLng,
        pickupPhone: shipmentForm.pickupPhone,
        pickupDate: shipmentForm.pickupDate,
        pickupTimeWindowFrom: shipmentForm.pickupTimeWindowFrom,
        pickupTimeWindowTo: shipmentForm.pickupTimeWindowTo,
        dropFullAddress: shipmentForm.dropFullAddress,
        dropArea: shipmentForm.dropArea,
        dropCity: shipmentForm.dropCity,
        dropState: shipmentForm.dropState,
        dropPincode: normalizePincode(shipmentForm.dropPincode),
        dropLat: shipmentForm.dropLat,
        dropLng: shipmentForm.dropLng,
        receiverName: shipmentForm.receiverName,
        receiverPhone: shipmentForm.receiverPhone,
        fragile: Boolean(shipmentForm.fragile),
        helpersRequired: Boolean(shipmentForm.helpersRequired),
      });

      const createdBooking = response.data?.booking;
      if (createdBooking) {
        setBookingsData((prev) => [createdBooking, ...prev]);
      }

      setAvailableVehicles((prev) => prev.map((item) => {
        if (item.id !== vehicle.id) return item;
        return {
          ...item,
          availableCapacity: Math.max((item.availableCapacity || 0) - numericWeight, 0),
          status: Math.max((item.availableCapacity || 0) - numericWeight, 0) <= 0 ? 'unavailable' : item.status,
        };
      }));

      showToast("Shipment request submitted. Waiting for agency acceptance.", "success");
      closeBookingModal();
      setCurrentView('bookings');
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        clearAuthSession('customer');
        navigate('/login', { replace: true });
        return;
      }
      const detail = error?.response?.data?.detail;
      if (Array.isArray(detail) && detail.length > 0) {
        const parsedDetailMessage = detail
          .map((item) => item?.msg || item?.message || '')
          .filter(Boolean)
          .join(', ');
        showToast(parsedDetailMessage || "Unable to create booking", "error");
      } else if (typeof detail === 'string' && detail.trim()) {
        showToast(detail, "error");
      } else {
        showToast("Unable to create booking", "error");
      }
    } finally {
      setIsBooking(false);
      bookingInFlightRef.current = false;
    }
  };

  const deleteBooking = async (booking) => {
    if (!booking?.id) return;
    const ok = window.confirm('Are you sure you want to delete this shipment booking?');
    if (!ok) return;

    try {
      const response = await api.delete(`/customer/bookings/${booking.id}`);
      const payload = response.data || {};
      const restoredCapacityKg = Number(payload.restoredCapacityKg || booking.cargoWeight || 0);
      const hasUpdatedVehicleCapacity = payload.vehicleAvailableSpace !== null
        && payload.vehicleAvailableSpace !== undefined
        && Number.isFinite(Number(payload.vehicleAvailableSpace));
      const updatedVehicleCapacity = hasUpdatedVehicleCapacity
        ? Number(payload.vehicleAvailableSpace)
        : null;
      const targetVehicleId = payload.vehicleId || booking.vehicleId;

      setBookingsData((prev) => prev.filter((item) => item.id !== booking.id));
      if (targetVehicleId) {
        setAvailableVehicles((prev) => prev.map((vehicle) => {
          if (vehicle.id !== targetVehicleId) return vehicle;
          if (hasUpdatedVehicleCapacity) {
            return { ...vehicle, availableCapacity: Math.max(Number(updatedVehicleCapacity), 0) };
          }
          const nextCapacity = Math.min(
            Number(vehicle.capacity || 0),
            Number(vehicle.availableCapacity || 0) + Math.max(restoredCapacityKg, 0),
          );
          return { ...vehicle, availableCapacity: Math.max(nextCapacity, 0) };
        }));
      }
      showToast('Your shipment booking cancelled successfully', 'success');
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
          clearAuthSession('customer');
          navigate('/login', { replace: true });
        return;
      }
      if (status === 404) {
        showToast('Delete API not available. Restart backend server once and try again.', 'error');
        return;
      }
      showToast(error?.response?.data?.detail || 'Unable to delete booking', 'error');
    }
  };

  const closeSupportModal = () => {
    setSupportModalState({
      open: false,
      loading: false,
      submitting: false,
      booking: null,
      context: null,
    });
  };

  const openSupportModal = async (booking) => {
    if (!booking?.id) return;
    setSupportModalState({
      open: true,
      loading: true,
      submitting: false,
      booking,
      context: null,
    });

    try {
      const context = await getBookingSupportContext(booking.id, {
        role: 'customer',
        skipGlobalLoading: true,
      });
      setSupportModalState((prev) => ({
        ...prev,
        loading: false,
        context,
      }));
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        clearAuthSession('customer');
        navigate('/login', { replace: true });
        return;
      }
      closeSupportModal();
      showToast(error?.response?.data?.detail || 'Unable to load support details', 'error');
    }
  };

  const submitSupportRequest = async (message) => {
    if (!supportModalState.booking?.id || supportModalState.submitting) return;

    try {
      setSupportModalState((prev) => ({
        ...prev,
        submitting: true,
      }));
      const response = await createBookingSupportRequest(supportModalState.booking.id, {
        role: 'customer',
        message,
        skipGlobalLoading: true,
      });
      showToast(response?.message || 'Support request sent to admin', 'success');
      closeSupportModal();
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        clearAuthSession('customer');
        navigate('/login', { replace: true });
        return;
      }
      setSupportModalState((prev) => ({
        ...prev,
        submitting: false,
      }));
      showToast(error?.response?.data?.detail || 'Unable to send support request', 'error');
    }
  };

  const calculateTotalSpent = () => {
    return bookingsData
      .filter((booking) => booking.status !== 'pending')
      .reduce((total, booking) => total + booking.totalAmount, 0)
      .toLocaleString();
  };

  const handleNotifications = () => {
    if (pendingBookingCount > 0) {
      showToast(`You have ${pendingBookingCount} pending request(s) waiting for agency acceptance`, "info");
      return;
    }
    if (activeBookingCount > 0) {
      showToast(`You have ${activeBookingCount} active booking(s)`, "info");
    } else {
      showToast("No new notifications", "info");
    }
  };

  const getPincodeFeedback = (normalizedPincodeValue, lookupState) => {
    if (lookupState.isLoading) {
      return { text: 'Fetching area, city and state...', tone: 'info' };
    }
    if (normalizedPincodeValue.length === 6 && lookupState.error) {
      return { text: lookupState.error, tone: 'error' };
    }
    if (normalizedPincodeValue.length === 6 && lookupState.isValid) {
      return {
        text: `${lookupState.areaOptions.length} area(s) found. Area, city and state auto-filled.`,
        tone: 'success',
      };
    }
    return { text: 'Enter a 6-digit PIN code to auto-fill area, city and state.', tone: 'muted' };
  };

  const pickupPincodeFeedback = getPincodeFeedback(normalizedPickupPincode, pickupPincodeLookup);
  const dropPincodeFeedback = getPincodeFeedback(normalizedDropPincode, dropPincodeLookup);

  return (
    <div 
      id="cdash-app"
      className="cdash-container"
      style={{
        backgroundColor: backgroundColor,
        fontFamily: `${customFont}, system-ui, -apple-system, sans-serif`,
        color: textColor
      }}
    >
      {/* Header */}
      <header className="cdash-header" style={{ backgroundColor: surfaceColor }}>
        <div className="cdash-header-content">
          <div className="cdash-header-top">
            <div className="cdash-brand">
              <div style={{ fontSize: `${baseSize * 2}px` }}>{ICONS.brandTruck}</div>
              <div>
                <h1 className="cdash-brand-title" style={{ fontSize: `${baseSize * 1.75}px`, color: textColor }}>
                  {config.dashboard_title || defaultConfig.dashboard_title}
                </h1>
                <p className="cdash-brand-subtitle" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>
                  {config.welcome_message || defaultConfig.welcome_message}
                </p>
              </div>
            </div>
            <div className="cdash-header-actions">
              <span className={`cdash-status-pill cdash-status-pill-header ${activeProfileStatus.className}`}>
                {activeProfileStatus.label}
              </span>
              <button
                onClick={handleNotifications}
                className="cdash-notification-btn"
                type="button"
              >
                <span style={{ fontSize: `${baseSize * 1.5}px` }}>{ICONS.bell}</span>
                {(pendingBookingCount > 0 || activeBookingCount > 0) && (
                  <span className="cdash-notification-dot" style={{ backgroundColor: primaryColor }}></span>
                )}
              </button>

              <button
                type="button"
                className="cdash-user-chip"
                onClick={() => navigate('/customer/customerprofile')}
                aria-label="Open customer profile"
              >
                <span
                  className="cdash-user-chip-avatar"
                  style={profilePhotoUrl ? undefined : { background: `linear-gradient(135deg, ${primaryColor}, #dc2626)` }}
                >
                  {profilePhotoUrl ? (
                    <img
                      src={profilePhotoUrl}
                      alt={`${customerDisplayName} profile`}
                      className="cdash-user-chip-avatar-image"
                    />
                  ) : (
                    getInitial(customerDisplayName)
                  )}
                </span>
                <span className="cdash-user-chip-meta">
                  <span className="cdash-user-chip-name" style={{ fontSize: `${baseSize * 1.05}px`, color: textColor }}>
                    {customerDisplayName}
                  </span>
                  <span className="cdash-user-chip-subtitle" style={{ fontSize: `${baseSize * 0.8}px`, color: secondaryColor }}>
                    {customerSubtitle}
                  </span>
                </span>
              </button>
            </div>
          </div>

          <div className="cdash-profile-status">
            <span className="cdash-status-text">{profileMessage}</span>
          </div>

          {/* Navigation Tabs */}
          <nav className="cdash-nav-tabs">
            <div 
              className={`cdash-nav-tab ${currentView === 'search' ? 'cdash-active' : ''}`}
              onClick={() => switchView('search')}
              style={{ fontSize: `${baseSize}px`, color: currentView === 'search' ? primaryColor : secondaryColor }}
            >
              {ICONS.search} Create Shipment Request
            </div>
            <div 
              className={`cdash-nav-tab ${currentView === 'bookings' ? 'cdash-active' : ''}`}
              onClick={() => switchView('bookings')}
              style={{ fontSize: `${baseSize}px`, color: currentView === 'bookings' ? primaryColor : secondaryColor }}
            >
              {ICONS.package} My Bookings {visibleBookingCount > 0 && `(${visibleBookingCount})`}
            </div>
            
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="cdash-main">
        {currentView === 'search' && (
          <div className="cdash-search-view">
            {/* Stats Overview */}
            <div className="cdash-stats-grid">
              <div className="cdash-stat-card cdash-stat-purple" style={{ fontSize: `${baseSize * 1.5}px` }}>
                <div className="cdash-stat-icon">{ICONS.package}</div>
                <div className="cdash-stat-value" style={{ fontSize: `${baseSize * 1.75}px` }}>{visibleBookingCount}</div>
                <div className="cdash-stat-label" style={{ fontSize: `${baseSize * 0.875}px` }}>Total Bookings</div>
              </div>
              
              <div className="cdash-stat-card cdash-stat-orange" style={{ fontSize: `${baseSize * 1.5}px` }}>
                <div className="cdash-stat-icon">{ICONS.truck}</div>
                <div className="cdash-stat-value" style={{ fontSize: `${baseSize * 1.75}px` }}>{availableVehicles.length}</div>
                <div className="cdash-stat-label" style={{ fontSize: `${baseSize * 0.875}px` }}>Available Vehicles</div>
              </div>
              
              <div className="cdash-stat-card cdash-stat-green" style={{ fontSize: `${baseSize * 1.5}px` }}>
                <div className="cdash-stat-icon">{ICONS.check}</div>
                <div className="cdash-stat-value" style={{ fontSize: `${baseSize * 1.75}px` }}>{bookingsData.filter(b => b.status === 'delivered').length}</div>
                <div className="cdash-stat-label" style={{ fontSize: `${baseSize * 0.875}px` }}>Completed Trips</div>
              </div>
              
              <div className="cdash-stat-card cdash-stat-blue" style={{ fontSize: `${baseSize * 1.5}px` }}>
                <div className="cdash-stat-icon">{ICONS.money}</div>
                <div className="cdash-stat-value" style={{ fontSize: `${baseSize * 1.75}px` }}>{SYMBOLS.rupee}{calculateTotalSpent()}</div>
                <div className="cdash-stat-label" style={{ fontSize: `${baseSize * 0.875}px` }}>Total Spent</div>
              </div>
            </div>

            {/* Search Section */}
            <div className="cdash-search-section" style={{ backgroundColor: surfaceColor }}>
              <div className="cdash-section-header">
                <h2 className="cdash-section-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>
                  {config.search_title || defaultConfig.search_title}
                </h2>
                <p className="cdash-section-subtitle" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>
                  {config.search_subtitle || defaultConfig.search_subtitle}
                </p>
              </div>

              <div className="cdash-search-filters cdash-search-filters-compact">
                <div>
                  <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                    Pickup Date
                  </label>
                  <input
                    type="date"
                    value={filterForm.pickupDate}
                    onChange={(e) => updateFilterField('pickupDate', e.target.value)}
                    className="cdash-input-field"
                    style={{ fontSize: `${baseSize}px` }}
                  />
                </div>
                <div>
                  <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                    Cargo Type
                  </label>
                  <select
                    value={filterForm.cargoType}
                    onChange={(e) => updateFilterField('cargoType', e.target.value)}
                    className="cdash-input-field"
                    style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                  >
                    <option value="">All cargo types</option>
                    {CARGO_TYPE_OPTIONS.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cdash-filter-actions">
                <button 
                  onClick={() => { void findMatchedTrucks(); }}
                  className="cdash-btn cdash-btn-primary"
                  style={{ fontSize: `${baseSize}px`, backgroundColor: primaryColor }}
                  disabled={isSearching}
                >
                  {isSearching ? 'Applying Filters...' : 'Apply Filters'}
                </button>
                <button 
                  onClick={showAllTrucks}
                  className="cdash-btn cdash-btn-secondary"
                  style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor, color: textColor }}
                >
                  Show All Trucks
                </button>
              </div>
            </div>

            {/* Available Vehicles */}
            <div className="cdash-vehicles-section">
              <div className="cdash-vehicles-header">
                <h3 className="cdash-vehicles-title" style={{ fontSize: `${baseSize * 1.25}px`, color: textColor }}>
                  {isFilterApplied ? 'Filtered Trucks' : 'All Available Trucks'} {filteredVehicles.length > 0 && `(${filteredVehicles.length})`}
                </h3>
              </div>

              {(isSearching || isVehiclesLoading) ? (
                <div className="cdash-empty-state" style={{ backgroundColor: surfaceColor }}>
                  <InlineLoader label={isFilterApplied ? 'Applying filters...' : 'Loading available trucks...'} />
                </div>
              ) : filteredVehicles.length === 0 ? (
                <div className="cdash-empty-state" style={{ backgroundColor: surfaceColor }}>
                  <div className="cdash-empty-icon" style={{ fontSize: `${baseSize * 4}px` }}>{ICONS.truck}</div>
                  <h4 className="cdash-empty-title" style={{ fontSize: `${baseSize * 1.25}px`, color: textColor }}>
                    {isFilterApplied ? 'No Matched Trucks' : 'No Trucks Available'}
                  </h4>
                  <p className="cdash-empty-text" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>
                    {isFilterApplied
                      ? 'Update filters and try again, or click "Show All Trucks".'
                      : 'No active transport capacity is available right now.'}
                  </p>
                </div>
              ) : (
                <div className="cdash-vehicles-grid">
                  {filteredVehicles.map(vehicle => (
                    <VehicleCard 
                      key={vehicle.id}
                      vehicle={vehicle}
                      baseSize={baseSize}
                      surfaceColor={surfaceColor}
                      backgroundColor={backgroundColor}
                      textColor={textColor}
                      primaryColor={primaryColor}
                      secondaryColor={secondaryColor}
                      canBook={canBook}
                      isBooking={isBooking}
                      onBook={openBookingModal}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {isBookingModalOpen && selectedVehicle && (
          <div className="cdash-booking-modal-backdrop" onClick={closeBookingModal}>
            <div
              className="cdash-booking-modal"
              style={{ backgroundColor: surfaceColor }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="cdash-booking-modal-header">
                <div>
                  <h3 className="cdash-booking-modal-title">Complete Shipment Details</h3>
                  <p className="cdash-booking-modal-subtitle">
                    Truck: {selectedVehicle.vehicleNumber} {'\u2022'} Type: {selectedVehicle.type}
                  </p>
                </div>
                <button
                  type="button"
                  className="cdash-booking-modal-close"
                  onClick={closeBookingModal}
                  aria-label="Close booking form"
                >
                  {ICONS.close}
                </button>
              </div>

              <div className="cdash-booking-form-shell rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <p className="cdash-booking-form-caption text-xs text-slate-500">
                  Quick add shipment details. Area, city and state are auto-filled from PIN code.
                </p>

                <div className="cdash-search-filters cdash-booking-grid gap-3 sm:gap-4">
                  <div className="cdash-booking-section-title">Pickup</div>

                  <div className="cdash-autocomplete-wrapper" ref={pickupAutocompleteRef}>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup Address
                    </label>
                    <input
                      type="text"
                      placeholder="Full pickup address"
                      value={shipmentForm.pickupFullAddress}
                      onChange={(e) => {
                        updateShipmentField('pickupFullAddress', e.target.value);
                        setPickupAutocompleteOpen(true);
                      }}
                      onFocus={() => setPickupAutocompleteOpen(true)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                      autoComplete="off"
                    />
                    {showPickupAutocomplete && (
                      <div className="cdash-autocomplete-dropdown">
                        {pickupAutocomplete.isLoading && (
                          <div className="cdash-autocomplete-state">Searching locations in India...</div>
                        )}
                        {!pickupAutocomplete.isLoading && pickupAutocomplete.error && (
                          <div className="cdash-autocomplete-state cdash-autocomplete-state-error">
                            {pickupAutocomplete.error}
                          </div>
                        )}
                        {!pickupAutocomplete.isLoading && !pickupAutocomplete.error && pickupAutocomplete.suggestions.map((suggestion) => (
                          <button
                            key={`${suggestion.id}-${suggestion.label}`}
                            type="button"
                            className="cdash-autocomplete-option"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => handleAddressSuggestionSelect('pickupFullAddress', suggestion)}
                          >
                            {suggestion.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup Pincode
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit pincode"
                      value={shipmentForm.pickupPincode}
                      onChange={(e) => {
                        const nextPincode = normalizePincode(e.target.value);
                        setShipmentForm((prev) => {
                          if (prev.pickupPincode === nextPincode) return prev;
                          return {
                            ...prev,
                            pickupPincode: nextPincode,
                            pickupArea: '',
                            pickupCity: '',
                            pickupState: '',
                          };
                        });
                      }}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                    <p className={`cdash-input-feedback cdash-input-feedback-${pickupPincodeFeedback.tone}`}>
                      {pickupPincodeFeedback.text}
                    </p>
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup Area
                    </label>
                    <select
                      value={pickupPincodeLookup.selectedAreaId}
                      onChange={(e) => pickupPincodeLookup.setSelectedAreaId(e.target.value)}
                      className="cdash-input-field rounded-xl border-slate-200"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                      disabled={
                        pickupPincodeLookup.isLoading
                        || normalizedPickupPincode.length !== 6
                        || pickupPincodeLookup.areaOptions.length === 0
                      }
                    >
                      <option value="">
                        {normalizedPickupPincode.length === 6
                          ? 'Select pickup area'
                          : 'Enter 6-digit pincode first'}
                      </option>
                      {pickupPincodeLookup.areaOptions.map((area) => (
                        <option key={area.id} value={area.id}>
                          {area.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup City
                    </label>
                    <input
                      type="text"
                      placeholder="Auto-filled from pincode"
                      value={shipmentForm.pickupCity}
                      readOnly
                      className="cdash-input-field cdash-input-readonly"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup State
                    </label>
                    <input
                      type="text"
                      placeholder="Auto-filled from pincode"
                      value={shipmentForm.pickupState}
                      readOnly
                      className="cdash-input-field cdash-input-readonly"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup Phone
                    </label>
                    <input
                      type="tel"
                      placeholder="Pickup contact phone"
                      value={shipmentForm.pickupPhone}
                      onChange={(e) => updateShipmentField('pickupPhone', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px` }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup Date
                    </label>
                    <input
                      type="date"
                      value={shipmentForm.pickupDate}
                      onChange={(e) => updateShipmentField('pickupDate', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px` }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup Window From
                    </label>
                    <input
                      type="time"
                      value={shipmentForm.pickupTimeWindowFrom}
                      onChange={(e) => updateShipmentField('pickupTimeWindowFrom', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px` }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Pickup Window To
                    </label>
                    <input
                      type="time"
                      value={shipmentForm.pickupTimeWindowTo}
                      onChange={(e) => updateShipmentField('pickupTimeWindowTo', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px` }}
                    />
                  </div>

                  <div className="cdash-booking-section-title">Drop</div>

                  <div className="cdash-autocomplete-wrapper" ref={dropAutocompleteRef}>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Drop Address
                    </label>
                    <input
                      type="text"
                      placeholder="Full drop address"
                      value={shipmentForm.dropFullAddress}
                      onChange={(e) => {
                        updateShipmentField('dropFullAddress', e.target.value);
                        setDropAutocompleteOpen(true);
                      }}
                      onFocus={() => setDropAutocompleteOpen(true)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                      autoComplete="off"
                    />
                    {showDropAutocomplete && (
                      <div className="cdash-autocomplete-dropdown">
                        {dropAutocomplete.isLoading && (
                          <div className="cdash-autocomplete-state">Searching locations in India...</div>
                        )}
                        {!dropAutocomplete.isLoading && dropAutocomplete.error && (
                          <div className="cdash-autocomplete-state cdash-autocomplete-state-error">
                            {dropAutocomplete.error}
                          </div>
                        )}
                        {!dropAutocomplete.isLoading && !dropAutocomplete.error && dropAutocomplete.suggestions.map((suggestion) => (
                          <button
                            key={`${suggestion.id}-${suggestion.label}`}
                            type="button"
                            className="cdash-autocomplete-option"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => handleAddressSuggestionSelect('dropFullAddress', suggestion)}
                          >
                            {suggestion.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Drop Pincode
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit pincode"
                      value={shipmentForm.dropPincode}
                      onChange={(e) => {
                        const nextPincode = normalizePincode(e.target.value);
                        setShipmentForm((prev) => {
                          if (prev.dropPincode === nextPincode) return prev;
                          return {
                            ...prev,
                            dropPincode: nextPincode,
                            dropArea: '',
                            dropCity: '',
                            dropState: '',
                          };
                        });
                      }}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                    <p className={`cdash-input-feedback cdash-input-feedback-${dropPincodeFeedback.tone}`}>
                      {dropPincodeFeedback.text}
                    </p>
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Drop Area
                    </label>
                    <select
                      value={dropPincodeLookup.selectedAreaId}
                      onChange={(e) => dropPincodeLookup.setSelectedAreaId(e.target.value)}
                      className="cdash-input-field rounded-xl border-slate-200"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                      disabled={
                        dropPincodeLookup.isLoading
                        || normalizedDropPincode.length !== 6
                        || dropPincodeLookup.areaOptions.length === 0
                      }
                    >
                      <option value="">
                        {normalizedDropPincode.length === 6
                          ? 'Select drop area'
                          : 'Enter 6-digit pincode first'}
                      </option>
                      {dropPincodeLookup.areaOptions.map((area) => (
                        <option key={area.id} value={area.id}>
                          {area.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Drop City
                    </label>
                    <input
                      type="text"
                      placeholder="Auto-filled from pincode"
                      value={shipmentForm.dropCity}
                      readOnly
                      className="cdash-input-field cdash-input-readonly"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Drop State
                    </label>
                    <input
                      type="text"
                      placeholder="Auto-filled from pincode"
                      value={shipmentForm.dropState}
                      readOnly
                      className="cdash-input-field cdash-input-readonly"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Receiver Name
                    </label>
                    <input
                      type="text"
                      placeholder="Receiver full name"
                      value={shipmentForm.receiverName}
                      onChange={(e) => updateShipmentField('receiverName', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Receiver Phone
                    </label>
                    <input
                      type="tel"
                      placeholder="Receiver contact phone"
                      value={shipmentForm.receiverPhone}
                      onChange={(e) => updateShipmentField('receiverPhone', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                  </div>

                  <div className="cdash-booking-section-title">Cargo</div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Cargo Weight (kg)
                    </label>
                    <input
                      type="number"
                      placeholder="e.g., 1000"
                      value={shipmentForm.weight}
                      onChange={(e) => updateShipmentField('weight', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    />
                  </div>

                  <div>
                    <label className="cdash-input-label" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                      Cargo Type
                    </label>
                    <select
                      value={shipmentForm.cargoType}
                      onChange={(e) => updateShipmentField('cargoType', e.target.value)}
                      className="cdash-input-field"
                      style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor }}
                    >
                      <option value="">Select cargo type</option>
                      {CARGO_TYPE_OPTIONS.map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="cdash-shipment-toggle-row">
                <label className="cdash-shipment-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(shipmentForm.fragile)}
                    onChange={(e) => updateShipmentField('fragile', e.target.checked)}
                  />
                  Fragile
                </label>
                <label className="cdash-shipment-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(shipmentForm.helpersRequired)}
                    onChange={(e) => updateShipmentField('helpersRequired', e.target.checked)}
                  />
                  Helpers Required
                </label>
              </div>

              <div className="cdash-filter-actions">
                <button
                  type="button"
                  onClick={bookTransport}
                  className="cdash-btn cdash-btn-primary"
                  style={{ fontSize: `${baseSize}px`, backgroundColor: primaryColor }}
                  disabled={isBooking}
                >
                  {isBooking ? 'Submitting...' : 'Confirm Booking'}
                </button>
                <button
                  type="button"
                  onClick={closeBookingModal}
                  className="cdash-btn cdash-btn-secondary"
                  style={{ fontSize: `${baseSize}px`, backgroundColor: backgroundColor, color: textColor }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {currentView === 'bookings' && (
          <BookingsView 
            bookingsData={bookingsData}
            baseSize={baseSize}
            surfaceColor={surfaceColor}
            backgroundColor={backgroundColor}
            textColor={textColor}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
            switchView={switchView}
            onDeleteBooking={deleteBooking}
            onOpenSupport={openSupportModal}
          />
        )}

        
      </main>
      <BookingSupportModal
        isOpen={supportModalState.open}
        loading={supportModalState.loading}
        submitting={supportModalState.submitting}
        context={supportModalState.context}
        onClose={closeSupportModal}
        onSubmit={submitSupportRequest}
      />
    </div>
  );
};

// Vehicle Card Component
const VehicleCard = ({ vehicle, baseSize, surfaceColor, backgroundColor, textColor, primaryColor, secondaryColor, canBook, isBooking, onBook }) => {
  const capacityPercentage = vehicle.capacity
    ? ((vehicle.capacity - vehicle.availableCapacity) / vehicle.capacity) * 100
    : 0;
  const isBookDisabled = !canBook || vehicle.availableCapacity <= 0 || isBooking;
  const driverName = cleanText(vehicle.driverName) || 'Driver';
  const operatingCities = Array.isArray(vehicle.operatingCities) && vehicle.operatingCities.length > 0
    ? vehicle.operatingCities.join(', ')
    : [vehicle.fromCity, vehicle.toCity].filter(Boolean).join(', ');
  const availableFromDate = vehicle.availableFromDate || vehicle.departureDate || '-';
  const availableUntilDate = vehicle.availableUntilDate || 'Open';
  
  return (
    <div className="cdash-vehicle-card" style={{ backgroundColor: surfaceColor }}>
      <div className="cdash-vehicle-header">
        <div>
          <div className="cdash-vehicle-icon" style={{ fontSize: `${baseSize * 2}px` }}>{ICONS.truck}</div>
          <h4 className="cdash-vehicle-type" style={{ fontSize: `${baseSize * 1.125}px`, color: textColor }}>{vehicle.type}</h4>
          <p className="cdash-vehicle-number" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>{vehicle.vehicleNumber}</p>
        </div>
        <div className="cdash-vehicle-price">
          <div className="cdash-price-value" style={{ fontSize: `${baseSize * 1.5}px`, color: primaryColor }}>{SYMBOLS.rupee}{vehicle.pricePerKg}</div>
          <div className="cdash-price-unit" style={{ fontSize: `${baseSize * 0.75}px`, color: secondaryColor }}>per kg</div>
        </div>
      </div>

      <div className="cdash-vehicle-route" style={{ backgroundColor: backgroundColor }}>
        <div className="cdash-route-item" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
          <span style={{ fontSize: `${baseSize * 1.125}px` }}>{ICONS.pin}</span>
          Operating: {operatingCities || '-'}
        </div>
        <div className="cdash-route-date" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>
          <span style={{ fontSize: `${baseSize * 1.125}px` }}>{ICONS.calendar}</span>
          Available: {availableFromDate} {SYMBOLS.arrow} {availableUntilDate}
        </div>
      </div>

      {/* Driver Info */}
      <div className="cdash-driver-info">
        <div className="cdash-driver-avatar" style={{ background: `linear-gradient(135deg, ${primaryColor}, #dc2626)`, fontSize: `${baseSize}px` }}>
          {driverName.charAt(0)}
        </div>
        <div className="cdash-driver-details">
          <div className="cdash-driver-name" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
            {driverName}
          </div>
          <div className="cdash-driver-rating">
            <span className="cdash-rating-star">{ICONS.star}</span>
            <span className="cdash-rating-value" style={{ fontSize: `${baseSize * 0.75}px`, color: textColor }}>{vehicle.driverRating}</span>
            <span className="cdash-rating-separator" style={{ fontSize: `${baseSize * 0.75}px`, color: secondaryColor }}>{SYMBOLS.bullet}</span>
            <span className="cdash-driver-experience" style={{ fontSize: `${baseSize * 0.75}px`, color: secondaryColor }}>{vehicle.driverExperience}</span>
          </div>
        </div>
      </div>

      {/* Capacity */}
      <div className="cdash-capacity-section">
        <div className="cdash-capacity-header" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
          <span>Available Capacity</span>
          <span>{vehicle.availableCapacity}/{vehicle.capacity} kg</span>
        </div>
        <div className="cdash-capacity-bar">
          <div className="cdash-capacity-fill" style={{ width: `${capacityPercentage}%`, background: `linear-gradient(90deg, ${primaryColor}, #dc2626)` }}></div>
        </div>
      </div>

      {/* Features */}
      <div className="cdash-features">
        {(Array.isArray(vehicle.features) ? vehicle.features : []).map((feature, idx) => (
          <span key={idx} className="cdash-feature-tag" style={{ backgroundColor: backgroundColor, fontSize: `${baseSize * 0.75}px`, color: textColor }}>
            {ICONS.tick} {feature}
          </span>
        ))}
      </div>

      <button 
        onClick={() => onBook(vehicle)}
        className="cdash-btn cdash-btn-primary"
        style={{ fontSize: `${baseSize}px`, backgroundColor: primaryColor }}
        disabled={isBookDisabled}
        title={!canBook ? 'Profile verification required' : ''}
      >
        {isBooking ? 'Submitting...' : 'Select Truck'}
      </button>
    </div>
  );
};

const BookingFlow = ({ booking }) => {
  const state = normalizeBookingState(booking);
  const activeStepIndex = BOOKING_FLOW_INDEX_BY_STATE[state] ?? 0;

  return (
    <div className="cdash-booking-flow" aria-label="Booking lifecycle">
      {BOOKING_FLOW_STEPS.map((step, index) => {
        const isActive = index <= activeStepIndex;
        const isCurrent = index === activeStepIndex;
        return (
          <div
            key={step.id}
            className={`cdash-booking-flow-step ${isActive ? 'is-active' : ''} ${isCurrent ? 'is-current' : ''}`}
          >
            <span className="cdash-booking-flow-dot" />
            <span className="cdash-booking-flow-label">{step.label}</span>
            {index < BOOKING_FLOW_STEPS.length - 1 && (
              <span className={`cdash-booking-flow-line ${index < activeStepIndex ? 'is-active' : ''}`} />
            )}
          </div>
        );
      })}
    </div>
  );
};

// Bookings View Component
const BookingsView = ({
  bookingsData,
  baseSize,
  surfaceColor,
  backgroundColor,
  textColor,
  primaryColor,
  secondaryColor,
  switchView,
  onDeleteBooking,
  onOpenSupport,
}) => {
  const visibleBookings = Array.isArray(bookingsData) ? bookingsData : [];
  const pendingCount = bookingsData.filter((booking) => booking.status === 'pending').length;

  return (
    <div className="cdash-bookings-view" style={{ backgroundColor: surfaceColor }}>
      <div className="cdash-bookings-header">
        <h2 className="cdash-section-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>My Bookings</h2>
      </div>

      {visibleBookings.length === 0 ? (
        <div className="cdash-empty-bookings">
          <div className="cdash-empty-icon" style={{ fontSize: `${baseSize * 4}px` }}>{ICONS.package}</div>
          <h4 className="cdash-empty-title" style={{ fontSize: `${baseSize * 1.25}px`, color: textColor }}>
            {pendingCount > 0 ? 'Waiting for Driver Confirmation' : 'No Bookings Yet'}
          </h4>
          <p className="cdash-empty-text" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>
            {pendingCount > 0
              ? `You have ${pendingCount} request(s) pending acceptance.`
              : 'Start by searching for available vehicles and make your first booking'}
          </p>
          <button 
            onClick={() => switchView('search')}
            className="cdash-btn cdash-btn-primary"
            style={{ fontSize: `${baseSize}px`, backgroundColor: primaryColor }}
          >
            Create Shipment
          </button>
        </div>
      ) : (
        <div className="cdash-bookings-list">
          {visibleBookings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map((booking) => {
            const completed = isCompletedBooking(booking);
            const pickupArea = cleanText(booking.pickupArea || booking.pickup_area);
            const pickupCity = cleanText(booking.pickupCity || booking.pickup_city || booking.fromCity);
            const pickupState = cleanText(booking.pickupState || booking.pickup_state);
            const pickupPincode = cleanText(booking.pickupPincode || booking.pickup_pincode);
            const dropArea = cleanText(booking.dropArea || booking.drop_area);
            const dropCity = cleanText(booking.dropCity || booking.drop_city || booking.toCity);
            const dropState = cleanText(booking.dropState || booking.drop_state);
            const dropPincode = cleanText(booking.dropPincode || booking.drop_pincode);
            const pickupRouteLabel = [pickupArea, pickupCity, pickupState, pickupPincode].filter(Boolean).join(', ');
            const dropRouteLabel = [dropArea, dropCity, dropState, dropPincode].filter(Boolean).join(', ');
            const pickupFallback = cleanText(booking.pickupFullAddress || booking.pickup_full_address || booking.fromCity || '-');
            const dropFallback = cleanText(booking.dropFullAddress || booking.drop_full_address || booking.toCity || '-');

            return (
            <div
              key={booking.id}
              className={`cdash-booking-card ${completed ? 'cdash-booking-card-completed' : ''}`}
              style={{ backgroundColor: backgroundColor }}
            >
              <div className="cdash-booking-content">
                <div className="cdash-booking-main">
                  <div className="cdash-booking-header-row">
                    <div className="cdash-booking-icon" style={{ fontSize: `${baseSize * 2}px` }}>{ICONS.truck}</div>
                    <div>
                      <div className="cdash-booking-id" style={{ fontSize: `${baseSize * 1.125}px`, color: textColor }}>
                        Booking #{booking.id.substring(0, 8).toUpperCase()}
                      </div>
                      <div className="cdash-booking-driver" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>
                        {booking.vehicleNumber} {SYMBOLS.bullet} Driver: {booking.driverName}
                      </div>
                    </div>
                  </div>

                  <div className="cdash-booking-details" style={{ backgroundColor: surfaceColor }}>
                    <div>
                      <div className="cdash-detail-label" style={{ fontSize: `${baseSize * 0.75}px`, color: secondaryColor }}>ROUTE</div>
                      <div className="cdash-detail-value" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                        {(pickupRouteLabel || pickupFallback)} {SYMBOLS.arrow} {(dropRouteLabel || dropFallback)}
                      </div>
                    </div>
                    <div>
                      <div className="cdash-detail-label" style={{ fontSize: `${baseSize * 0.75}px`, color: secondaryColor }}>CARGO DETAILS</div>
                      <div className="cdash-detail-value" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                        {booking.cargoWeight} kg {SYMBOLS.bullet} {booking.cargoType}
                      </div>
                    </div>
                    <div>
                      <div className="cdash-detail-label" style={{ fontSize: `${baseSize * 0.75}px`, color: secondaryColor }}>TRAVEL DATE</div>
                      <div className="cdash-detail-value" style={{ fontSize: `${baseSize * 0.875}px`, color: textColor }}>
                        {booking.pickupDate || booking.pickup_date || booking.travelDate || '-'}
                      </div>
                    </div>
                  </div>

                  <div className="cdash-booking-meta-row">
                    <BookingFlow booking={booking} />
                    <span className="cdash-booking-date" style={{ fontSize: `${baseSize * 0.75}px`, color: secondaryColor }}>
                      Booked: {booking.bookingDate ? new Date(booking.bookingDate).toLocaleDateString() : '-'}
                    </span>
                  </div>
                  {booking.statusMessage && (
                    <p className="cdash-booking-status-message" style={{ fontSize: `${baseSize * 0.8}px`, color: secondaryColor }}>
                      {booking.statusMessage}
                    </p>
                  )}
                </div>

                <div className="cdash-booking-aside">
                  <div className="cdash-amount-label" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>Total Amount</div>
                  <div className="cdash-amount-value" style={{ fontSize: `${baseSize * 2}px`, color: primaryColor }}>
                    {SYMBOLS.rupee}{booking.totalAmount.toLocaleString()}
                  </div>
                  {completed ? (
                    <button
                      type="button"
                      className="cdash-btn cdash-booking-support-btn"
                      style={{ fontSize: `${baseSize * 0.85}px` }}
                      onClick={() => onOpenSupport(booking)}
                    >
                      Help &amp; Support
                    </button>
                  ) : (
                    <>
                      <Link
                        to={`/tracking/trips/${booking.id}`}
                        className="cdash-btn cdash-btn-secondary"
                        style={{ fontSize: `${baseSize * 0.82}px`, textAlign: 'center' }}
                      >
                        Track Live
                      </Link>
                      <button
                        type="button"
                        className="cdash-btn cdash-booking-delete-btn"
                        style={{ fontSize: `${baseSize * 0.85}px` }}
                        onClick={() => onDeleteBooking(booking)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
          })}
        </div>
      )}
    </div>
  );
};

export default CustomerDashboard;





