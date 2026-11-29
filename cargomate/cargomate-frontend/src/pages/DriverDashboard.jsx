import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import './DriverDashboard.css';
import { InlineLoader } from '../components/loaders/LogisticsLoader';
import BookingSupportModal from '../components/support/BookingSupportModal';
import SendDriverLinkButton from '../components/tracking/SendDriverLinkButton';
import TrackingStatusBadge from '../components/tracking/TrackingStatusBadge';
import { createBookingSupportRequest, getBookingSupportContext } from '../support/supportApi';
import { markTripCompleted } from '../tracking/trackingApi';
import {
  clearAuthSession,
  getAuthSession,
  setActiveAuthRole,
  subscribeAuthState,
} from '../auth/authSession';

const defaultConfig = {
  background_color: '#f8fafc',
  surface_color: '#ffffff',
  text_color: '#1e293b',
  primary_action_color: '#f97316',
  secondary_action_color: '#64748b',
  font_family: 'Inter',
  font_size: 16,
  site_title: 'CargoMate',
  dashboard_title: 'Agency Dashboard',
  welcome_message: 'Welcome back, Agency!',
};

const initialFormData = {
  vehicleNumber: '',
  truckType: '',
  loadCapacity: '',
  operatingCities: [],
  availableFromDate: '',
  availableUntilDate: '',
  price: '',
  availableSpace: '',
  driverName: '',
  driverNumber: '',
  driverLicenseNumber: '',
  status: 'active',
};

const truckTypeOptions = [
  { value: 'mini', label: 'Mini' },
  { value: 'pickup', label: 'Pickup' },
  { value: '14ft', label: '14ft' },
  { value: '17ft', label: '17ft' },
  { value: '22ft', label: '22ft' },
  { value: 'trailer', label: 'Trailer' },
];
const operatingScopeOptions = {
  city: ['Mumbai', 'Delhi', 'Ahmedabad', 'Pune', 'Surat', 'Bengaluru', 'Chennai', 'Kolkata'],
  state: ['Gujarat', 'Maharashtra', 'Delhi NCR', 'Rajasthan', 'Karnataka', 'Tamil Nadu'],
};
const truckTypeAliasMap = {
  'mini truck': 'mini',
  mini: 'mini',
  pickup: 'pickup',
  tempo: 'pickup',
  truck: '17ft',
  '17ft': '17ft',
  '14ft': '14ft',
  container: '22ft',
  '22ft': '22ft',
  trailer: 'trailer',
};

const normalizeTruckType = (value) => truckTypeAliasMap[String(value || '').trim().toLowerCase()] || '';

const ICONS = {
  truckLogo: '\u{1F69A}',
  bell: '\u{1F514}',
  plus: '\u2795',
  package: '\u{1F4E6}',
  truck: '\u{1F69A}',
  pin: '\u{1F4CD}',
  calendar: '\u{1F4C5}',
  edit: '\u270F\uFE0F',
  remove: '\u{1F5D1}\uFE0F',
  view: '\u{1F441}\uFE0F',
  money: '\u{1F4B0}',
  rating: '\u2B50',
};

const PROFILE_STATUS_META = {
  approved: {
    label: 'Profile Verified',
    chipClass: 'cargomate-profile-status-approved',
    fallbackMessage: 'Vehicle listing unlocked',
    statValue: 'Verified',
  },
  pending: {
    label: 'Profile Under Review',
    chipClass: 'cargomate-profile-status-pending',
    fallbackMessage: 'Waiting for admin approval',
    statValue: 'Pending',
  },
  rejected: {
    label: 'Profile Rejected',
    chipClass: 'cargomate-profile-status-rejected',
    fallbackMessage: 'Please update profile details',
    statValue: 'Rejected',
  },
  not_submitted: {
    label: 'Profile Not Submitted',
    chipClass: 'cargomate-profile-status-not-submitted',
    fallbackMessage: 'Complete profile to start listing',
    statValue: 'Pending',
  },
};

const PROFILE_STATUS_MESSAGE = {
  approved: 'Profile verified. You can add new transport now.',
  pending: 'Profile submitted. Waiting for admin approval.',
  rejected: 'Profile rejected. Please update details and resubmit.',
  not_submitted: 'Complete your profile details to continue',
};

const normalizeProfileStatus = (value) => {
  const normalized = String(value || '').toLowerCase();
  return ['approved', 'pending', 'rejected', 'not_submitted'].includes(normalized)
    ? normalized
    : 'not_submitted';
};

const toNumber = (value) => Number(value || 0);

const cleanText = (value) => {
  const normalized = String(value || '').trim();
  return normalized || '';
};

const isCompletedBooking = (booking) => {
  const status = String(booking?.status || '').trim().toLowerCase();
  const stage = String(booking?.trackingStage || '').trim().toUpperCase();
  return ['completed', 'delivered'].includes(status) || stage === 'COMPLETED';
};

const filterAgencyDashboardBookings = (bookings = []) => (
  (Array.isArray(bookings) ? bookings : [])
    .filter((booking) => {
      const status = String(booking?.status || '').trim().toLowerCase();
      return !['pending', 'cancelled'].includes(status);
    })
    .sort((left, right) => new Date(right?.createdAt || 0) - new Date(left?.createdAt || 0))
);

