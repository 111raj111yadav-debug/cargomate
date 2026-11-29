import api from '../api/api';

let trackingFeatureUnavailable = false;

const normalizeRole = (value) => (
  String(value || 'agency').trim().toLowerCase() === 'driver'
    ? 'agency'
    : String(value || 'agency').trim().toLowerCase()
);

const resolveAgencyPath = (role, tripId, action) => {
  const resolvedRole = normalizeRole(role);
  const prefix = resolvedRole === 'agency' ? 'agency' : 'driver';
  return `/${prefix}/bookings/${tripId}/${action}`;
};

const throwTrackingUnavailable = () => {
  const error = new Error('Tracking service is unavailable. Restart backend using latest server.py.');
  error.code = 'TRACKING_UNAVAILABLE';
  throw error;
};

const handleTrackingApiError = (error) => {
  if (error?.response?.status === 404) {
    trackingFeatureUnavailable = true;
  }
  throw error;
};

export const createDriverTrackingLink = async (tripId, { role = 'agency' } = {}) => {
  if (trackingFeatureUnavailable) {
    throwTrackingUnavailable();
  }
  try {
    const response = await api.post(resolveAgencyPath(role, tripId, 'driver-link'), {}, {
      __authRole: normalizeRole(role),
    });
    return response.data || {};
  } catch (error) {
    handleTrackingApiError(error);
  }
};

export const getTripTrackingSnapshot = async (tripId, { authRole } = {}) => {
  if (trackingFeatureUnavailable) {
    throwTrackingUnavailable();
  }
  try {
    const response = await api.get(`/tracking/trips/${tripId}`, {
      __authRole: normalizeRole(authRole || 'customer'),
    });
    return response.data || {};
  } catch (error) {
    handleTrackingApiError(error);
  }
};

export const getDriverTrackingBootstrap = async (tripId, token) => {
  if (trackingFeatureUnavailable) {
    throwTrackingUnavailable();
  }
  try {
    const response = await api.get(`/tracking/trips/${tripId}/bootstrap`, {
      __skipGlobalLoading: true,
      params: { token },
    });
    return response.data || {};
  } catch (error) {
    handleTrackingApiError(error);
  }
};

export const markTripCompleted = async (tripId, { role = 'agency' } = {}) => {
  if (trackingFeatureUnavailable) {
    throwTrackingUnavailable();
  }
  try {
    const response = await api.patch(resolveAgencyPath(role, tripId, 'complete'), {}, {
      __authRole: normalizeRole(role),
    });
    return response.data || {};
  } catch (error) {
    handleTrackingApiError(error);
  }
};
