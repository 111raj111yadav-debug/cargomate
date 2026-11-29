import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/api';
import {
  clearAuthSession,
  getAuthSession,
  setActiveAuthRole,
  subscribeAuthState,
} from '../auth/authSession';

const initialFormState = {
  profilePhoto: null,
  userType: null,
  verificationStatus: 'not_submitted',
  aadhaarDocument: null,
  panDocument: null,
  businessDocument: null,
};

const initialFormData = {
  fullName: '',
  mobile: '',
  email: '',
  businessName: '',
  gstNumber: '',
  businessAddress: '',
  aadhaarNumber: '',
  panNumber: '',
};

const APPROVED_LOCKED_FIELDS = new Set(['aadhaarNumber', 'panNumber']);
const APPROVED_LOCKED_DOCUMENT_KEYS = new Set(['aadhaarDocument', 'panDocument', 'businessDocument']);
const PROFILE_STATUS_CONFIG = {
  approved: {
    label: 'Profile Verified',
    badgeClass: 'cp-status-approved',
    cardClass: 'cp-status-card-approved',
    message: 'Profile verified. You can book transports now.',
    info: 'Your account is verified. Booking access is enabled.'
  },
  pending: {
    label: 'Pending Admin Review',
    badgeClass: 'cp-status-pending',
    cardClass: 'cp-status-card-pending',
    message: 'Profile submitted. Waiting for admin approval.',
    info: 'Your documents will be reviewed within 24-48 hours.'
  },
  rejected: {
    label: 'Profile Rejected',
    badgeClass: 'cp-status-rejected',
    cardClass: 'cp-status-card-rejected',
    message: 'Profile rejected. Please update details and resubmit.',
    info: 'Please update your details and resubmit for verification.'
  },
  not_submitted: {
    label: 'Profile Not Submitted',
    badgeClass: 'cp-status-not-submitted',
    cardClass: 'cp-status-card-not-submitted',
    message: 'Complete your profile details to continue.',
    info: 'Submit your profile to enable booking access.'
  }
};

const normalizeProfileStatus = (value) => {
  const normalized = String(value || '').toLowerCase();
  return ['approved', 'pending', 'rejected', 'not_submitted'].includes(normalized)
    ? normalized
    : 'not_submitted';
};

const buildFileLikeSignature = (value) => {
  if (!value || typeof value !== 'object') return '';
  const dataUrl = typeof value.dataUrl === 'string' ? value.dataUrl : '';
  const dataUrlSignature = dataUrl ? `${dataUrl.slice(0, 24)}:${dataUrl.length}` : '';
  return [
    String(value.name || ''),
    String(value.contentType || value.type || ''),
    Number(value.size || 0),
    String(value.fileId || ''),
    dataUrlSignature,
  ].join('|');
};

const buildCustomerFormSignature = (value = {}) => {
  const normalized = { ...initialFormData, ...value };
  return [
    normalized.fullName,
    normalized.mobile,
    normalized.email,
    normalized.businessName,
    normalized.gstNumber,
    normalized.businessAddress,
    normalized.aadhaarNumber,
    normalized.panNumber,
  ].map((item) => String(item || '').trim()).join('||');
};

const buildCustomerStateSignature = (value = {}) => {
  const normalized = { ...initialFormState, ...value };
  return [
    String(normalized.userType || ''),
    buildFileLikeSignature(normalized.profilePhoto),
    buildFileLikeSignature(normalized.aadhaarDocument),
    buildFileLikeSignature(normalized.panDocument),
    buildFileLikeSignature(normalized.businessDocument),
  ].join('||');
};

