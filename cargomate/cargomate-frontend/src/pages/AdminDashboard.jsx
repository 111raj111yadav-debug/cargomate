import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Users,
  Truck,
  FileText,
  AlertCircle,
  Search,
  Bell,
  Settings,
  ChevronRight,
  Shield,
  Activity,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  Eye,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import './AdminDashboard.css';
import api from '../api/api';
import { InlineLoader } from '../components/loaders/LogisticsLoader';
import { listAdminComplaints, solveAdminComplaint } from '../support/supportApi';
import {
  clearAuthSession,
  getAuthSession,
  setActiveAuthRole,
  subscribeAuthState,
} from '../auth/authSession';

const clearAdminSession = () => {
  clearAuthSession('admin');
};

const formatDocumentLabel = (rawKey) =>
  String(rawKey || '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (char) => char.toUpperCase());

const formatDateLabel = (isoValue) => {
  if (!isoValue) return '-';
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return '-';
  return parsed.toLocaleDateString();
};

const formatMoney = (value) => `Rs ${Number(value || 0).toLocaleString()}`;

const formatStatusLabel = (value) => {
  const normalized = String(value || '').replace(/[_-]+/g, ' ').trim();
  if (!normalized) return '-';
  return normalized.replace(/\b\w/g, (char) => char.toUpperCase());
};

const getActivityColor = (type) => {
  switch (type) {
    case 'success':
      return 'activity-success';
    case 'warning':
      return 'activity-warning';
    case 'info':
      return 'activity-info';
    default:
      return 'activity-default';
  }
};

const getPriorityColor = (priority) => {
  switch (priority) {
    case 'high':
      return 'priority-high';
    case 'medium':
      return 'priority-medium';
    case 'low':
      return 'priority-low';
    default:
      return 'priority-default';
  }
};

const normalizeAccountRole = (value) => {
  const normalized = String(value || '').toLowerCase().trim();
  if (!normalized) return 'user';
  return normalized === 'driver' ? 'agency' : normalized;
};

const getUserRolePriority = (role) => {
  const normalizedRole = normalizeAccountRole(role);
  if (normalizedRole === 'agency') return 'high';
  if (normalizedRole === 'customer') return 'medium';
  return 'low';
};

const getRequestStatusPriority = (status) => {
  const normalized = String(status || '').trim().toLowerCase();
  if (!normalized) return 'default';
  if (normalized === 'pending') return 'medium';
  if (['cancelled', 'rejected'].includes(normalized)) return 'high';
  if ([
    'accepted',
    'confirmed',
    'driver_en_route',
    'pickup_near',
    'pickup_arrived',
    'pickup_started',
    'in_transit',
    'in-transit',
    'completed',
    'delivered',
  ].includes(normalized)) {
    return 'low';
  }
  return 'default';
};

const STAT_VISUALS = {
  total_users: {
    icon: Users,
    gradient: 'from-blue-500 to-blue-600',
    lightBg: 'bg-blue-50',
    darkBg: 'bg-blue-500',
  },
  active_vehicles: {
    icon: Truck,
    gradient: 'from-emerald-500 to-emerald-600',
    lightBg: 'bg-emerald-50',
    darkBg: 'bg-emerald-500',
  },
  total_revenue: {
    icon: DollarSign,
    gradient: 'from-violet-500 to-violet-600',
    lightBg: 'bg-violet-50',
    darkBg: 'bg-violet-500',
  },
  pending_tasks: {
    icon: Clock,
    gradient: 'from-amber-500 to-amber-600',
    lightBg: 'bg-amber-50',
    darkBg: 'bg-amber-500',
  },
};

const AdminDashboard = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview');
  const [animate, setAnimate] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [overviewData, setOverviewData] = useState({
    stats: [],
    monthlyData: [],
    statusDistribution: [],
    recentActivity: [],
  });
  const [isOverviewLoading, setIsOverviewLoading] = useState(false);

  const [pendingVerifications, setPendingVerifications] = useState([]);
  const [isVerificationsLoading, setIsVerificationsLoading] = useState(false);
  const [expandedVerificationId, setExpandedVerificationId] = useState(null);
  const [verificationFilter, setVerificationFilter] = useState('all');
  const [verificationCounts, setVerificationCounts] = useState({
    all: 0,
    agency: 0,
    customer: 0,
  });

  const [users, setUsers] = useState([]);
  const [isUsersLoading, setIsUsersLoading] = useState(false);

  const [vehicles, setVehicles] = useState([]);
  const [isVehiclesLoading, setIsVehiclesLoading] = useState(false);
  const [requests, setRequests] = useState([]);
  const [isRequestsLoading, setIsRequestsLoading] = useState(false);
  const [requestFilter, setRequestFilter] = useState('all');
  const [complaints, setComplaints] = useState([]);
  const [isComplaintsLoading, setIsComplaintsLoading] = useState(false);
  const [complaintFilter, setComplaintFilter] = useState('open');
  const [reviewModal, setReviewModal] = useState({
    open: false,
    type: null,
    loading: false,
    title: '',
    data: null,
    error: '',
  });
  const [activeDocumentId, setActiveDocumentId] = useState(null);

  const fetchOverviewData = async (options = {}) => {
    const { silent = false, skipGlobalLoading = false } = options;
    try {
      if (!silent) setIsOverviewLoading(true);
      const response = await api.get('/admin/dashboard/overview', {
        __skipGlobalLoading: skipGlobalLoading,
      });
      setOverviewData({
        stats: Array.isArray(response.data?.stats) ? response.data.stats : [],
        monthlyData: Array.isArray(response.data?.monthlyData) ? response.data.monthlyData : [],
        statusDistribution: Array.isArray(response.data?.statusDistribution)
          ? response.data.statusDistribution
          : [],
        recentActivity: Array.isArray(response.data?.recentActivity)
          ? response.data.recentActivity
          : [],
      });
    } finally {
      if (!silent) setIsOverviewLoading(false);
    }
  };

  const fetchPendingVerifications = async (options = {}) => {
    const { silent = false, skipGlobalLoading = false } = options;
    try {
      if (!silent) setIsVerificationsLoading(true);
      const [agencyResponse, customerResponse] = await Promise.all([
        api.get('/admin/agency-profiles', {
          __skipGlobalLoading: skipGlobalLoading,
          params: { status: 'pending', includeDocuments: true },
        }),
        api.get('/admin/customer-profiles', {
          __skipGlobalLoading: skipGlobalLoading,
          params: { status: 'pending', includeDocuments: true },
        }),
      ]);
      const agencyProfiles = Array.isArray(agencyResponse.data?.profiles)
        ? agencyResponse.data.profiles
        : [];
      const customerProfiles = Array.isArray(customerResponse.data?.profiles)
        ? customerResponse.data.profiles
        : [];

      const now = Date.now();
      const mappedAgencies = agencyProfiles.map((profile) => {
        const formData = profile.formData || {};
        const submittedTs = profile.submittedAt ? new Date(profile.submittedAt).getTime() : now;
        const daysPending = Math.max(0, Math.floor((now - submittedTs) / (1000 * 60 * 60 * 24)));

        return {
          ...profile,
          uid: `agency-${profile.id}`,
          profileType: 'agency',
          submittedAtTs: submittedTs,
          owner:
            formData.companyName ||
            formData.fullName ||
            profile.driverName ||
            'Unknown Agency',
          vehicle: `${formData.fullName || profile.driverName || 'Agency'} - ${
            formData.mobile || 'No mobile'
          }`,
          type: 'Agency Profile Verification',
          priority: daysPending >= 7 ? 'high' : daysPending >= 3 ? 'medium' : 'low',
          date: profile.submittedAt ? profile.submittedAt.slice(0, 10) : '-',
          documentCount: Number(profile.documentCount || 0),
          documents: profile.documents || {},
        };
      });

      const mappedCustomers = customerProfiles.map((profile) => {
        const formData = profile.formData || {};
        const submittedTs = profile.submittedAt ? new Date(profile.submittedAt).getTime() : now;
        const daysPending = Math.max(0, Math.floor((now - submittedTs) / (1000 * 60 * 60 * 24)));

        return {
          ...profile,
          uid: `customer-${profile.id}`,
          profileType: 'customer',
          submittedAtTs: submittedTs,
          owner:
            formData.businessName ||
            formData.fullName ||
            profile.customerName ||
            'Unknown Customer',
          vehicle: `${formData.fullName || profile.customerName || 'Customer'} - ${
            formData.mobile || 'No mobile'
          }`,
          type: 'Customer Profile Verification',
          priority: daysPending >= 7 ? 'high' : daysPending >= 3 ? 'medium' : 'low',
          date: profile.submittedAt ? profile.submittedAt.slice(0, 10) : '-',
          documentCount: Number(profile.documentCount || 0),
          documents: profile.documents || {},
        };
      });

      const combined = [...mappedAgencies, ...mappedCustomers].sort(
        (a, b) => (b.submittedAtTs || 0) - (a.submittedAtTs || 0),
      );

      setPendingVerifications(combined);
      setVerificationCounts({
        all: combined.length,
        agency: mappedAgencies.length,
        customer: mappedCustomers.length,
      });
    } finally {
      if (!silent) setIsVerificationsLoading(false);
    }
  };

  const fetchUsers = async (options = {}) => {
    const { silent = false, skipGlobalLoading = false } = options;
    try {
      if (!silent) setIsUsersLoading(true);
      const response = await api.get('/admin/users', {
        __skipGlobalLoading: skipGlobalLoading,
        params: { role: 'all', limit: 300 },
      });
      const nextUsers = Array.isArray(response.data?.users) ? response.data.users : [];
      setUsers(
        nextUsers.map((user) => ({
          ...user,
          role: normalizeAccountRole(user.role),
        })),
      );
    } finally {
      if (!silent) setIsUsersLoading(false);
    }
  };

  const fetchVehicles = async (options = {}) => {
    const { silent = false, skipGlobalLoading = false } = options;
    try {
      if (!silent) setIsVehiclesLoading(true);
      const response = await api.get('/admin/vehicles', {
        __skipGlobalLoading: skipGlobalLoading,
        params: { status: 'all', limit: 300 },
      });
      setVehicles(Array.isArray(response.data?.vehicles) ? response.data.vehicles : []);
    } finally {
      if (!silent) setIsVehiclesLoading(false);
    }
  };

  const fetchRequests = async (status = requestFilter, options = {}) => {
    const { silent = false, skipGlobalLoading = false } = options;
    try {
      if (!silent) setIsRequestsLoading(true);
      const response = await api.get('/admin/transport-requests', {
        __skipGlobalLoading: skipGlobalLoading,
        params: { status: status || 'all', limit: 500 },
      });
      setRequests(Array.isArray(response.data?.requests) ? response.data.requests : []);
    } finally {
      if (!silent) setIsRequestsLoading(false);
    }
  };

  const fetchComplaints = async (status = complaintFilter, options = {}) => {
    const { silent = false } = options;
    try {
      if (!silent) setIsComplaintsLoading(true);
      const response = await listAdminComplaints({
        status: status || 'all',
        skipGlobalLoading: silent,
      });
      setComplaints(Array.isArray(response?.complaints) ? response.complaints : []);
    } finally {
      if (!silent) setIsComplaintsLoading(false);
    }
  };

  const loadDashboardData = async () => {
    await Promise.all([
      fetchOverviewData(),
      fetchPendingVerifications(),
      fetchUsers(),
      fetchVehicles(),
      fetchRequests(),
      fetchComplaints(),
    ]);
  };

  const handleVerificationDecision = async (profileId, status, profileType) => {
    const reviewNote =
      status === 'rejected'
        ? window.prompt('Reason for rejection (optional):', '') || ''
        : '';
    try {
      const endpoint =
        profileType === 'customer'
          ? `/admin/customer-profiles/${profileId}/status`
          : `/admin/agency-profiles/${profileId}/status`;
      await api.patch(endpoint, {
        status,
        reviewNote,
      });
      await Promise.all([fetchPendingVerifications(), fetchOverviewData(), fetchUsers()]);
    } catch (error) {
      alert(error?.response?.data?.detail || 'Unable to update verification status');
    }
  };

  const handleRequestFilterChange = (value) => {
    setRequestFilter(value);
    fetchRequests(value);
  };

  const handleComplaintFilterChange = (value) => {
    setComplaintFilter(value);
    fetchComplaints(value);
  };

  const handleSolveComplaint = async (complaintId) => {
    if (!complaintId) return;
    try {
      const response = await solveAdminComplaint(complaintId, { skipGlobalLoading: true });
      const updatedComplaint = response?.complaint || null;
      setComplaints((prev) => prev.map((complaint) => (
        complaint.id === complaintId
          ? (updatedComplaint || { ...complaint, status: 'solved' })
          : complaint
      )));
    } catch (error) {
      alert(error?.response?.data?.detail || 'Unable to mark complaint as solved');
    }
  };

  const closeReviewModal = () => {
    setReviewModal({
      open: false,
      type: null,
      loading: false,
      title: '',
      data: null,
      error: '',
    });
  };

  const formatFieldValue = (value) => {
    if (value === null || value === undefined || value === '') return '-';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
  };

  const openDocument = async (document) => {
    if (!document) return;

    if (document.dataUrl) {
      window.open(document.dataUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (!document.fileId) {
      alert('Document is not available');
      return;
    }

    try {
      setActiveDocumentId(document.fileId);
      const response = await api.get(`/admin/documents/${document.fileId}`, {
        responseType: 'blob',
      });
      const contentType =
        response?.headers?.['content-type'] ||
        document.contentType ||
        'application/octet-stream';
      const blob = new Blob([response.data], { type: contentType });
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      alert(error?.response?.data?.detail || 'Unable to open document');
    } finally {
      setActiveDocumentId(null);
    }
  };

  const openUserReview = async (user) => {
    if (!user?.id) return;
    setReviewModal({
      open: true,
      type: 'user',
      loading: true,
      title: `User Review: ${user.name || 'Unknown User'}`,
      data: null,
      error: '',
    });

    try {
      const response = await api.get(`/admin/users/${user.id}/review`);
      setReviewModal((prev) => ({
        ...prev,
        loading: false,
        data: response.data || null,
      }));
    } catch (error) {
      setReviewModal((prev) => ({
        ...prev,
        loading: false,
        error: error?.response?.data?.detail || 'Unable to load user review',
      }));
    }
  };

  const openRequestReview = async (request) => {
    if (!request?.id) return;
    setReviewModal({
      open: true,
      type: 'request',
      loading: true,
      title: `Request Review: ${request.id}`,
      data: null,
      error: '',
    });

    try {
      const response = await api.get(`/admin/transport-requests/${request.id}/review`);
      setReviewModal((prev) => ({
        ...prev,
        loading: false,
        data: response.data || null,
      }));
    } catch (error) {
      setReviewModal((prev) => ({
        ...prev,
        loading: false,
        error: error?.response?.data?.detail || 'Unable to load request review',
      }));
    }
  };

  // Bootstrap must execute once per navigation mount for admin session validation.
  useEffect(() => {
    let mounted = true;

    const hasAdminSession = () => {
      const session = getAuthSession('admin');
      if (!session?.token) return false;
      setActiveAuthRole('admin', { notify: false });
      return true;
    };

    if (!hasAdminSession()) {
      navigate('/admin/login', { replace: true });
      return undefined;
    }

    const unsubscribe = subscribeAuthState(() => {
      if (!mounted) return;
      if (!hasAdminSession()) {
        navigate('/admin/login', { replace: true });
      }
    });

    const bootstrap = async () => {
      try {
        await api.get('/admin/session', { __authRole: 'admin' });
        if (!mounted) return;
        await loadDashboardData();
        if (mounted) setAnimate(true);
      } catch {
        clearAdminSession();
        if (mounted) navigate('/admin/login', { replace: true });
      }
    };

    bootstrap();
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poller intentionally keys off active tab and request filter only.
  useEffect(() => {
    const timer = setInterval(() => {
      if (activeTab === 'overview') {
        void Promise.all([
          fetchOverviewData({ silent: true, skipGlobalLoading: true }),
          fetchPendingVerifications({ silent: true, skipGlobalLoading: true }),
        ]);
        return;
      }
      if (activeTab === 'verifications') {
        void fetchPendingVerifications({ silent: true, skipGlobalLoading: true });
        return;
      }
      if (activeTab === 'users') {
        void fetchUsers({ silent: true, skipGlobalLoading: true });
        return;
      }
      if (activeTab === 'vehicles') {
        void fetchVehicles({ silent: true, skipGlobalLoading: true });
        return;
      }
      if (activeTab === 'complaints') {
        void fetchComplaints(complaintFilter, { silent: true });
        return;
      }
      if (activeTab === 'requests') {
        void fetchRequests(requestFilter, { silent: true, skipGlobalLoading: true });
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [activeTab, complaintFilter, requestFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLogout = () => {
    clearAdminSession();
    navigate('/admin/login', { replace: true });
  };

  const stats = useMemo(
    () =>
      (overviewData.stats || []).map((stat) => ({
        ...stat,
        ...STAT_VISUALS[stat.id],
      })),
    [overviewData.stats],
  );

  const filteredUsers = useMemo(() => {
    if (!searchTerm.trim()) return users;
    const needle = searchTerm.toLowerCase();
    return users.filter(
      (user) =>
        String(user.name || '').toLowerCase().includes(needle) ||
        String(user.email || '').toLowerCase().includes(needle) ||
        String(normalizeAccountRole(user.role)).toLowerCase().includes(needle),
    );
  }, [searchTerm, users]);

  const filteredVehicles = useMemo(() => {
    if (!searchTerm.trim()) return vehicles;
    const needle = searchTerm.toLowerCase();
    return vehicles.filter(
      (vehicle) =>
        String(vehicle.vehicleNumber || '').toLowerCase().includes(needle) ||
        String(vehicle.driverName || '').toLowerCase().includes(needle) ||
        String(vehicle.source || '').toLowerCase().includes(needle) ||
        String(vehicle.destination || '').toLowerCase().includes(needle),
    );
  }, [searchTerm, vehicles]);

  const filteredRequests = useMemo(() => {
    if (!searchTerm.trim()) return requests;
    const needle = searchTerm.toLowerCase();
    return requests.filter(
      (request) =>
        String(request.customerName || '').toLowerCase().includes(needle) ||
        String(request.customerEmail || '').toLowerCase().includes(needle) ||
        String(request.driverName || '').toLowerCase().includes(needle) ||
        String(request.vehicleNumber || '').toLowerCase().includes(needle) ||
        String(request.fromCity || '').toLowerCase().includes(needle) ||
        String(request.toCity || '').toLowerCase().includes(needle),
    );
  }, [searchTerm, requests]);

  const filteredComplaints = useMemo(() => {
    if (!searchTerm.trim()) return complaints;
    const needle = searchTerm.toLowerCase();
    return complaints.filter((complaint) =>
      [
        complaint.message,
        complaint.booking?.id,
        complaint.booking?.route,
        complaint.booking?.fromCity,
        complaint.booking?.toCity,
        complaint.submittedBy?.name,
        complaint.submittedBy?.email,
        complaint.oppositeParty?.name,
        complaint.oppositeParty?.email,
      ].some((value) => String(value || '').toLowerCase().includes(needle))
    );
  }, [searchTerm, complaints]);

  const visibleVerifications = useMemo(() => {
    if (verificationFilter === 'all') return pendingVerifications;
    return pendingVerifications.filter((item) => item.profileType === verificationFilter);
  }, [pendingVerifications, verificationFilter]);

  const renderDocumentButtons = (documents = {}) => {
    const entries = Object.entries(documents).filter(
      ([, value]) => value && (value.fileId || value.dataUrl || value.name),
    );

    if (entries.length === 0) {
      return <p className="verification-meta">No uploaded documents.</p>;
    }

    return (
      <div className="verification-documents-list">
        {entries.map(([documentKey, value]) => (
          <button
            key={documentKey}
            type="button"
            className="verification-document-link"
            onClick={() => openDocument(value)}
            disabled={Boolean(value.fileId) && activeDocumentId === value.fileId}
          >
            {activeDocumentId === value.fileId ? 'Opening...' : formatDocumentLabel(documentKey)}
          </button>
        ))}
      </div>
    );
  };

  const renderProfileReviewSection = (title, profile) => {
    if (!profile) {
      return (
        <section className="review-section">
          <h3 className="review-title">{title}</h3>
          <p className="verification-meta">No profile submitted.</p>
        </section>
      );
    }

    const fields = Object.entries(profile.formData || {}).filter(
      ([, value]) => value !== null && value !== undefined && value !== '',
    );

    return (
      <section className="review-section">
        <h3 className="review-title">{title}</h3>
        <p className="verification-meta">
          Status: {profile.verificationStatus || '-'} | Documents: {profile.documentCount || 0}
        </p>
        <div className="review-grid">
          {fields.map(([field, value]) => (
            <div key={field} className="review-field">
              <span className="review-field-label">{formatDocumentLabel(field)}</span>
              <span className="review-field-value">{formatFieldValue(value)}</span>
            </div>
          ))}
        </div>
        {renderDocumentButtons(profile.documents || {})}
      </section>
    );
  };

  const renderUserReview = () => {
    const data = reviewModal.data || {};
    const user = data.user || {};

    return (
      <div className="review-content">
        <section className="review-section">
          <h3 className="review-title">User Details</h3>
          <div className="review-grid">
            <div className="review-field">
              <span className="review-field-label">Name</span>
              <span className="review-field-value">{formatFieldValue(user.name)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Email</span>
              <span className="review-field-value">{formatFieldValue(user.email)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Role</span>
              <span className="review-field-value">{formatFieldValue(normalizeAccountRole(user.role))}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Mobile</span>
              <span className="review-field-value">{formatFieldValue(user.mobile)}</span>
            </div>
          </div>
        </section>
        {renderProfileReviewSection('Agency Profile', data.agencyProfile || data.driverProfile)}
        {renderProfileReviewSection('Customer Profile', data.customerProfile)}
      </div>
    );
  };

  const renderRequestReview = () => {
    const data = reviewModal.data || {};
    const request = data.request || {};

    return (
      <div className="review-content">
        <section className="review-section">
          <h3 className="review-title">Request Details</h3>
          <div className="review-grid">
            <div className="review-field">
              <span className="review-field-label">Route</span>
              <span className="review-field-value">
                {formatFieldValue(request.fromCity)} to {formatFieldValue(request.toCity)}
              </span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Status</span>
              <span className="review-field-value">{formatStatusLabel(request.status)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Cargo</span>
              <span className="review-field-value">
                {formatFieldValue(request.cargoType)} ({formatFieldValue(request.cargoWeight)} kg)
              </span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Total Amount</span>
              <span className="review-field-value">{formatMoney(request.totalAmount)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Booking Date</span>
              <span className="review-field-value">{formatDateLabel(request.bookingDate)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Travel Date</span>
              <span className="review-field-value">{formatDateLabel(request.travelDate)}</span>
            </div>
          </div>
        </section>
        <section className="review-section">
          <h3 className="review-title">Agency User</h3>
          <div className="review-grid">
            <div className="review-field">
              <span className="review-field-label">Name</span>
              <span className="review-field-value">{formatFieldValue((data.agencyUser || data.driverUser)?.name)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Email</span>
              <span className="review-field-value">{formatFieldValue((data.agencyUser || data.driverUser)?.email)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Mobile</span>
              <span className="review-field-value">{formatFieldValue((data.agencyUser || data.driverUser)?.mobile)}</span>
            </div>
          </div>
        </section>
        <section className="review-section">
          <h3 className="review-title">Customer User</h3>
          <div className="review-grid">
            <div className="review-field">
              <span className="review-field-label">Name</span>
              <span className="review-field-value">{formatFieldValue(data.customerUser?.name)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Email</span>
              <span className="review-field-value">{formatFieldValue(data.customerUser?.email)}</span>
            </div>
            <div className="review-field">
              <span className="review-field-label">Mobile</span>
              <span className="review-field-value">{formatFieldValue(data.customerUser?.mobile)}</span>
            </div>
          </div>
        </section>
        {renderProfileReviewSection('Agency Profile', data.agencyProfile || data.driverProfile)}
        {renderProfileReviewSection('Customer Profile', data.customerProfile)}
      </div>
    );
  };

  const renderVerificationCard = (item, index) => {
    const MetaIcon = item.profileType === 'customer' ? Users : Truck;
    return (
      <div
        key={item.uid}
        style={{ animationDelay: `${index * 100}ms` }}
        className="verification-item"
      >
        <div className="verification-info">
          <div className="verification-owner-section">
            <h3 className="verification-owner">{item.owner}</h3>
            <span className={`priority-badge ${getPriorityColor(item.priority)}`}>
              {item.priority}
            </span>
          </div>
          <p className="verification-vehicle">
            <MetaIcon className="vehicle-icon" />
            <span>{item.vehicle}</span>
          </p>
          <p className="verification-meta">
            {item.type} - {item.documentCount} documents - {item.date}
          </p>
        </div>

        <div className="verification-actions">
          <button
            className="approve-btn"
            onClick={() => handleVerificationDecision(item.id, 'approved', item.profileType)}
          >
            {item.profileType === 'agency' ? 'Approve Agency' : 'Approve'}
          </button>
          <button
            className="review-btn"
            onClick={() =>
              setExpandedVerificationId((prev) => (prev === item.uid ? null : item.uid))
            }
          >
            {expandedVerificationId === item.uid ? 'Hide' : 'Review'}
          </button>
        </div>

        {expandedVerificationId === item.uid && (
          <div className="verification-documents">
            {renderDocumentButtons(item.documents || {})}
            <div className="verification-actions">
              <button
                className="review-btn"
                onClick={() => handleVerificationDecision(item.id, 'rejected', item.profileType)}
              >
                Reject
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <div className="header-content">
          <div className="header-left">
            <div className="logo-container">
              <div className="logo-blur"></div>
              <div className="logo-icon">
                <Truck className="logo-truck" />
              </div>
            </div>
            <div className="brand-info">
              <h1 className="brand-title">CargoMate</h1>
              <p className="brand-subtitle">Enterprise Admin Portal</p>
            </div>
          </div>

          <div className="header-right">
            <div className="search-container">
              <Search className="search-icon" />
              <input
                type="text"
                placeholder="Search users, vehicles..."
                className="search-input"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </div>

            <button className="icon-button" title="Notifications">
              <Bell className="icon" />
              <span className="notification-badge"></span>
            </button>

            <button className="icon-button" title="Settings">
              <Settings className="icon" />
            </button>

            <button className="icon-button" onClick={handleLogout} title="Logout">
              Logout
            </button>

            <div className="user-section">
              <div className="user-info">
                <p className="user-name">{getAuthSession('admin')?.name || 'Admin User'}</p>
                <p className="user-role">Super Admin</p>
              </div>
              <div className="user-avatar">AU</div>
            </div>
          </div>
        </div>
      </header>

      <div className="navigation-bar">
        <div className="nav-content">
          <nav className="nav-tabs">
            {[
              { id: 'overview', label: 'Overview', icon: Activity },
              { id: 'users', label: 'Users', icon: Users },
              { id: 'requests', label: 'Requests', icon: FileText },
              { id: 'vehicles', label: 'Vehicles', icon: Truck },
              { id: 'complaints', label: 'Complaints', icon: AlertCircle },
              { id: 'verifications', label: 'Verifications', icon: Shield },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`nav-tab ${activeTab === tab.id ? 'nav-tab-active' : ''}`}
                >
                  <Icon className="nav-icon" />
                  <span>{tab.label}</span>
                  {activeTab === tab.id && <div className="nav-indicator"></div>}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <main className="main-content">
        {activeTab === 'overview' && (
          <div className="overview-content">
            <div className={`stats-grid ${animate ? 'stats-grid-animate' : ''}`}>
              {stats.map((stat, index) => {
                const Icon = stat.icon || Activity;
                const TrendIcon = stat.trend === 'up' ? ArrowUpRight : ArrowDownRight;
                const isRevenue = stat.id === 'total_revenue';
                const displayValue = isRevenue
                  ? formatMoney(stat.value)
                  : Number(stat.value || 0).toLocaleString();

                return (
                  <div
                    key={stat.id || index}
                    style={{ transitionDelay: `${index * 100}ms` }}
                    className="stat-card"
                  >
                    <div
                      className={`stat-card-overlay gradient-${String(stat.gradient || 'from-blue-500').split(' ')[0].replace('from-', '')}`}
                    ></div>
                    <div className="stat-card-content">
                      <div className="stat-card-header">
                        <div className={`stat-icon-container ${stat.lightBg || 'bg-blue-50'}`}>
                          <Icon className={`stat-icon ${(stat.darkBg || 'bg-blue-500').replace('bg-', 'text-')}`} />
                        </div>
                        <div
                          className={`stat-trend ${stat.trend === 'up' ? 'trend-up' : 'trend-down'}`}
                        >
                          <TrendIcon className="trend-icon" />
                          <span className="trend-value">{Number(stat.change || 0).toFixed(1)}%</span>
                        </div>
                      </div>
                      <div className="stat-details">
                        <p className="stat-title">{stat.title}</p>
                        <p className="stat-value">{displayValue}</p>
                      </div>
                    </div>
                    <div className="stat-card-decoration"></div>
                  </div>
                );
              })}
            </div>

            <div className="charts-grid">
              <div className="chart-card chart-card-large">
                <div className="chart-header">
                  <div>
                    <h2 className="chart-title">Platform Analytics</h2>
                    <p className="chart-subtitle">Monthly users, vehicles and revenue</p>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={320}>
                  <AreaChart data={overviewData.monthlyData}>
                    <defs>
                      <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="colorUsers" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="month" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                    <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: 'none',
                        borderRadius: '12px',
                        boxShadow: '0 10px 40px rgba(0,0,0,0.1)',
                      }}
                    />
                    <Area type="monotone" dataKey="revenue" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorRevenue)" />
                    <Area type="monotone" dataKey="users" stroke="#8b5cf6" strokeWidth={3} fillOpacity={1} fill="url(#colorUsers)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="chart-card">
                <div className="chart-header-simple">
                  <h2 className="chart-title">Verification Status</h2>
                </div>
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie
                      data={overviewData.statusDistribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={90}
                      fill="#8884d8"
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {(overviewData.statusDistribution || []).map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: 'none',
                        borderRadius: '12px',
                        boxShadow: '0 10px 40px rgba(0,0,0,0.1)',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="complaints-legend">
                  {(overviewData.statusDistribution || []).map((item, index) => (
                    <div key={index} className="legend-item">
                      <div className="legend-color-dot" style={{ backgroundColor: item.color }}></div>
                      <span className="legend-label">{item.name}</span>
                      <span className="legend-value">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="activity-grid">
              <div className="activity-card">
                <div className="activity-header">
                  <div>
                    <h2 className="activity-title">Recent Activity</h2>
                    <p className="activity-subtitle">Live admin activity feed</p>
                  </div>
                  <button className="view-all-btn" onClick={() => setActiveTab('verifications')}>
                    <span>View Verifications</span>
                    <ChevronRight className="chevron-icon" />
                  </button>
                </div>

                <div className="activity-list">
                  {(overviewData.recentActivity || []).length === 0 && (
                    <p className="activity-time">No recent activity available.</p>
                  )}
                  {(overviewData.recentActivity || []).map((activity, index) => (
                    <div
                      key={activity.id || index}
                      style={{ animationDelay: `${index * 100}ms` }}
                      className="activity-item"
                    >
                      <div className="activity-avatar-container">
                        <div className={`activity-avatar ${getActivityColor(activity.type)}`}>
                          {activity.avatar}
                        </div>
                        <div className={`activity-status-dot ${getActivityColor(activity.type)}`}></div>
                      </div>
                      <div className="activity-details">
                        <p className="activity-user">{activity.user}</p>
                        <p className="activity-action">{activity.action}</p>
                        <p className="activity-time">{activity.time}</p>
                      </div>
                      <ChevronRight className="activity-chevron" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="verification-card">
                <div className="verification-header">
                  <div>
                    <h2 className="verification-title">Pending Verifications</h2>
                    <p className="verification-subtitle">Requires your attention</p>
                  </div>
                  <button className="view-all-btn" onClick={() => setActiveTab('verifications')}>
                    <span>View All</span>
                    <ChevronRight className="chevron-icon" />
                  </button>
                </div>

                <div className="verification-list">
                  {isVerificationsLoading && <InlineLoader label="Loading pending verifications..." />}
                  {!isVerificationsLoading && pendingVerifications.length === 0 && (
                    <p className="verification-meta">No pending verifications.</p>
                  )}
                  {!isVerificationsLoading &&
                    pendingVerifications.slice(0, 3).map((item, index) =>
                      renderVerificationCard(item, index),
                    )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'verifications' && (
          <div className="verification-card">
            <div className="verification-header">
              <div>
                <h2 className="verification-title">Profile Verifications</h2>
                <p className="verification-subtitle">Review agency and customer documents and approve/reject</p>
              </div>
              <div className="verification-filters">
                <button
                  className={`verification-filter-btn ${
                    verificationFilter === 'all' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => setVerificationFilter('all')}
                >
                  All ({verificationCounts.all})
                </button>
                <button
                  className={`verification-filter-btn ${
                    verificationFilter === 'agency' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => setVerificationFilter('agency')}
                >
                  Agencies ({verificationCounts.agency})
                </button>
                <button
                  className={`verification-filter-btn ${
                    verificationFilter === 'customer' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => setVerificationFilter('customer')}
                >
                  Customers ({verificationCounts.customer})
                </button>
              </div>
            </div>
            <div className="verification-list">
              {isVerificationsLoading && <InlineLoader label="Loading pending verifications..." />}
              {!isVerificationsLoading && visibleVerifications.length === 0 && (
                <p className="verification-meta">No pending verifications.</p>
              )}
              {!isVerificationsLoading &&
                visibleVerifications.map((item, index) => renderVerificationCard(item, index))}
            </div>
          </div>
        )}

        {activeTab === 'requests' && (
          <div className="verification-card">
            <div className="verification-header">
              <div>
                <h2 className="verification-title">Transport Requests</h2>
                <p className="verification-subtitle">Track customer bookings and agency assignments</p>
              </div>
              <div className="verification-filters">
                <button
                  className={`verification-filter-btn ${
                    requestFilter === 'all' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => handleRequestFilterChange('all')}
                >
                  All
                </button>
                <button
                  className={`verification-filter-btn ${
                    requestFilter === 'pending' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => handleRequestFilterChange('pending')}
                >
                  Pending
                </button>
                <button
                  className={`verification-filter-btn ${
                    requestFilter === 'confirmed' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => handleRequestFilterChange('confirmed')}
                >
                  Confirmed
                </button>
                <button
                  className={`verification-filter-btn ${
                    requestFilter === 'completed' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => handleRequestFilterChange('completed')}
                >
                  Completed
                </button>
              </div>
            </div>
            <div className="verification-list">
              {isRequestsLoading && <InlineLoader label="Loading requests..." />}
              {!isRequestsLoading && filteredRequests.length === 0 && (
                <p className="verification-meta">No requests found.</p>
              )}
              {!isRequestsLoading &&
                filteredRequests.map((request) => (
                  <div key={request.id} className="verification-item">
                    <div className="verification-info">
                      <div className="verification-owner-section">
                        <h3 className="verification-owner">{request.customerName || 'Customer'}</h3>
                        <span
                          className={`priority-badge ${getPriorityColor(
                            getRequestStatusPriority(request.status),
                          )}`}
                        >
                          {formatStatusLabel(request.status || 'pending')}
                        </span>
                      </div>
                      <p className="verification-meta">
                        {request.fromCity || '-'} {' -> '} {request.toCity || '-'} {' | '} {request.cargoWeight || 0} kg
                      </p>
                      <p className="verification-meta">
                        Driver: {request.driverName || '-'} | Vehicle: {request.vehicleNumber || '-'}
                      </p>
                      <p className="verification-meta">
                        Contact: {request.customerMobile || '-'} | {request.customerEmail || '-'}
                      </p>
                      <p className="verification-meta">
                        Booked: {formatDateLabel(request.bookingDate)} | Travel: {formatDateLabel(request.travelDate)}
                      </p>
                    </div>
                    <div className="verification-actions">
                      <button type="button" className="review-btn" onClick={() => openRequestReview(request)}>
                        <Eye className="action-icon" />
                        <span>View</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {activeTab === 'users' && (
          <div className="verification-card">
            <div className="verification-header">
              <div>
                <h2 className="verification-title">All Users</h2>
                <p className="verification-subtitle">Dynamic user list from backend</p>
              </div>
            </div>
            <div className="verification-list">
              {isUsersLoading && <InlineLoader label="Loading users..." />}
              {!isUsersLoading && filteredUsers.length === 0 && (
                <p className="verification-meta">No users found.</p>
              )}
              {!isUsersLoading &&
                filteredUsers.map((user) => (
                  <div key={user.id} className="verification-item">
                    <div className="verification-info">
                      <div className="verification-owner-section">
                        <h3 className="verification-owner">{user.name || 'Unknown User'}</h3>
                        <span className={`priority-badge ${getPriorityColor(getUserRolePriority(user.role))}`}>
                          {normalizeAccountRole(user.role)}
                        </span>
                      </div>
                      <p className="verification-meta">{user.email || '-'}</p>
                      <p className="verification-meta">
                        Mobile: {user.mobile || '-'} | Agency profile: {user.driverProfileStatus || '-'} | Customer profile: {user.customerProfileStatus || '-'}
                      </p>
                      <p className="verification-meta">Joined: {formatDateLabel(user.createdAt)}</p>
                    </div>
                    <div className="verification-actions">
                      <button type="button" className="review-btn" onClick={() => openUserReview(user)}>
                        <Eye className="action-icon" />
                        <span>Review</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {activeTab === 'vehicles' && (
          <div className="verification-card">
            <div className="verification-header">
              <div>
                <h2 className="verification-title">All Vehicles</h2>
                <p className="verification-subtitle">Dynamic vehicle/transport list from backend</p>
              </div>
            </div>
            <div className="verification-list">
              {isVehiclesLoading && <InlineLoader label="Loading vehicles..." />}
              {!isVehiclesLoading && filteredVehicles.length === 0 && (
                <p className="verification-meta">No vehicles found.</p>
              )}
              {!isVehiclesLoading &&
                filteredVehicles.map((vehicle) => (
                  <div key={vehicle.id} className="verification-item">
                    <div className="verification-info">
                      <div className="verification-owner-section">
                        <h3 className="verification-owner">{vehicle.vehicleNumber || '-'}</h3>
                        <span className={`priority-badge ${getPriorityColor(vehicle.status === 'active' ? 'low' : 'medium')}`}>
                          {vehicle.status || '-'}
                        </span>
                      </div>
                      <p className="verification-meta">
                        {vehicle.vehicleType || '-'} - {vehicle.loadCapacity || 0} kg
                      </p>
                      <p className="verification-meta">
                        Route: {vehicle.source || '-'} {' -> '} {vehicle.destination || '-'}
                      </p>
                      <p className="verification-meta">
                        Driver: {vehicle.driverName || '-'} - {vehicle.driverNumber || '-'}
                      </p>
                      <p className="verification-meta">
                        Price: {formatMoney(vehicle.price)} - Date: {vehicle.date || '-'} {vehicle.time || ''}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {activeTab === 'complaints' && (
          <div className="verification-card">
            <div className="verification-header">
              <div>
                <h2 className="verification-title">Complaints &amp; Support</h2>
                <p className="verification-subtitle">Completed-trip support tickets raised by customers and agencies</p>
              </div>
              <div className="verification-filters">
                <button
                  className={`verification-filter-btn ${
                    complaintFilter === 'open' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => handleComplaintFilterChange('open')}
                >
                  Open
                </button>
                <button
                  className={`verification-filter-btn ${
                    complaintFilter === 'solved' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => handleComplaintFilterChange('solved')}
                >
                  Solved
                </button>
                <button
                  className={`verification-filter-btn ${
                    complaintFilter === 'all' ? 'verification-filter-btn-active' : ''
                  }`}
                  onClick={() => handleComplaintFilterChange('all')}
                >
                  All
                </button>
              </div>
            </div>
            <div className="verification-list">
              {isComplaintsLoading && <InlineLoader label="Loading complaints..." />}
              {!isComplaintsLoading && filteredComplaints.length === 0 && (
                <p className="verification-meta">No support tickets found.</p>
              )}
              {!isComplaintsLoading &&
                filteredComplaints.map((complaint) => (
                  <div key={complaint.id} className="verification-item complaint-card">
                    <div className="verification-info">
                      <div className="verification-owner-section">
                        <h3 className="verification-owner">{complaint.submittedBy?.name || 'User'}</h3>
                        <span
                          className={`priority-badge ${getPriorityColor(
                            complaint.status === 'solved' ? 'low' : 'medium',
                          )}`}
                        >
                          {formatStatusLabel(complaint.status)}
                        </span>
                      </div>
                      <p className="verification-meta">
                        Booking #{String(complaint.booking?.id || '').slice(0, 8).toUpperCase() || '-'} {' | '}
                        {complaint.booking?.fromCity || '-'} {' -> '} {complaint.booking?.toCity || '-'}
                      </p>
                      <p className="verification-meta">
                        Raised by: {formatStatusLabel(complaint.submittedBy?.role) || '-'} {' | '}
                        Against: {complaint.oppositeParty?.name || '-'}
                      </p>
                      <p className="verification-meta">
                        Travel: {formatDateLabel(complaint.booking?.travelDate)} {' | '}
                        Submitted: {formatDateLabel(complaint.createdAt)}
                      </p>
                      <div className="complaint-party-grid">
                        <div className="complaint-party-card">
                          <div className="complaint-party-title">Raised By</div>
                          <div className="complaint-party-value">{complaint.submittedBy?.name || '-'}</div>
                          <div className="complaint-party-meta">{complaint.submittedBy?.email || '-'}</div>
                          <div className="complaint-party-meta">{complaint.submittedBy?.mobile || '-'}</div>
                        </div>
                        <div className="complaint-party-card">
                          <div className="complaint-party-title">Opposite Side</div>
                          <div className="complaint-party-value">{complaint.oppositeParty?.name || '-'}</div>
                          <div className="complaint-party-meta">{complaint.oppositeParty?.email || '-'}</div>
                          <div className="complaint-party-meta">{complaint.oppositeParty?.mobile || '-'}</div>
                        </div>
                      </div>
                      <div className="complaint-message">
                        {complaint.message || 'No message provided.'}
                      </div>
                    </div>
                    <div className="verification-actions">
                      <button type="button" className="review-btn" onClick={() => openRequestReview(complaint.booking)}>
                        <Eye className="action-icon" />
                        <span>View Booking</span>
                      </button>
                      {complaint.status !== 'solved' && (
                        <button type="button" className="approve-btn complaint-solve-btn" onClick={() => handleSolveComplaint(complaint.id)}>
                          <span>Mark Solved</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {reviewModal.open && (
          <div className="review-modal-overlay" onClick={closeReviewModal}>
            <div className="review-modal" onClick={(event) => event.stopPropagation()}>
              <div className="review-modal-header">
                <h2 className="review-modal-title">{reviewModal.title}</h2>
                <button type="button" className="icon-button" onClick={closeReviewModal} title="Close review">
                  <X className="icon" />
                </button>
              </div>
              {reviewModal.loading && <InlineLoader label="Loading review details..." size="sm" />}
              {!reviewModal.loading && reviewModal.error && (
                <p className="verification-meta">{reviewModal.error}</p>
              )}
              {!reviewModal.loading && !reviewModal.error && reviewModal.type === 'user' && renderUserReview()}
              {!reviewModal.loading && !reviewModal.error && reviewModal.type === 'request' && renderRequestReview()}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminDashboard;


