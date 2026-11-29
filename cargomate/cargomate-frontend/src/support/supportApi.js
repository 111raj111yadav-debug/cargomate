import api from '../api/api';

const normalizeRole = (value) => {
  const normalized = String(value || 'customer').trim().toLowerCase();
  if (normalized === 'driver') return 'agency';
  return normalized === 'agency' ? 'agency' : 'customer';
};

const resolveBookingSupportBasePath = (role, bookingId) => {
  const resolvedRole = normalizeRole(role);
  const prefix = resolvedRole === 'customer' ? 'customer' : 'agency';
  return `/${prefix}/bookings/${bookingId}`;
};

export const getBookingSupportContext = async (
  bookingId,
  { role = 'customer', skipGlobalLoading = false } = {},
) => {
  const resolvedRole = normalizeRole(role);
  const response = await api.get(`${resolveBookingSupportBasePath(resolvedRole, bookingId)}/support-context`, {
    __authRole: resolvedRole,
    __skipGlobalLoading: skipGlobalLoading,
  });
  return response.data || {};
};

export const createBookingSupportRequest = async (
  bookingId,
  { role = 'customer', message, skipGlobalLoading = false } = {},
) => {
  const resolvedRole = normalizeRole(role);
  const response = await api.post(
    `${resolveBookingSupportBasePath(resolvedRole, bookingId)}/support`,
    { message },
    { __authRole: resolvedRole, __skipGlobalLoading: skipGlobalLoading },
  );
  return response.data || {};
};

export const listAdminComplaints = async ({ status = 'all', skipGlobalLoading = false } = {}) => {
  const response = await api.get('/admin/complaints', {
    __authRole: 'admin',
    __skipGlobalLoading: skipGlobalLoading,
    params: { status },
  });
  return response.data || {};
};

export const solveAdminComplaint = async (complaintId, { skipGlobalLoading = false } = {}) => {
  const response = await api.patch(`/admin/complaints/${complaintId}/solve`, {}, {
    __authRole: 'admin',
    __skipGlobalLoading: skipGlobalLoading,
  });
  return response.data || {};
};