export default function DriverDashboard() {
  const navigate = useNavigate();
  const [config] = useState(defaultConfig);
  const [profileStatus, setProfileStatus] = useState('not_submitted');
  const [profileMessage, setProfileMessage] = useState('Complete your profile details to continue');
  const [driverProfile, setDriverProfile] = useState(null);
  const [companyLogoUrl, setCompanyLogoUrl] = useState('');
  const [activeTab, setActiveTab] = useState('schedule');
  const [transportData, setTransportData] = useState([]);
  const [requestData, setRequestData] = useState([]);
  const [currentBookings, setCurrentBookings] = useState([]);
  const [filter, setFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isRequestsOpen, setIsRequestsOpen] = useState(false);
  const [isRequestsLoading, setIsRequestsLoading] = useState(false);
  const [acceptingRequestId, setAcceptingRequestId] = useState(null);
  const [completingBookingId, setCompletingBookingId] = useState(null);
  const [supportModalState, setSupportModalState] = useState({
    open: false,
    loading: false,
    submitting: false,
    booking: null,
    context: null,
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTransport, setEditingTransport] = useState(null);
  const [formData, setFormData] = useState(initialFormData);
  const [operatingScope, setOperatingScope] = useState('city');
  const [customOperatingCity, setCustomOperatingCity] = useState('');
  const companyLogoObjectUrlRef = useRef(null);

  const baseSize = config.font_size || defaultConfig.font_size;
  const backgroundColor = config.background_color || defaultConfig.background_color;
  const surfaceColor = config.surface_color || defaultConfig.surface_color;
  const textColor = config.text_color || defaultConfig.text_color;
  const primaryColor = config.primary_action_color || defaultConfig.primary_action_color;
  const secondaryColor = config.secondary_action_color || defaultConfig.secondary_action_color;
  const customFont = config.font_family || defaultConfig.font_family;

  const canAddTransport = profileStatus === 'approved';
  const profileMeta = PROFILE_STATUS_META[profileStatus] || PROFILE_STATUS_META.not_submitted;
  const pendingRequestCount = requestData.length;
  const driverDisplayName = useMemo(
    () =>
      cleanText(driverProfile?.formData?.fullName)
      || cleanText(driverProfile?.driverName)
      || cleanText(transportData?.[0]?.driverName)
      || 'Agency',
    [driverProfile, transportData],
  );
  const companyDisplayName = useMemo(
    () => cleanText(driverProfile?.formData?.companyName) || 'Company not added',
    [driverProfile],
  );

  const filteredTransports = useMemo(() => {
    if (filter === 'all') return transportData;
    return transportData.filter((item) => item.status === filter);
  }, [filter, transportData]);

  const activeTransports = useMemo(
    () => transportData.filter((item) => item.status === 'active').length,
    [transportData],
  );

  const totalCapacity = useMemo(
    () => transportData
      .filter((item) => item.status === 'active')
      .reduce((sum, item) => sum + toNumber(item.availableSpace), 0),
    [transportData],
  );

  const totalEarnings = useMemo(
    () => transportData
      .filter((item) => item.status === 'active')
      .reduce((sum, item) => sum + toNumber(item.price), 0),
    [transportData],
  );

  useEffect(() => {
    let isMounted = true;
    const ensureAgencySession = () => {
      const session = getAuthSession('agency');
      if (!session?.token) return false;
      setActiveAuthRole('agency', { notify: false });
      return true;
    };

    if (!ensureAgencySession()) {
      navigate('/login', { replace: true });
      return undefined;
    }

    const unsubscribe = subscribeAuthState(() => {
      if (!isMounted) return;
      if (!ensureAgencySession()) {
        navigate('/login', { replace: true });
      }
    });

    const load = async () => {
      try {
        setIsLoading(true);
        const [statusResult, profileResult, vehiclesResult, requestsResult, bookingsResult] = await Promise.allSettled([
          api.get('/agency/profile-status'),
          api.get('/agency/profile', {
            params: {
              includeDocuments: true,
              includeDocumentData: false,
            },
          }),
          api.get('/agency/vehicles'),
          api.get('/agency/requests'),
          api.get('/agency/bookings', { params: { status: 'all' } }),
        ]);

        if (!isMounted) return;

        const revokeCompanyLogoObjectUrl = () => {
          if (companyLogoObjectUrlRef.current) {
            URL.revokeObjectURL(companyLogoObjectUrlRef.current);
            companyLogoObjectUrlRef.current = null;
          }
        };

        const clearCompanyLogo = () => {
          revokeCompanyLogoObjectUrl();
          setCompanyLogoUrl('');
        };

        let fallbackProfileStatus = 'not_submitted';
        if (profileResult.status === 'fulfilled') {
          const profileData = profileResult.value.data || {};
          const profile = profileData.profile || null;
          setDriverProfile(profile);
          fallbackProfileStatus = normalizeProfileStatus(
            profileData.verificationStatus || profile?.verificationStatus,
          );

          try {
            const logoResponse = await api.get('/agency/company-logo', {
              responseType: 'blob',
            });
            if (!isMounted) return;

            const logoBlob = logoResponse.data;
            const hasLogo = logoBlob instanceof Blob && logoBlob.size > 0;
            if (!hasLogo) {
              clearCompanyLogo();
            } else {
              revokeCompanyLogoObjectUrl();
              const objectUrl = URL.createObjectURL(logoBlob);
              companyLogoObjectUrlRef.current = objectUrl;
              setCompanyLogoUrl(objectUrl);
            }
          } catch {
            if (!isMounted) return;
            clearCompanyLogo();
          }
        } else {
          const statusCode = profileResult.reason?.response?.status;
          if ([401, 403].includes(statusCode)) {
            clearAuthSession('agency');
            navigate('/login', { replace: true });
            return;
          }
          setDriverProfile(null);
          clearCompanyLogo();
        }

        if (statusResult.status === 'fulfilled') {
          const normalizedStatus = normalizeProfileStatus(statusResult.value.data?.verificationStatus);
          setProfileStatus(normalizedStatus);
          setProfileMessage(statusResult.value.data?.message || 'Complete your profile details to continue');
        } else {
          const statusCode = statusResult.reason?.response?.status;
          if ([401, 403].includes(statusCode)) {
            clearAuthSession('agency');
            navigate('/login', { replace: true });
            return;
          }
          setProfileStatus(fallbackProfileStatus);
          setProfileMessage(
            PROFILE_STATUS_MESSAGE[fallbackProfileStatus] || PROFILE_STATUS_MESSAGE.not_submitted,
          );
        }

        if (vehiclesResult.status === 'fulfilled') {
          setTransportData(Array.isArray(vehiclesResult.value.data?.vehicles) ? vehiclesResult.value.data.vehicles : []);
        } else {
          const statusCode = vehiclesResult.reason?.response?.status;
          if ([401, 403].includes(statusCode)) {
            clearAuthSession('agency');
            navigate('/login', { replace: true });
            return;
          }
          setTransportData([]);
        }

        if (requestsResult.status === 'fulfilled') {
          setRequestData(Array.isArray(requestsResult.value.data?.requests) ? requestsResult.value.data.requests : []);
        } else {
          const statusCode = requestsResult.reason?.response?.status;
          if ([401, 403].includes(statusCode)) {
            clearAuthSession('agency');
            navigate('/login', { replace: true });
            return;
          }
          setRequestData([]);
        }

        if (bookingsResult.status === 'fulfilled') {
          setCurrentBookings(filterAgencyDashboardBookings(bookingsResult.value.data?.bookings));
        } else {
          const statusCode = bookingsResult.reason?.response?.status;
          if ([401, 403].includes(statusCode)) {
            clearAuthSession('agency');
            navigate('/login', { replace: true });
            return;
          }
          setCurrentBookings([]);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    load();

    return () => {
      isMounted = false;
      unsubscribe();
      if (companyLogoObjectUrlRef.current) {
        URL.revokeObjectURL(companyLogoObjectUrlRef.current);
        companyLogoObjectUrlRef.current = null;
      }
    };
  }, [navigate]);

  useEffect(() => {
    let isMounted = true;

    const syncDashboardSilently = async () => {
      const session = getAuthSession('agency');
      if (!session?.token) return;

      const requestConfig = { __skipGlobalLoading: true, __authRole: 'agency' };
      const [statusResult, vehiclesResult, requestsResult, bookingsResult] = await Promise.allSettled([
        api.get('/agency/profile-status', requestConfig),
        api.get('/agency/vehicles', requestConfig),
        api.get('/agency/requests', requestConfig),
        api.get('/agency/bookings', {
          ...requestConfig,
          params: { status: 'all' },
        }),
      ]);

      if (!isMounted) return;

      const hasUnauthorized = [statusResult, vehiclesResult, requestsResult, bookingsResult].some(
        (result) =>
          result.status === 'rejected'
          && [401, 403].includes(result.reason?.response?.status),
      );
      if (hasUnauthorized) {
        clearAuthSession('agency');
        navigate('/login', { replace: true });
        return;
      }

      if (statusResult.status === 'fulfilled') {
        const normalizedStatus = normalizeProfileStatus(statusResult.value.data?.verificationStatus);
        setProfileStatus(normalizedStatus);
        setProfileMessage(
          statusResult.value.data?.message
          || PROFILE_STATUS_MESSAGE[normalizedStatus]
          || PROFILE_STATUS_MESSAGE.not_submitted,
        );
      }
      if (vehiclesResult.status === 'fulfilled') {
        setTransportData(Array.isArray(vehiclesResult.value.data?.vehicles) ? vehiclesResult.value.data.vehicles : []);
      }
      if (requestsResult.status === 'fulfilled') {
        setRequestData(Array.isArray(requestsResult.value.data?.requests) ? requestsResult.value.data.requests : []);
      }
      if (bookingsResult.status === 'fulfilled') {
        setCurrentBookings(filterAgencyDashboardBookings(bookingsResult.value.data?.bookings));
      }
    };

    const timer = setInterval(() => {
      void syncDashboardSilently();
    }, 20000);

    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [navigate]);

  const filterTransports = (status) => {
    setFilter(status);
  };

  const showToast = (message) => {
    if (message) window.alert(message);
  };

  const refreshRequests = async () => {
    try {
      setIsRequestsLoading(true);
      const response = await api.get('/agency/requests');
      setRequestData(Array.isArray(response.data?.requests) ? response.data.requests : []);
    } catch (error) {
      const statusCode = error?.response?.status;
      if ([401, 403].includes(statusCode)) {
        clearAuthSession('agency');
        navigate('/login', { replace: true });
      }
    } finally {
      setIsRequestsLoading(false);
    }
  };

  const toggleRequestsPanel = () => {
    const next = !isRequestsOpen;
    setIsRequestsOpen(next);
    if (next) refreshRequests();
  };

  const handleAcceptRequest = async (requestId) => {
    if (!requestId || acceptingRequestId) return;
    try {
      setAcceptingRequestId(requestId);
      const response = await api.post(`/agency/requests/${requestId}/accept`);
      const updatedBooking = response.data?.booking;
      setRequestData((prev) => prev.filter((item) => item.id !== requestId));
      if (updatedBooking) {
        setCurrentBookings((prev) => filterAgencyDashboardBookings([updatedBooking, ...prev]));
      }
      showToast(response.data?.message || 'Request accepted successfully.');
    } catch (error) {
      const statusCode = error?.response?.status;
      if ([401, 403].includes(statusCode)) {
        clearAuthSession('agency');
        navigate('/login', { replace: true });
        return;
      }
      showToast(error?.response?.data?.detail || 'Request already taken by another user.');
    } finally {
      setAcceptingRequestId(null);
    }
  };

  const handleCompleteBooking = async (bookingId) => {
    if (!bookingId || completingBookingId) return;

    const shouldComplete = window.confirm(
      'Mark this booking as completed? This will update the customer and admin side as well.',
    );
    if (!shouldComplete) return;

    try {
      setCompletingBookingId(bookingId);
      const response = await markTripCompleted(bookingId, { role: 'agency' });
      const updatedBooking = response?.booking;
      setCurrentBookings((prev) => filterAgencyDashboardBookings(prev.map((booking) => (
        booking.id === bookingId ? (updatedBooking || { ...booking, status: 'completed', trackingStage: 'COMPLETED' }) : booking
      ))));
      showToast(response?.message || 'Booking marked as completed.');
    } catch (error) {
      const statusCode = error?.response?.status;
      if ([401, 403].includes(statusCode)) {
        clearAuthSession('agency');
        navigate('/login', { replace: true });
        return;
      }
      showToast(error?.response?.data?.detail || error?.message || 'Unable to complete booking.');
    } finally {
      setCompletingBookingId(null);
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
        role: 'agency',
        skipGlobalLoading: true,
      });
      setSupportModalState((prev) => ({
        ...prev,
        loading: false,
        context,
      }));
    } catch (error) {
      const statusCode = error?.response?.status;
      if ([401, 403].includes(statusCode)) {
        clearAuthSession('agency');
        navigate('/login', { replace: true });
        return;
      }
      closeSupportModal();
      showToast(error?.response?.data?.detail || 'Unable to load support details.');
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
        role: 'agency',
        message,
        skipGlobalLoading: true,
      });
      showToast(response?.message || 'Support request sent to admin.');
      closeSupportModal();
    } catch (error) {
      const statusCode = error?.response?.status;
      if ([401, 403].includes(statusCode)) {
        clearAuthSession('agency');
        navigate('/login', { replace: true });
        return;
      }
      setSupportModalState((prev) => ({
        ...prev,
        submitting: false,
      }));
      showToast(error?.response?.data?.detail || 'Unable to send support request.');
    }
  };

  const openAddModal = () => {
    if (!canAddTransport) return;
    setEditingTransport(null);
    setFormData(initialFormData);
    setOperatingScope('city');
    setCustomOperatingCity('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingTransport(null);
    setFormData(initialFormData);
    setCustomOperatingCity('');
  };

  const editTransport = (transport) => {
    const parsedOperatingCities = Array.isArray(transport.operatingCities)
      ? transport.operatingCities
      : String(transport.operatingCities || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    const fallbackOperatingCities = parsedOperatingCities.length > 0
      ? parsedOperatingCities
      : [transport.source, transport.destination].filter(Boolean);
    setEditingTransport(transport);
    setFormData({
      vehicleNumber: transport.vehicleNumber || '',
      truckType: normalizeTruckType(transport.truckType || transport.vehicleType),
      loadCapacity: String(transport.loadCapacity || ''),
      operatingCities: fallbackOperatingCities,
      availableFromDate: transport.availableFromDate || transport.date || '',
      availableUntilDate: transport.availableUntilDate || '',
      price: String(transport.price || ''),
      availableSpace: String(transport.availableSpace || ''),
      driverName: transport.driverName || '',
      driverNumber: transport.driverNumber || '',
      driverLicenseNumber: transport.driverLicenseNumber || '',
      status: transport.status || 'active',
    });
    setOperatingScope('city');
    setCustomOperatingCity('');
    setIsModalOpen(true);
  };

  const handleInputChange = (event) => {
    const { id, value } = event.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const toggleOperatingCity = (city) => {
    setFormData((prev) => {
      const existing = Array.isArray(prev.operatingCities) ? prev.operatingCities : [];
      if (existing.includes(city)) {
        return { ...prev, operatingCities: existing.filter((item) => item !== city) };
      }
      return { ...prev, operatingCities: [...existing, city] };
    });
  };

  const addCustomOperatingCity = () => {
    const normalized = String(customOperatingCity || '').trim();
    if (!normalized) return;
    setFormData((prev) => {
      const existing = Array.isArray(prev.operatingCities) ? prev.operatingCities : [];
      if (existing.includes(normalized)) return prev;
      return { ...prev, operatingCities: [...existing, normalized] };
    });
    setCustomOperatingCity('');
  };

  const handleFormSubmit = async () => {
    if (isSaving) return;
    const vehicleNumber = cleanText(formData.vehicleNumber).toUpperCase();
    const driverName = cleanText(formData.driverName);
    const driverNumber = cleanText(formData.driverNumber);
    const driverLicenseNumber = cleanText(formData.driverLicenseNumber);
    const loadCapacity = Number(formData.loadCapacity);
    const price = Number(formData.price);
    const availableSpaceInput = Number(formData.availableSpace);
    const normalizedOperatingCities = [
      ...new Set(
        (Array.isArray(formData.operatingCities) ? formData.operatingCities : [])
          .map((item) => cleanText(item))
          .filter(Boolean),
      ),
    ];

    if (!vehicleNumber) {
      showToast('Please enter vehicle number');
      return;
    }
    if (!formData.truckType) {
      showToast('Please select truck type');
      return;
    }
    if (!Number.isFinite(loadCapacity) || loadCapacity <= 0) {
      showToast('Load capacity must be greater than 0');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      showToast('Price must be greater than 0');
      return;
    }
    if (!Number.isFinite(availableSpaceInput) || availableSpaceInput <= 0) {
      showToast('Available space must be greater than 0');
      return;
    }
    if (!driverName || !driverNumber || !driverLicenseNumber) {
      showToast('Driver details are required');
      return;
    }
    if (normalizedOperatingCities.length === 0) {
      showToast('Please select at least one operating city/state');
      return;
    }
    if (!formData.availableFromDate) {
      showToast('Please select available from date');
      return;
    }
    if (formData.availableUntilDate && formData.availableUntilDate < formData.availableFromDate) {
      showToast('Available until date must be after available from date');
      return;
    }

    const availableSpace = Math.min(availableSpaceInput, loadCapacity);
    const legacySource = normalizedOperatingCities[0];
    const legacyDestination = normalizedOperatingCities[normalizedOperatingCities.length - 1] || legacySource;
    const payload = {
      ...formData,
      vehicleNumber,
      driverName,
      driverNumber,
      driverLicenseNumber,
      truckType: formData.truckType,
      vehicleType: formData.truckType,
      loadCapacity,
      price,
      availableSpace,
      operatingCities: normalizedOperatingCities,
      operating_cities: normalizedOperatingCities,
      availableFromDate: formData.availableFromDate,
      available_from_date: formData.availableFromDate,
      availableUntilDate: formData.availableUntilDate || null,
      available_until_date: formData.availableUntilDate || null,
      // Backward compatibility for legacy backend validation rules.
      source: legacySource,
      destination: legacyDestination,
      date: formData.availableFromDate,
      time: '09:00',
    };

    try {
      setIsSaving(true);
      if (editingTransport) {
        const response = await api.put(`/agency/vehicles/${editingTransport.id}`, payload);
        const updated = response.data?.vehicle;
        if (updated) {
          setTransportData((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        }
      } else {
        const response = await api.post('/agency/vehicles', payload);
        const created = response.data?.vehicle;
        if (created) {
          setTransportData((prev) => [created, ...prev]);
        }
      }
      closeModal();
    } catch (error) {
      const detail = error?.response?.data?.detail;
      if (Array.isArray(detail) && detail.length > 0) {
        const message = detail
          .map((item) => item?.msg)
          .filter(Boolean)
          .join(', ');
        showToast(message || 'Invalid transport data');
      } else {
        showToast(detail || 'Unable to save transport');
      }
      console.error(detail || 'Unable to save transport');
    } finally {
      setIsSaving(false);
    }
  };

  const deleteTransport = async (transport) => {
    const ok = window.confirm('Delete this transport and all related bookings/requests?');
    if (!ok) return;
    try {
      const response = await api.delete(`/agency/vehicles/${transport.id}`);
      const deletedVehicleId = response.data?.deletedVehicleId || transport.id;
      setTransportData((prev) => prev.filter((item) => item.id !== deletedVehicleId));
      setRequestData((prev) => prev.filter((item) => item.vehicleId !== deletedVehicleId));
      setCurrentBookings((prev) => prev.filter((item) => item.vehicleId !== deletedVehicleId));
      showToast(response.data?.message || 'Transport deleted successfully');
    } catch (error) {
      showToast(error?.response?.data?.detail || 'Unable to delete transport');
    }
  };

  return (
    <div
      className="cargomate-app"
      style={{
        backgroundColor,
        color: textColor,
        fontFamily: `${customFont}, system-ui, -apple-system, sans-serif`,
        fontSize: `${baseSize}px`,
        '--cm-surface': surfaceColor,
        '--cm-primary': primaryColor,
        '--cm-secondary': secondaryColor,
      }}
    >
      <header className="cargomate-header" style={{ backgroundColor: surfaceColor }}>
        <div className="cargomate-header-content">
          <div className="cargomate-header-left">
            <div className="cargomate-logo" aria-hidden="true">{ICONS.truckLogo}</div>
            <div>
              <h1 className="cargomate-site-title">{config.site_title || defaultConfig.site_title}</h1>
              <p className="cargomate-dashboard-subtitle">{config.dashboard_title || defaultConfig.dashboard_title}</p>
            </div>
          </div>
          <div className="cargomate-header-right">
            <span className={`cargomate-profile-status cargomate-profile-status-header ${profileMeta.chipClass}`}>
              {profileMeta.label}
            </span>
            <div className="cargomate-notification-wrapper">
              <button
                className="cargomate-notification-btn"
                type="button"
                aria-label="Notifications"
                onClick={toggleRequestsPanel}
              >
                {ICONS.bell}
                {pendingRequestCount > 0 && <span className="cargomate-notification-dot" />}
              </button>
              {isRequestsOpen && (
                <div className="cargomate-notification-panel">
                  <div className="cargomate-notification-header">
                    <h4>Transport Requests</h4>
                    <button type="button" onClick={toggleRequestsPanel} className="cargomate-notification-close">
                      {'\u2715'}
                    </button>
                  </div>
                  {isRequestsLoading && (
                    <InlineLoader label="Loading requests..." size="sm" />
                  )}
                  {!isRequestsLoading && requestData.length === 0 && (
                    <div className="cargomate-notification-empty">No new requests.</div>
                  )}
                  {!isRequestsLoading && requestData.length > 0 && (
                    <div className="cargomate-notification-list">
                      {requestData.map((request) => (
                        <div key={request.id} className="cargomate-notification-item">
                          <div>
                            <div className="cargomate-notification-title">
                              {request.customerName || 'Customer'} {'\u2022'} {request.cargoWeight} kg
                            </div>
                            <div className="cargomate-notification-meta">
                              {(request.fromCity || request.pickupFullAddress || request.pickup_full_address || '-')}{' '}
                              {'\u2192'}{' '}
                              {(request.toCity || request.dropFullAddress || request.drop_full_address || '-')}
                            </div>
                            {request.customerMobile && (
                              <div className="cargomate-notification-meta">Contact: {request.customerMobile}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="cargomate-btn cargomate-btn-primary cargomate-btn-accept"
                            onClick={() => handleAcceptRequest(request.id)}
                            disabled={acceptingRequestId === request.id}
                          >
                            {acceptingRequestId === request.id ? 'Accepting...' : 'Accept'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div
              className="cargomate-user-info"
              onClick={() => navigate('/agency/agencyprofile')}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') navigate('/agency/agencyprofile');
              }}
            >
              <div className="cargomate-user-avatar">
                {companyLogoUrl ? (
                  <img
                    src={companyLogoUrl}
                    className="cargomate-user-avatar-image"
                    alt={`${companyDisplayName} logo`}
                  />
                ) : (
                  null
                )}
              </div>
              <div className="cargomate-user-meta">
                <div className="cargomate-user-name">{driverDisplayName}</div>
                <div className="cargomate-user-company">{companyDisplayName}</div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="cargomate-main">
        <div className="cargomate-welcome">
          <h2 className="cargomate-welcome-title">{config.welcome_message || defaultConfig.welcome_message}</h2>
          <p className="cargomate-welcome-subtitle">{profileMessage || profileMeta.fallbackMessage}</p>
        </div>

        <div className="cargomate-stats-grid">
          <div className="cargomate-stat-card">
            <div className="cargomate-stat-icon">{ICONS.truck}</div>
            <div className="cargomate-stat-value">{activeTransports}</div>
            <div className="cargomate-stat-label">Active Transports</div>
          </div>
          <div className="cargomate-stat-card cargomate-stat-card-green">
            <div className="cargomate-stat-icon">{ICONS.package}</div>
            <div className="cargomate-stat-value">{totalCapacity} kg</div>
            <div className="cargomate-stat-label">Available Capacity</div>
          </div>
          <div className="cargomate-stat-card cargomate-stat-card-orange">
            <div className="cargomate-stat-icon">{ICONS.money}</div>
            <div className="cargomate-stat-value">Rs {totalEarnings.toLocaleString()}</div>
            <div className="cargomate-stat-label">Potential Earnings</div>
          </div>
          <div className="cargomate-stat-card cargomate-stat-card-red">
            <div className="cargomate-stat-icon">{ICONS.rating}</div>
            <div className="cargomate-stat-value">{profileMeta.statValue}</div>
            <div className="cargomate-stat-label">Profile Status</div>
          </div>
        </div>

        <div className="cargomate-actions">
          <div className={`cargomate-add-wrapper ${!canAddTransport ? 'cargomate-add-wrapper-blocked' : ''}`}>
            <button
              onClick={openAddModal}
              className={`cargomate-btn cargomate-btn-primary cargomate-btn-add-transport ${!canAddTransport ? 'cargomate-btn-disabled' : ''}`}
              disabled={!canAddTransport}
              type="button"
            >
              <span className="cargomate-add-icon">{ICONS.plus}</span>
              Add New Transport
            </button>
          </div>
          
        </div>

        <div className="cargomate-nav-tabs">
          <button
            type="button"
            className={`cargomate-nav-tab ${activeTab === 'schedule' ? 'cargomate-nav-tab-active' : ''}`}
            onClick={() => setActiveTab('schedule')}
          >
            {ICONS.truck} My Capacity Listings ({transportData.length})
          </button>
          <button
            type="button"
            className={`cargomate-nav-tab ${activeTab === 'bookings' ? 'cargomate-nav-tab-active' : ''}`}
            onClick={() => setActiveTab('bookings')}
          >
            {ICONS.package} My Current Bookings ({currentBookings.length})
          </button>
        </div>

        {activeTab === 'schedule' && (
          <>

            <div className="cargomate-listings" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-listings-header">
                <h3 className="cargomate-listings-title">My Capacity Listings</h3>
                <div className="cargomate-filter-buttons">
                  <button
                    onClick={() => filterTransports('all')}
                    className={`cargomate-filter-btn ${filter === 'all' ? 'cargomate-filter-btn-active' : ''}`}
                    type="button"
                  >
                    All
                  </button>
                  <button
                    onClick={() => filterTransports('active')}
                    className={`cargomate-filter-btn ${filter === 'active' ? 'cargomate-filter-btn-active' : ''}`}
                    type="button"
                  >
                    Active
                  </button>
                  <button
                    onClick={() => filterTransports('cancelled')}
                    className={`cargomate-filter-btn ${filter === 'cancelled' ? 'cargomate-filter-btn-active' : ''}`}
                    type="button"
                  >
                    Cancelled
                  </button>
                  <button
                    onClick={() => filterTransports('unavailable')}
                    className={`cargomate-filter-btn ${filter === 'unavailable' ? 'cargomate-filter-btn-active' : ''}`}
                    type="button"
                  >
                    Unavailable
                  </button>
                </div>
              </div>

              {isLoading ? (
                <div className="cargomate-empty-state">
                  <InlineLoader label="Loading transport schedules..." />
                </div>
              ) : filteredTransports.length === 0 ? (
                <div className="cargomate-empty-state">
                  <div className="cargomate-empty-icon">{ICONS.package}</div>
                  <h4 className="cargomate-empty-title">No Capacity Listings Yet</h4>
                  <p className="cargomate-empty-text">Start by adding your first truck capacity listing</p>
                </div>
              ) : (
                <div className="cargomate-transport-grid">
                  {filteredTransports.map((transport) => (
                    <div key={transport.id} className="cargomate-transport-card" style={{ backgroundColor: surfaceColor }}>
                      <div className="cargomate-transport-content">
                        <div className="cargomate-transport-main">
                          <div className="cargomate-transport-header">
                            <div className="cargomate-transport-icon">{ICONS.truck}</div>
                            <div>
                              <div className="cargomate-transport-vehicle">{transport.vehicleNumber}</div>
                              <div className="cargomate-transport-meta">
                                {(normalizeTruckType(transport.truckType || transport.vehicleType) || transport.vehicleType || '-')} {'\u2022'} {transport.loadCapacity} kg capacity
                              </div>
                            </div>
                            <span
                              className={`cargomate-badge ${
                                transport.status === 'active'
                                  ? 'cargomate-badge-active'
                                  : transport.status === 'unavailable'
                                    ? 'cargomate-badge-unavailable'
                                    : 'cargomate-badge-cancelled'
                              }`}
                            >
                              {transport.status === 'active'
                                ? 'Active'
                                : transport.status === 'unavailable'
                                  ? 'Unavailable'
                                  : 'Cancelled'}
                            </span>
                          </div>

                          <div className="cargomate-transport-details">
                            <div>
                              <div className="cargomate-detail-label">OPERATING CITIES</div>
                              <div className="cargomate-detail-value">
                                {ICONS.pin}{' '}
                                {Array.isArray(transport.operatingCities) && transport.operatingCities.length > 0
                                  ? transport.operatingCities.join(', ')
                                  : [transport.source, transport.destination].filter(Boolean).join(', ') || '-'}
                              </div>
                            </div>
                            <div>
                              <div className="cargomate-detail-label">AVAILABILITY</div>
                              <div className="cargomate-detail-value">
                                {ICONS.calendar}{' '}
                                {(transport.availableFromDate || transport.date || '-')}{' '}
                                {'\u2192'}{' '}
                                {transport.availableUntilDate || 'Open'}
                              </div>
                            </div>
                            <div>
                              <div className="cargomate-detail-label">DRIVER</div>
                              <div className="cargomate-detail-value">{transport.driverName || '-'}</div>
                            </div>
                            <div>
                              <div className="cargomate-detail-label">PRICE</div>
                              <div className="cargomate-detail-price">Rs {Number(transport.price || 0).toLocaleString()}</div>
                            </div>
                          </div>

                          <div className="cargomate-transport-footer">
                            Available Space: <span className="cargomate-space-value">{transport.availableSpace} kg</span>
                          </div>
                        </div>

                        <div className="cargomate-transport-actions">
                          <button
                            onClick={() => editTransport(transport)}
                            className="cargomate-btn cargomate-btn-edit"
                            type="button"
                          >
                            {ICONS.edit} Edit
                          </button>
                          <button
                            onClick={() => deleteTransport(transport)}
                            className="cargomate-btn cargomate-btn-delete"
                            type="button"
                          >
                            {ICONS.remove} Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'bookings' && (
          <div className="cargomate-listings cargomate-bookings" style={{ backgroundColor: surfaceColor }}>
            <div className="cargomate-listings-header">
              <h3 className="cargomate-listings-title">My Current Bookings</h3>
            </div>
            {isLoading ? (
              <div className="cargomate-empty-state">
                <InlineLoader label="Loading bookings..." />
              </div>
            ) : currentBookings.length === 0 ? (
              <div className="cargomate-empty-state">
                <div className="cargomate-empty-icon">{ICONS.package}</div>
                <h4 className="cargomate-empty-title">No Assigned Bookings</h4>
                <p className="cargomate-empty-text">Accept a request to see customer details here.</p>
              </div>
            ) : (
              <div className="cargomate-booking-grid">
                {currentBookings.map((booking) => {
                  const completed = isCompletedBooking(booking);
                  const isCompleting = completingBookingId === booking.id;

                  return (
                    <div
                      key={booking.id}
                      className={`cargomate-booking-card ${completed ? 'cargomate-booking-card-completed' : ''}`}
                    >
                      <div className="cargomate-booking-header">
                        <div>
                          <div className="cargomate-booking-customer">
                            {booking.customerName || 'Customer'}
                          </div>
                          <div className="cargomate-booking-meta">
                            {(booking.fromCity || booking.pickupFullAddress || booking.pickup_full_address || '-')}{' '}
                            {'\u2192'}{' '}
                            {(booking.toCity || booking.dropFullAddress || booking.drop_full_address || '-')}
                          </div>
                        </div>
                        <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                          <span className="cargomate-badge cargomate-badge-active">
                            {String(booking.status || 'accepted').replaceAll('_', ' ')}
                          </span>
                          <TrackingStatusBadge
                            stage={booking.trackingStage}
                            status={booking.status}
                            isOnline={booking.trackingOnline}
                          />
                        </div>
                      </div>
                      <div className="cargomate-booking-details">
                        <div>
                          <div className="cargomate-detail-label">CARGO</div>
                          <div className="cargomate-detail-value">
                            {booking.cargoWeight} kg {'\u2022'} {booking.cargoType}
                          </div>
                        </div>
                        <div>
                          <div className="cargomate-detail-label">DATE</div>
                          <div className="cargomate-detail-value">
                            {booking.pickupDate || booking.pickup_date || booking.travelDate || '-'}
                          </div>
                        </div>
                        <div>
                          <div className="cargomate-detail-label">CONTACT</div>
                          <div className="cargomate-detail-value">{booking.customerMobile || '-'}</div>
                        </div>
                      </div>
                      <div className="cargomate-booking-actions cargomate-booking-actions-stack">
                        {completed ? (
                          <button
                            type="button"
                            className="cargomate-btn cargomate-btn-support-booking"
                            onClick={() => openSupportModal(booking)}
                          >
                            Help &amp; Support
                          </button>
                        ) : (
                          <>
                            <Link
                              to={`/tracking/trips/${booking.id}`}
                              className="cargomate-btn cargomate-btn-view-static"
                            >
                              {ICONS.view} Track Live
                            </Link>
                            <SendDriverLinkButton tripId={booking.id} role="agency" />
                            <button
                              type="button"
                              className="cargomate-btn cargomate-btn-complete-booking"
                              onClick={() => handleCompleteBooking(booking.id)}
                              disabled={isCompleting}
                            >
                              {isCompleting ? 'Completing...' : 'Complete Booking'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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

      {isModalOpen && (
        <div className="cargomate-modal cargomate-modal-active" onClick={closeModal}>
          <div className="cargomate-modal-content" style={{ backgroundColor: surfaceColor }} onClick={(event) => event.stopPropagation()}>
            <div className="cargomate-modal-header">
              <h3 className="cargomate-modal-title">{editingTransport ? 'Edit Transport' : 'Add New Transport'}</h3>
              <button onClick={closeModal} className="cargomate-modal-close" type="button">
                {'\u2715'}
              </button>
            </div>

            <div className="cargomate-form">
              <div className="cargomate-form-row">
                <div className="cargomate-form-group">
                  <label htmlFor="vehicleNumber" className="cargomate-label">Vehicle Number *</label>
                  <input
                    type="text"
                    id="vehicleNumber"
                    placeholder="MH01AB1234"
                    value={formData.vehicleNumber}
                    onChange={handleInputChange}
                    className="cargomate-input"
                  />
                </div>
                <div className="cargomate-form-group">
                  <label htmlFor="truckType" className="cargomate-label">Truck Type *</label>
                  <select id="truckType" value={formData.truckType} onChange={handleInputChange} className="cargomate-input">
                    <option value="">Select type</option>
                    {truckTypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cargomate-form-group">
                <label htmlFor="loadCapacity" className="cargomate-label">Load Capacity (kg) *</label>
                <input
                  type="number"
                  id="loadCapacity"
                  placeholder="1000"
                  min="1"
                  value={formData.loadCapacity}
                  onChange={handleInputChange}
                  className="cargomate-input"
                />
              </div>

              <div className="cargomate-form-group">
                <label className="cargomate-label">Operating Area *</label>
                <div className="cargomate-scope-options">
                  <label className="cargomate-scope-option">
                    <input
                      type="radio"
                      name="operatingScope"
                      value="city"
                      checked={operatingScope === 'city'}
                      onChange={(event) => setOperatingScope(event.target.value)}
                    />
                    City
                  </label>
                  <label className="cargomate-scope-option">
                    <input
                      type="radio"
                      name="operatingScope"
                      value="state"
                      checked={operatingScope === 'state'}
                      onChange={(event) => setOperatingScope(event.target.value)}
                    />
                    State
                  </label>
                </div>
                <div className="cargomate-city-chip-grid">
                  {operatingScopeOptions[operatingScope].map((city) => {
                    const isSelected = formData.operatingCities.includes(city);
                    return (
                      <button
                        type="button"
                        key={city}
                        className={`cargomate-city-chip ${isSelected ? 'cargomate-city-chip-selected' : ''}`}
                        onClick={() => toggleOperatingCity(city)}
                      >
                        {city}
                      </button>
                    );
                  })}
                </div>

                <div className="cargomate-operating-city-add">
                  <input
                    type="text"
                    value={customOperatingCity}
                    onChange={(event) => setCustomOperatingCity(event.target.value)}
                    placeholder={`Add custom ${operatingScope}`}
                    className="cargomate-input"
                  />
                  <button
                    type="button"
                    className="cargomate-btn cargomate-btn-secondary"
                    onClick={addCustomOperatingCity}
                  >
                    Add
                  </button>
                </div>

                {formData.operatingCities.length > 0 && (
                  <div className="cargomate-selected-cities">
                    {formData.operatingCities.map((city) => (
                      <span key={city} className="cargomate-selected-city-tag">
                        {city}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="cargomate-form-row">
                <div className="cargomate-form-group">
                  <label htmlFor="availableFromDate" className="cargomate-label">Available From *</label>
                  <input
                    type="date"
                    id="availableFromDate"
                    value={formData.availableFromDate}
                    onChange={handleInputChange}
                    className="cargomate-input"
                  />
                </div>
                <div className="cargomate-form-group">
                  <label htmlFor="availableUntilDate" className="cargomate-label">Available Until (Optional)</label>
                  <input
                    type="date"
                    id="availableUntilDate"
                    value={formData.availableUntilDate}
                    onChange={handleInputChange}
                    className="cargomate-input"
                  />
                </div>
              </div>

              <div className="cargomate-form-row">
                <div className="cargomate-form-group">
                  <label htmlFor="driverName" className="cargomate-label">Driver Name *</label>
                  <input
                    type="text"
                    id="driverName"
                    placeholder="John Doe"
                    value={formData.driverName}
                    onChange={handleInputChange}
                    className="cargomate-input"
                  />
                </div>
                <div className="cargomate-form-group">
                  <label htmlFor="driverNumber" className="cargomate-label">Driver Number *</label>
                  <input
                    type="tel"
                    id="driverNumber"
                    placeholder="+91 9876543210"
                    value={formData.driverNumber}
                    onChange={handleInputChange}
                    className="cargomate-input"
                  />
                </div>
              </div>

              <div className="cargomate-form-group">
                <label htmlFor="driverLicenseNumber" className="cargomate-label">Driver License Number *</label>
                <input
                  type="text"
                  id="driverLicenseNumber"
                  placeholder="MH0120240012345"
                  value={formData.driverLicenseNumber}
                  onChange={handleInputChange}
                  className="cargomate-input"
                />
              </div>

              <div className="cargomate-form-row">
                <div className="cargomate-form-group">
                  <label htmlFor="price" className="cargomate-label">Price (Rs) *</label>
                  <input
                    type="number"
                    id="price"
                    placeholder="5000"
                    min="1"
                    value={formData.price}
                    onChange={handleInputChange}
                    className="cargomate-input"
                  />
                </div>
                <div className="cargomate-form-group">
                  <label htmlFor="availableSpace" className="cargomate-label">Available Space (kg) *</label>
                  <input
                    type="number"
                    id="availableSpace"
                    placeholder="800"
                    min="1"
                    value={formData.availableSpace}
                    onChange={handleInputChange}
                    className="cargomate-input"
                  />
                </div>
              </div>

              <div className="cargomate-form-buttons">
                <button
                  onClick={handleFormSubmit}
                  className="cargomate-btn cargomate-btn-primary cargomate-btn-flex"
                  type="button"
                  disabled={isSaving}
                >
                  {isSaving ? 'Saving...' : 'Save Transport'}
                </button>
                <button
                  onClick={closeModal}
                  className="cargomate-btn cargomate-btn-secondary cargomate-btn-flex"
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