const CustomerProfile = () => {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState('not_submitted');
  const [profileMessage, setProfileMessage] = useState('Complete your profile details to continue');
  const [isEditModeApproved, setIsEditModeApproved] = useState(false);

  const [formState, setFormState] = useState(initialFormState);

  const [formData, setFormData] = useState(initialFormData);
  const [savedFormData, setSavedFormData] = useState(initialFormData);
  const [savedFormState, setSavedFormState] = useState(initialFormState);

  const [toast, setToast] = useState(null);
  const isSavingRef = useRef(false);
  const isEditModeApprovedRef = useRef(false);
  const isProfileDirtyRef = useRef(false);
  const hasLocalEditsRef = useRef(false);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };
  const markLocalEdit = () => {
    hasLocalEditsRef.current = true;
  };

  const normalizedProfileStatus = normalizeProfileStatus(profileStatus);
  const isApprovedProfile = normalizedProfileStatus === 'approved';
  const isFormLocked = isApprovedProfile && !isEditModeApproved;
  const isFieldLockedForApproved = (fieldName) => (
    isApprovedProfile && APPROVED_LOCKED_FIELDS.has(fieldName)
  );
  const isDocumentLockedForApproved = (documentKey) => (
    isApprovedProfile && APPROVED_LOCKED_DOCUMENT_KEYS.has(documentKey)
  );
  const isInputDisabled = (fieldName) => isFormLocked || isFieldLockedForApproved(fieldName);
  const isDocumentDisabled = (documentKey) => isFormLocked || isDocumentLockedForApproved(documentKey);
  const showApprovedEditButton = isApprovedProfile && !isEditModeApproved;
  const showSubmitButton = !isApprovedProfile || isEditModeApproved;
  const isProfileDirty = useMemo(
    () => (
      buildCustomerFormSignature(formData) !== buildCustomerFormSignature(savedFormData)
      || buildCustomerStateSignature(formState) !== buildCustomerStateSignature(savedFormState)
    ),
    [formData, formState, savedFormData, savedFormState],
  );

  useEffect(() => {
    isSavingRef.current = isSaving;
  }, [isSaving]);

  useEffect(() => {
    isEditModeApprovedRef.current = isEditModeApproved;
  }, [isEditModeApproved]);

  useEffect(() => {
    isProfileDirtyRef.current = isProfileDirty;
    if (!isProfileDirty && !isSavingRef.current) {
      hasLocalEditsRef.current = false;
    }
  }, [isProfileDirty]);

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

  useEffect(() => {
    let isMounted = true;
    const loadProfile = async ({ silent = false } = {}) => {
      if (
        silent
        && (
          isSavingRef.current
          || isEditModeApprovedRef.current
          || isProfileDirtyRef.current
          || hasLocalEditsRef.current
        )
      ) {
        return;
      }
      try {
        if (!silent) setIsLoading(true);
        const response = await api.get('/customer/profile', {
          __skipGlobalLoading: silent,
          __authRole: 'customer',
          params: { includeDocuments: true, includeDocumentData: true }
        });
        if (!isMounted) return;
        const profile = response.data?.profile;
        const verification = normalizeProfileStatus(
          response.data?.verificationStatus || profile?.verificationStatus || 'not_submitted',
        );

        if (profile?.formData) {
          const nextFormData = {
            fullName: profile.formData.fullName || '',
            mobile: profile.formData.mobile || '',
            email: profile.formData.email || '',
            businessName: profile.formData.businessName || '',
            gstNumber: profile.formData.gstNumber || '',
            businessAddress: profile.formData.businessAddress || '',
            aadhaarNumber: profile.formData.aadhaarNumber || '',
            panNumber: profile.formData.panNumber || '',
          };
          const nextFormState = {
            ...initialFormState,
            userType: profile.formData.userType || initialFormState.userType,
            profilePhoto: profile.documents?.profilePhoto || null,
            aadhaarDocument: profile.documents?.aadhaarDocument || null,
            panDocument: profile.documents?.panDocument || null,
            businessDocument: profile.documents?.businessDocument || null,
            verificationStatus: verification,
          };

          setFormData(nextFormData);
          setFormState(nextFormState);
          setSavedFormData(nextFormData);
          setSavedFormState(nextFormState);
          hasLocalEditsRef.current = false;
        } else {
          const nextFormState = { ...initialFormState, verificationStatus: verification };
          setFormData(initialFormData);
          setFormState(nextFormState);
          setSavedFormData(initialFormData);
          setSavedFormState(nextFormState);
          hasLocalEditsRef.current = false;
        }

        setProfileStatus(verification);
        setIsEditModeApproved(false);
        setProfileMessage(
          PROFILE_STATUS_CONFIG[verification]?.message || PROFILE_STATUS_CONFIG.not_submitted.message
        );
      } catch (error) {
        const status = error?.response?.status;
        if (status === 401 || status === 403) {
          clearAuthSession('customer');
          navigate('/login', { replace: true });
          return;
        }
        showToast('Unable to load profile details', 'error');
      } finally {
        if (isMounted && !silent) setIsLoading(false);
      }
    };

    loadProfile();
    const refreshTimer = setInterval(() => {
      void loadProfile({ silent: true });
    }, 20000);
    return () => {
      isMounted = false;
      clearInterval(refreshTimer);
    };
  }, [navigate]);

  const handlePhotoUpload = (e) => {
    if (isDocumentDisabled('profilePhoto')) {
      showToast('Profile photo cannot be updated right now.', 'error');
      return;
    }
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showToast('File size must be less than 5MB', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        markLocalEdit();
        setFormState(prev => ({
          ...prev,
          profilePhoto: {
            dataUrl: event.target.result,
            name: file.name,
            contentType: file.type,
            size: file.size
          }
        }));
        showToast('Profile photo uploaded!', 'success');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDocumentUpload = (e, docType) => {
    if (isDocumentDisabled(docType)) {
      showToast('This document cannot be updated after approval.', 'error');
      return;
    }
    const file = e.target.files[0];
    if (file) {
      const maxSize = docType === 'businessDocument' ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
      if (file.size > maxSize) {
        showToast('File too large', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        markLocalEdit();
        setFormState(prev => ({
          ...prev,
          [docType]: {
            dataUrl: event.target.result,
            name: file.name,
            contentType: file.type,
            size: file.size
          }
        }));
        showToast('Document uploaded!', 'success');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (isApprovedProfile && !isEditModeApproved) {
      showToast('Click Edit Profile to update your details.', 'info');
      return;
    }

    const normalizedAadhaar = String(formData.aadhaarNumber || '').replace(/\s+/g, '');
    const normalizedPan = String(formData.panNumber || '').trim().toUpperCase();
    const hasAadhaarDocument = Boolean(
      formState.aadhaarDocument?.dataUrl || formState.aadhaarDocument?.fileId
    );
    const hasPanDocument = Boolean(
      formState.panDocument?.dataUrl || formState.panDocument?.fileId
    );

    if (!/^\d{12}$/.test(normalizedAadhaar)) {
      showToast('Enter a valid 12-digit Aadhaar number.', 'error');
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalizedPan)) {
      showToast('Enter a valid PAN number.', 'error');
      return;
    }
    if (!hasAadhaarDocument || !hasPanDocument) {
      showToast('Aadhaar and PAN documents are required.', 'error');
      return;
    }

    const documentsPayload = {
      profilePhoto: formState.profilePhoto,
      aadhaarDocument: formState.aadhaarDocument,
      panDocument: formState.panDocument,
      businessDocument: formState.businessDocument,
    };
    if (isApprovedProfile) {
      delete documentsPayload.aadhaarDocument;
      delete documentsPayload.panDocument;
      delete documentsPayload.businessDocument;
    }

    const payload = {
      formData: {
        fullName: formData.fullName,
        mobile: formData.mobile,
        email: formData.email,
        userType: formState.userType,
        businessName: formData.businessName,
        gstNumber: formData.gstNumber,
        businessAddress: formData.businessAddress,
        aadhaarNumber: formData.aadhaarNumber,
        panNumber: formData.panNumber
      },
      documents: documentsPayload
    };

    try {
      setIsSaving(true);
      isSavingRef.current = true;
      const response = await api.post('/customer/profile', payload);
      const verification = normalizeProfileStatus(response.data?.verificationStatus || 'pending');
      setProfileStatus(verification);
      const updatedFormState = { ...formState, verificationStatus: verification };
      setFormState(updatedFormState);
      setSavedFormData(formData);
      setSavedFormState(updatedFormState);
      hasLocalEditsRef.current = false;
      setIsEditModeApproved(false);
      setProfileMessage(
        PROFILE_STATUS_CONFIG[verification]?.message || PROFILE_STATUS_CONFIG.pending.message
      );
      showToast(response.data?.message || 'Profile saved successfully!', 'success');
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        clearAuthSession('customer');
        navigate('/login', { replace: true });
        return;
      }
      showToast(error?.response?.data?.detail || 'Unable to save profile', 'error');
    } finally {
      setIsSaving(false);
      isSavingRef.current = false;
    }
  };

  const handleReset = () => {
    setFormData(savedFormData);
    setFormState(savedFormState);
    setIsEditModeApproved(false);
    hasLocalEditsRef.current = false;
    isEditModeApprovedRef.current = false;
    showToast('Changes reverted', 'info');
  };

  const activeStatus = PROFILE_STATUS_CONFIG[normalizedProfileStatus] || PROFILE_STATUS_CONFIG.not_submitted;
  const openFilePicker = (inputId, disabled) => {
    if (disabled) return;
    document.getElementById(inputId)?.click();
  };

  return (
    <div className="cp-root">
      <style>{`
        .cp-root {
          font-family: 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif;
          min-height: 100vh;
          background: #f8fafc;
        }
        .cp-header {
          background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
          color: white;
          padding: 3rem 1rem;
          position: relative;
          overflow: hidden;
        }
        .cp-header::before {
          content: '';
          position: absolute;
          inset: 0;
          background: radial-gradient(at 0% 0%, rgba(59, 130, 246, 0.15) 0px, transparent 50%),
                      radial-gradient(at 100% 0%, rgba(147, 51, 234, 0.15) 0px, transparent 50%);
        }
        .cp-header-content {
          max-width: 80rem;
          margin: 0 auto;
          position: relative;
          z-index: 10;
        }
        .cp-header-inner {
          display: flex;
          align-items: center;
          gap: 1.25rem;
        }
        .cp-logo {
          width: 4rem;
          height: 4rem;
          background: white;
          border-radius: 1rem;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 20px 60px rgba(0,0,0,0.3);
        }
        .cp-title {
          font-size: 2.25rem;
          font-weight: 700;
          margin: 0;
        }
        .cp-subtitle {
          color: #bfdbfe;
          font-size: 0.875rem;
          margin: 0.5rem 0 0;
        }
        .cp-main {
          max-width: 80rem;
          margin: -2rem auto 0;
          padding: 0 1rem 2.5rem;
          position: relative;
          z-index: 20;
        }
        .cp-card {
          background: rgba(255, 255, 255, 0.98);
          backdrop-filter: blur(20px);
          border: 1px solid rgba(255, 255, 255, 0.8);
          border-radius: 1.5rem;
          padding: 2.5rem;
          margin-bottom: 1.5rem;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.08);
          transition: transform 0.3s ease, box-shadow 0.3s ease;
        }
        .cp-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 25px 70px rgba(0, 0, 0, 0.12);
        }
        .cp-photo-container {
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .cp-photo-wrapper {
          position: relative;
          width: 10rem;
          height: 10rem;
          border-radius: 50%;
          overflow: hidden;
          border: 6px solid white;
          box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15);
          cursor: pointer;
          transition: transform 0.4s ease;
        }
        .cp-photo-wrapper:hover {
          transform: scale(1.05) translateY(-4px);
        }
        .cp-photo-placeholder {
          width: 100%;
          height: 100%;
          background: linear-gradient(135deg, #dbeafe 0%, #e9d5ff 50%, #fbcfe8 100%);
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .cp-photo-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .cp-photo-overlay {
          position: absolute;
          inset: 0;
          background: linear-gradient(135deg, rgba(59, 130, 246, 0.9) 0%, rgba(147, 51, 234, 0.9) 100%);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          opacity: 0;
          transition: opacity 0.3s ease;
        }
        .cp-photo-wrapper:hover .cp-photo-overlay {
          opacity: 1;
        }
        .cp-upload-btn {
          margin-top: 1.5rem;
          padding: 0.75rem 2rem;
          color: #2563eb;
          background: white;
          border: 2px solid #e2e8f0;
          border-radius: 0.75rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.3s ease;
        }
        .cp-upload-btn:hover {
          border-color: #3b82f6;
          background: #f8fafc;
        }
        .cp-section-header {
          display: flex;
          align-items: center;
          gap: 1rem;
          margin-bottom: 1.75rem;
          padding-bottom: 1.25rem;
          border-bottom: 2px solid #f1f5f9;
        }
        .cp-icon {
          width: 3.5rem;
          height: 3.5rem;
          border-radius: 1rem;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
        }
        .cp-section-title {
          font-size: 1.5rem;
          font-weight: 700;
          color: #111827;
          margin: 0;
        }
        .cp-section-desc {
          font-size: 0.875rem;
          color: #6b7280;
          margin: 0.25rem 0 0;
        }
        .cp-grid {
          display: grid;
          gap: 1.5rem;
        }
        .cp-grid-2 {
          grid-template-columns: 1fr;
        }
        @media (min-width: 768px) {
          .cp-grid-2 { grid-template-columns: repeat(2, 1fr); }
        }
        .cp-col-span-2 {
          grid-column: span 1;
        }
        @media (min-width: 768px) {
          .cp-col-span-2 { grid-column: span 2; }
        }
        .cp-label {
          display: block;
          font-size: 0.875rem;
          font-weight: 600;
          color: #374151;
          margin-bottom: 0.5rem;
        }
        .cp-input {
          width: 100%;
          padding: 0.875rem 1.25rem;
          border: 2px solid #e2e8f0;
          border-radius: 0.75rem;
          font-size: 0.875rem;
          font-weight: 500;
          outline: none;
          transition: all 0.3s ease;
        }
        .cp-input:focus {
          border-color: #3b82f6;
          box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.08);
          transform: translateY(-1px);
        }
        .cp-textarea {
          resize: none;
          font-family: inherit;
        }
        .cp-phone-wrapper {
          display: flex;
          gap: 0.5rem;
        }
        .cp-phone-prefix {
          display: flex;
          align-items: center;
          padding: 0 1rem;
          background: #f1f5f9;
          border: 2px solid #e2e8f0;
          border-right: 0;
          border-radius: 0.75rem 0 0 0.75rem;
          font-weight: 700;
          font-size: 0.875rem;
        }
        .cp-phone-prefix + .cp-input {
          border-radius: 0 0.75rem 0.75rem 0;
        }
        .cp-radio-grid {
          display: grid;
          gap: 1rem;
          grid-template-columns: 1fr;
        }
        @media (min-width: 768px) {
          .cp-radio-grid { grid-template-columns: repeat(2, 1fr); }
        }
        .cp-radio-card {
          padding: 1.25rem 1.75rem;
          border: 2px solid #e2e8f0;
          border-radius: 1rem;
          cursor: pointer;
          transition: all 0.3s ease;
          background: white;
        }
        .cp-radio-card:hover {
          border-color: #3b82f6;
          background: #f8fafc;
          transform: translateY(-2px);
          box-shadow: 0 8px 20px rgba(59, 130, 246, 0.1);
        }
        .cp-radio-card.active {
          border-color: #3b82f6;
          background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
          box-shadow: 0 8px 20px rgba(59, 130, 246, 0.15);
        }
        .cp-radio-inner {
          display: flex;
          align-items: center;
          gap: 1rem;
        }
        .cp-radio {
          width: 1.375rem;
          height: 1.375rem;
          accent-color: #3b82f6;
          cursor: pointer;
        }
        .cp-radio-label {
          font-weight: 700;
          font-size: 1.125rem;
          color: #111827;
          margin: 0;
        }
        .cp-radio-desc {
          font-size: 0.875rem;
          color: #6b7280;
          margin: 0.25rem 0 0;
        }
        .cp-upload-area {
          border: 2px dashed #cbd5e1;
          border-radius: 1rem;
          padding: 1.5rem;
          text-align: center;
          cursor: pointer;
          transition: all 0.3s ease;
          background: #f8fafc;
        }
        .cp-upload-area:hover {
          border-color: #3b82f6;
          background: #eff6ff;
          transform: translateY(-2px);
        }
        .cp-upload-area.has-file {
          border-color: #10b981;
          background: #ecfdf5;
        }
        .cp-file-preview {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 1rem;
          background: white;
          border-radius: 0.75rem;
          border: 2px solid #e2e8f0;
          margin-top: 0.75rem;
        }
        .cp-file-name {
          flex: 1;
          font-size: 0.875rem;
          font-weight: 600;
          color: #111827;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .cp-remove-btn {
          color: #dc2626;
          font-weight: 600;
          font-size: 0.875rem;
          padding: 0.25rem 0.75rem;
          background: transparent;
          border: none;
          border-radius: 0.5rem;
          cursor: pointer;
          transition: background 0.2s ease;
        }
        .cp-remove-btn:hover {
          background: #fee2e2;
        }
        .cp-status-card {
          background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
          padding: 2rem;
          border-radius: 1.5rem;
          border: 2px solid #fbbf24;
        }
        .cp-status-card-approved {
          background: linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%);
          border-color: #22c55e;
        }
        .cp-status-card-rejected {
          background: linear-gradient(135deg, #fee2e2 0%, #fecaca 100%);
          border-color: #ef4444;
        }
        .cp-status-card-not-submitted {
          background: linear-gradient(135deg, #e2e8f0 0%, #cbd5f5 100%);
          border-color: #94a3b8;
        }
        .cp-status-card-pending {
          background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
          border-color: #fbbf24;
        }
        .cp-status-inner {
          display: flex;
          align-items: start;
          gap: 1.25rem;
        }
        .cp-status-icon {
          width: 3.5rem;
          height: 3.5rem;
          background: white;
          border-radius: 1rem;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 4px 12px rgba(0,0,0,0.1);
        }
        .cp-status-badge {
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.625rem 1.25rem;
          border-radius: 2rem;
          font-size: 0.875rem;
          font-weight: 600;
          background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
          color: #92400e;
          box-shadow: 0 4px 12px rgba(251, 191, 36, 0.2);
        }
        .cp-status-badge-approved {
          background: linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%);
          color: #166534;
          box-shadow: 0 4px 12px rgba(34, 197, 94, 0.2);
        }
        .cp-status-badge-rejected {
          background: linear-gradient(135deg, #fee2e2 0%, #fecaca 100%);
          color: #991b1b;
          box-shadow: 0 4px 12px rgba(239, 68, 68, 0.2);
        }
        .cp-status-badge-not-submitted {
          background: linear-gradient(135deg, #e2e8f0 0%, #cbd5f5 100%);
          color: #334155;
          box-shadow: 0 4px 12px rgba(148, 163, 184, 0.2);
        }
        .cp-status-badge-pending {
          background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
          color: #92400e;
          box-shadow: 0 4px 12px rgba(251, 191, 36, 0.2);
        }
        .cp-status-info {
          background: rgba(255, 255, 255, 0.6);
          backdrop-filter: blur(8px);
          padding: 1rem;
          border-radius: 0.75rem;
          border: 1px solid #fbbf24;
          margin-top: 1rem;
          font-size: 0.875rem;
          color: #374151;
          line-height: 1.6;
        }
        .cp-actions {
          display: flex;
          flex-direction: column;
          gap: 1rem;
          justify-content: flex-end;
        }
        @media (min-width: 768px) {
          .cp-actions { flex-direction: row; }
        }
        .cp-btn {
          padding: 1rem 2.5rem;
          font-weight: 700;
          border-radius: 0.75rem;
          font-size: 1.125rem;
          cursor: pointer;
          transition: all 0.3s ease;
          border: none;
        }
        .cp-btn-primary {
          background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%);
          color: white;
          box-shadow: 0 4px 16px rgba(59, 130, 246, 0.3);
        }
        .cp-btn-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(59, 130, 246, 0.4);
        }
        .cp-btn-secondary {
          background: white;
          border: 2px solid #e2e8f0;
          color: #374151;
        }
        .cp-btn-secondary:hover {
          border-color: #3b82f6;
          background: #f8fafc;
          transform: translateY(-1px);
        }
        .cp-toast {
          position: fixed;
          bottom: 1.5rem;
          right: 1.5rem;
          z-index: 50;
          display: flex;
          align-items: center;
          gap: 1rem;
          padding: 1rem 1.75rem;
          border-radius: 1rem;
          color: white;
          font-weight: 600;
          min-width: 350px;
          backdrop-filter: blur(12px);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
          animation: slideUp 0.4s ease;
        }
        .cp-toast.success {
          background: linear-gradient(135deg, #10b981 0%, #059669 100%);
        }
        .cp-toast.error {
          background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
        }
        .cp-toast.info {
          background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
        }
        .cp-hidden { display: none; }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(30px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <header className="cp-header">
        <div className="cp-header-content">
          <div className="cp-header-inner">
            <div className="cp-logo">
              <svg className="w-9 h-9 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="36" height="36">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
            <div>
              <h1 className="cp-title">Customer Profile</h1>
              <p className="cp-subtitle">CargoMate Premium {'\u2022'} Manage Your Account</p>
            </div>
          </div>
        </div>
      </header>

      <main className="cp-main">
        <form onSubmit={handleSubmit} onChange={markLocalEdit}>
          {/* Profile Photo */}
          <div className="cp-card">
            <div className="cp-photo-container">
              <div className="cp-photo-wrapper" onClick={() => openFilePicker('photo-input', isDocumentDisabled('profilePhoto'))}>
                {formState.profilePhoto?.dataUrl ? (
                  <img src={formState.profilePhoto.dataUrl} alt="Profile" className="cp-photo-img" />
                ) : (
                  <div className="cp-photo-placeholder">
                    <svg width="80" height="80" fill="none" stroke="#93c5fd" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                )}
                <div className="cp-photo-overlay">
                  <svg width="40" height="40" fill="none" stroke="white" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <span style={{color: 'white', fontSize: '0.875rem', fontWeight: 600}}>Change Photo</span>
                </div>
              </div>
              <input type="file" id="photo-input" accept="image/*" className="cp-hidden" onChange={handlePhotoUpload} disabled={isDocumentDisabled('profilePhoto')} />
              <button type="button" className="cp-upload-btn" onClick={() => openFilePicker('photo-input', isDocumentDisabled('profilePhoto'))} disabled={isDocumentDisabled('profilePhoto')}>{'\u{1F4F8}'} Upload Photo</button>
              <p style={{fontSize: '0.75rem', color: '#6b7280', marginTop: '0.75rem'}}>JPG, PNG or GIF {'\u2022'} Max 5MB</p>
            </div>
          </div>

          {/* Personal Details */}
          <div className="cp-card">
            <div className="cp-section-header">
              <div className="cp-icon" style={{background: 'linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%)'}}>
                <svg width="28" height="28" fill="none" stroke="#2563eb" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </div>
              <div>
                <h2 className="cp-section-title">Personal / Business Details</h2>
                <p className="cp-section-desc">Your essential account information</p>
              </div>
            </div>
            <div className="cp-grid cp-grid-2">
              <div>
                <label className="cp-label">Full Name *</label>
                <input type="text" required className="cp-input" placeholder="Enter your full name" value={formData.fullName} onChange={(e) => setFormData({...formData, fullName: e.target.value})} disabled={isInputDisabled('fullName')} />
              </div>
              <div>
                <label className="cp-label">Mobile Number *</label>
                <div className="cp-phone-wrapper">
                  <div className="cp-phone-prefix">+91</div>
                  <input type="tel" required maxLength="10" pattern="[0-9]{10}" className="cp-input" placeholder="10 digit mobile" value={formData.mobile} onChange={(e) => setFormData({...formData, mobile: e.target.value})} disabled={isInputDisabled('mobile')} />
                </div>
              </div>
              <div className="cp-col-span-2">
                <label className="cp-label">Email Address *</label>
                <input type="email" required className="cp-input" placeholder="your.email@example.com" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} disabled={isInputDisabled('email')} />
              </div>
              <div className="cp-col-span-2">
                <label className="cp-label">Account Type *</label>
                <div className="cp-radio-grid">
                  <label className={`cp-radio-card ${formState.userType === 'individual' ? 'active' : ''}`}>
                    <div className="cp-radio-inner">
                      <input type="radio" name="userType" value="individual" className="cp-radio" required checked={formState.userType === 'individual'} onChange={(e) => setFormState({...formState, userType: e.target.value})} disabled={isInputDisabled('userType')} />
                      <div style={{flex: 1}}>
                        <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem'}}>
                          <span style={{fontSize: '1.5rem'}}>{'\u{1F464}'}</span>
                          <div className="cp-radio-label">Individual</div>
                        </div>
                        <div className="cp-radio-desc">For personal shipments</div>
                      </div>
                    </div>
                  </label>
                  <label className={`cp-radio-card ${formState.userType === 'business' ? 'active' : ''}`}>
                    <div className="cp-radio-inner">
                      <input type="radio" name="userType" value="business" className="cp-radio" required checked={formState.userType === 'business'} onChange={(e) => setFormState({...formState, userType: e.target.value})} disabled={isInputDisabled('userType')} />
                      <div style={{flex: 1}}>
                        <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem'}}>
                          <span style={{fontSize: '1.5rem'}}>{'\u{1F3E2}'}</span>
                          <div className="cp-radio-label">Business / Company</div>
                        </div>
                        <div className="cp-radio-desc">For commercial operations</div>
                      </div>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Business Details */}
          {formState.userType === 'business' && (
            <div className="cp-card">
              <div className="cp-section-header">
                <div className="cp-icon" style={{background: 'linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)'}}>
                  <svg width="28" height="28" fill="none" stroke="#059669" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <div>
                  <h2 className="cp-section-title">Business Details</h2>
                  <p className="cp-section-desc">Company information</p>
                </div>
              </div>
              <div className="cp-grid cp-grid-2">
                <div className="cp-col-span-2">
                  <label className="cp-label">Business Name *</label>
                  <input type="text" required className="cp-input" placeholder="Enter business name" value={formData.businessName} onChange={(e) => setFormData({...formData, businessName: e.target.value})} disabled={isInputDisabled('businessName')} />
                </div>
                <div className="cp-col-span-2">
                  <label className="cp-label">GST Number <span style={{fontSize: '0.75rem', color: '#6b7280'}}>(Optional)</span></label>
                  <input type="text" maxLength="15" className="cp-input" placeholder="22AAAAA0000A1Z5" style={{textTransform: 'uppercase'}} value={formData.gstNumber} onChange={(e) => setFormData({...formData, gstNumber: e.target.value.toUpperCase()})} disabled={isInputDisabled('gstNumber')} />
                </div>
                <div className="cp-col-span-2">
                  <label className="cp-label">Business Address *</label>
                  <textarea required rows="3" className="cp-input cp-textarea" placeholder="Enter business address" value={formData.businessAddress} onChange={(e) => setFormData({...formData, businessAddress: e.target.value})} disabled={isInputDisabled('businessAddress')} />
                </div>
                <div className="cp-col-span-2">
                  <label className="cp-label">Business Document *</label>
                  <div className={`cp-upload-area ${formState.businessDocument ? 'has-file' : ''}`} onClick={() => openFilePicker('business-doc', isDocumentDisabled('businessDocument'))}>
                    <input type="file" id="business-doc" accept="image/*,.pdf" className="cp-hidden" onChange={(e) => handleDocumentUpload(e, 'businessDocument')} disabled={isDocumentDisabled('businessDocument')} />
                    <svg width="48" height="48" fill="none" stroke="#9ca3af" viewBox="0 0 24 24" style={{margin: '0 auto 0.75rem'}}>
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    <p style={{fontSize: '0.875rem', fontWeight: 600, color: '#374151', marginBottom: '0.25rem'}}>Click to upload</p>
                    <p style={{fontSize: '0.75rem', color: '#6b7280'}}>JPG, PNG or PDF (Max 10MB)</p>
                  </div>
                  {formState.businessDocument && (
                    <div className="cp-file-preview">
                      <svg width="40" height="40" fill="none" stroke="#10b981" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                      </svg>
                      <span className="cp-file-name">{formState.businessDocument.name}</span>
                      {!isDocumentDisabled('businessDocument') && (
                        <button type="button" className="cp-remove-btn" onClick={() => {
                          markLocalEdit();
                          setFormState({ ...formState, businessDocument: null });
                        }}>Remove</button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Identity Verification */}
          <div className="cp-card">
            <div className="cp-section-header">
              <div className="cp-icon" style={{background: 'linear-gradient(135deg, #e9d5ff 0%, #d8b4fe 100%)'}}>
                <svg width="28" height="28" fill="none" stroke="#7c3aed" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <div>
                <h2 className="cp-section-title">Identity Verification</h2>
                <p className="cp-section-desc">Mandatory for profile verification</p>
              </div>
            </div>

            {/* Aadhaar */}
            <div style={{background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)', padding: '2rem', borderRadius: '1.5rem', border: '1px solid #bfdbfe', marginBottom: '1.5rem'}}>
              <h3 style={{fontWeight: 700, fontSize: '1.125rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem'}}>
                <span style={{fontSize: '2rem'}}>{'\u{1FAAA}'}</span> Aadhaar Card Details
              </h3>
              <div style={{marginBottom: '1.25rem'}}>
                <label className="cp-label">Aadhaar Number *</label>
                <input type="text" maxLength="14" pattern="[0-9 ]{14}" className="cp-input" placeholder="XXXX XXXX XXXX" value={formData.aadhaarNumber} onChange={(e) => {
                  let val = e.target.value.replace(/\s/g, '');
                  if (val.length > 12) val = val.substring(0, 12);
                  let formatted = val.match(/.{1,4}/g);
                  setFormData({...formData, aadhaarNumber: formatted ? formatted.join(' ') : val});
                }} disabled={isInputDisabled('aadhaarNumber')} required />
              </div>
              <div>
                <label className="cp-label">Upload Aadhaar Card *</label>
                <div className={`cp-upload-area ${formState.aadhaarDocument ? 'has-file' : ''}`} onClick={() => openFilePicker('aadhaar-doc', isDocumentDisabled('aadhaarDocument'))}>
                  <input type="file" id="aadhaar-doc" accept="image/*,.pdf" className="cp-hidden" onChange={(e) => handleDocumentUpload(e, 'aadhaarDocument')} disabled={isDocumentDisabled('aadhaarDocument')} />
                  <svg width="48" height="48" fill="none" stroke="#9ca3af" viewBox="0 0 24 24" style={{margin: '0 auto 0.75rem'}}>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                  <p style={{fontSize: '0.875rem', fontWeight: 600, color: '#374151', marginBottom: '0.25rem'}}>Click to upload</p>
                  <p style={{fontSize: '0.75rem', color: '#6b7280'}}>JPG, PNG or PDF (Max 5MB)</p>
                </div>
                {formState.aadhaarDocument && (
                  <div className="cp-file-preview">
                    <svg width="40" height="40" fill="none" stroke="#10b981" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                    </svg>
                    <span className="cp-file-name">{formState.aadhaarDocument.name}</span>
                    {!isDocumentDisabled('aadhaarDocument') && (
                      <button type="button" className="cp-remove-btn" onClick={() => {
                        markLocalEdit();
                        setFormState({ ...formState, aadhaarDocument: null });
                      }}>Remove</button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* PAN */}
            <div style={{background: 'linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)', padding: '2rem', borderRadius: '1.5rem', border: '1px solid #f9a8d4', marginBottom: '1.5rem'}}>
              <h3 style={{fontWeight: 700, fontSize: '1.125rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem'}}>
                <span style={{fontSize: '2rem'}}>{'\u{1F4B3}'}</span> PAN Card Details
              </h3>
              <div style={{marginBottom: '1.25rem'}}>
                <label className="cp-label">PAN Number *</label>
                <input type="text" maxLength="10" className="cp-input" placeholder="ABCDE1234F" style={{textTransform: 'uppercase'}} value={formData.panNumber} onChange={(e) => setFormData({...formData, panNumber: e.target.value.toUpperCase()})} disabled={isInputDisabled('panNumber')} required />
              </div>
              <div>
                <label className="cp-label">Upload PAN Card *</label>
                <div className={`cp-upload-area ${formState.panDocument ? 'has-file' : ''}`} onClick={() => openFilePicker('pan-doc', isDocumentDisabled('panDocument'))}>
                  <input type="file" id="pan-doc" accept="image/*,.pdf" className="cp-hidden" onChange={(e) => handleDocumentUpload(e, 'panDocument')} disabled={isDocumentDisabled('panDocument')} />
                  <svg width="48" height="48" fill="none" stroke="#9ca3af" viewBox="0 0 24 24" style={{margin: '0 auto 0.75rem'}}>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                  <p style={{fontSize: '0.875rem', fontWeight: 600, color: '#374151', marginBottom: '0.25rem'}}>Click to upload</p>
                  <p style={{fontSize: '0.75rem', color: '#6b7280'}}>JPG, PNG or PDF (Max 5MB)</p>
                </div>
                {formState.panDocument && (
                  <div className="cp-file-preview">
                    <svg width="40" height="40" fill="none" stroke="#10b981" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                    </svg>
                    <span className="cp-file-name">{formState.panDocument.name}</span>
                    {!isDocumentDisabled('panDocument') && (
                      <button type="button" className="cp-remove-btn" onClick={() => {
                        markLocalEdit();
                        setFormState({ ...formState, panDocument: null });
                      }}>Remove</button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Status */}
            <div className={`cp-status-card ${activeStatus.cardClass}`}>
              <div className="cp-status-inner">
                <div className="cp-status-icon">
                  <svg width="28" height="28" fill="none" stroke="#d97706" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div style={{flex: 1}}>
                  <h3 style={{fontWeight: 700, fontSize: '1.125rem', marginBottom: '0.75rem', color: '#111827'}}>Verification Status</h3>
                  <div style={{marginBottom: '1rem'}}>
                    <span className={`cp-status-badge ${activeStatus.badgeClass}`}>
                      <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {activeStatus.label}
                    </span>
                  </div>
                  <div className="cp-status-info">
                    {activeStatus.info} {profileMessage ? `(${profileMessage})` : ''}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="cp-card">
            <div className="cp-actions">
              {showApprovedEditButton && (
                <button type="button" className="cp-btn cp-btn-secondary" onClick={() => {
                  markLocalEdit();
                  isEditModeApprovedRef.current = true;
                  setIsEditModeApproved(true);
                }}>
                  Edit Profile
                </button>
              )}
              {!showApprovedEditButton && (
                <button type="button" className="cp-btn cp-btn-secondary" onClick={handleReset}>
                  Reset
                </button>
              )}
              {showSubmitButton && (
                <button type="submit" className="cp-btn cp-btn-primary" disabled={isSaving || isLoading}>
                  <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem'}}>
                    <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                    </svg>
                    {isSaving ? 'Saving...' : isApprovedProfile ? 'Update Profile' : 'Save Profile'}
                  </div>
                </button>
              )}
            </div>
            {showApprovedEditButton && (
              <div className="cp-status-info" style={{ marginTop: '1rem' }}>
                Profile is approved. Click Edit Profile to update allowed fields.
              </div>
            )}
            {isApprovedProfile && isEditModeApproved && (
              <div className="cp-status-info" style={{ marginTop: '1rem' }}>
                Identity verification details and business document are locked after approval.
              </div>
            )}
          </div>
        </form>
      </main>

      {/* Toast */}
      {toast && (
        <div className={`cp-toast ${toast.type}`}>
          <div style={{width: '2.5rem', height: '2.5rem', background: 'rgba(255,255,255,0.2)', borderRadius: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
            <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {toast.type === 'success' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7"/>}
              {toast.type === 'error' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12"/>}
              {toast.type === 'info' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>}
            </svg>
          </div>
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default CustomerProfile;


