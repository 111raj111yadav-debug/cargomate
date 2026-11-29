// agency profile
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/api';
import {
  clearAuthSession,
  getAuthSession,
  setActiveAuthRole,
  subscribeAuthState,
} from '../auth/authSession';

const initialFormData = {
  fullName: '',
  dob: '',
  mobile: '',
  altMobile: '',
  aadhaarNumber: '',
  panNumber: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  experience: 0,
  routes: '',
  companyName: '',
  ownerName: '',
  companyMobile: '',
  companyEmail: '',
  gstNumber: '',
  companyPan: '',
};

const initialFiles = {
  profilePhoto: null,
  aadhaar: null,
  pan: null,
  companyLogo: null,
  gst: null,
  companyPan: null,
  regCert: null,
  tradeLicense: null,
};

const statusConfig = {
  approved: {
    className: 'verified',
    label: 'verified',
   
  },
  pending: {
    className: 'pending',
    label: 'pending',
   
  },
  rejected: {
    className: 'rejected',
    label: 'rejected',
   
  },
  not_submitted: {
    className: 'pending',
    label: 'not submitted',
    
  },
};

const requiredDocuments = ['aadhaar', 'pan', 'gst', 'companyPan'];
const APPROVED_LOCKED_FIELDS = new Set([
  'aadhaarNumber',
  'panNumber',
  'gstNumber',
  'companyPan',
]);
const APPROVED_LOCKED_DOCUMENT_KEYS = new Set([
  'aadhaar',
  'pan',
  'gst',
  'companyPan',
  'regCert',
  'tradeLicense',
]);

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

const buildFormSignature = (value = {}) => {
  const normalized = {
    ...initialFormData,
    ...value,
    experience: Number(value?.experience || 0),
  };

  const ordered = Object.keys(normalized)
    .sort()
    .reduce((acc, key) => {
      const fieldValue = normalized[key];
      acc[key] = typeof fieldValue === 'string' ? fieldValue.trim() : fieldValue;
      return acc;
    }, {});

  return JSON.stringify(ordered);
};

const fileSignature = (file) => {
  if (!file) return null;
  if (typeof File !== 'undefined' && file instanceof File) {
    return `file:${file.name || ''}:${file.type || ''}:${Number(file.size || 0)}:${Number(file.lastModified || 0)}`;
  }

  return `meta:${file.name || ''}:${file.contentType || file.type || ''}:${Number(file.size || 0)}:${file.dataUrl ? 1 : 0}`;
};

const buildFilesSignature = (value = {}) => {
  const ordered = Object.keys(initialFiles)
    .sort()
    .reduce((acc, key) => {
      acc[key] = fileSignature(value[key] || null);
      return acc;
    }, {});

  return JSON.stringify(ordered);
};

const DriverProfile = () => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState(initialFormData);
  const [files, setFiles] = useState(initialFiles);
  const [previews, setPreviews] = useState({ profilePhoto: null, companyLogo: null });
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [toast, setToast] = useState(null);
  const [verificationStatus, setVerificationStatus] = useState('not_submitted');
  const [statusMessage, setStatusMessage] = useState(statusConfig.not_submitted.message);
  const [uploadedDocumentKeys, setUploadedDocumentKeys] = useState([]);
  const [reviewNote, setReviewNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [savedFormSignature, setSavedFormSignature] = useState(buildFormSignature(initialFormData));
  const [savedFilesSignature, setSavedFilesSignature] = useState(buildFilesSignature(initialFiles));
  const [savedTermsAccepted, setSavedTermsAccepted] = useState(false);
  const [isEditModeApproved, setIsEditModeApproved] = useState(false);
  const sectionRefs = useRef([]);
  const isProfileDirtyRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const isEditModeApprovedRef = useRef(false);
  const hasLocalEditsRef = useRef(false);

  const isProfileDirty = useMemo(() => {
    const currentFormSignature = buildFormSignature(formData);
    const currentFilesSignature = buildFilesSignature(files);
    return (
      currentFormSignature !== savedFormSignature ||
      currentFilesSignature !== savedFilesSignature ||
      termsAccepted !== savedTermsAccepted
    );
  }, [files, formData, savedFilesSignature, savedFormSignature, savedTermsAccepted, termsAccepted]);

  const resolvedStatus = statusConfig[verificationStatus] ? verificationStatus : 'not_submitted';
  const statusView = statusConfig[resolvedStatus];
  const isApprovedProfile = resolvedStatus === 'approved';
  const isFormLocked = isApprovedProfile && !isEditModeApproved;
  const isFieldLockedForApproved = (fieldName) => (
    isApprovedProfile && APPROVED_LOCKED_FIELDS.has(fieldName)
  );
  const isFileLockedForApproved = (fileKey) => (
    isApprovedProfile && APPROVED_LOCKED_DOCUMENT_KEYS.has(fileKey)
  );
  const isInputDisabled = (fieldName) => isFormLocked || isFieldLockedForApproved(fieldName);
  const isFileUploadDisabled = (fileKey) => isFormLocked || isFileLockedForApproved(fileKey);
  const showApprovedEditButton = isApprovedProfile && !isEditModeApproved;
  const showSubmitButton = !isApprovedProfile || isEditModeApproved;
  const markLocalEdit = () => {
    hasLocalEditsRef.current = true;
  };

  useEffect(() => {
    isProfileDirtyRef.current = isProfileDirty;
    if (!isProfileDirty && !isSubmittingRef.current) {
      hasLocalEditsRef.current = false;
    }
  }, [isProfileDirty]);

  useEffect(() => {
    isSubmittingRef.current = isSubmitting;
  }, [isSubmitting]);

  useEffect(() => {
    isEditModeApprovedRef.current = isEditModeApproved;
  }, [isEditModeApproved]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const step = parseInt(entry.target.dataset.section);
            setCurrentStep(step);
          }
        });
      },
      { threshold: 0.3 }
    );

    sectionRefs.current.forEach((ref) => ref && observer.observe(ref));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let isMounted = true;
    const ensureAgencySession = () => {
      const session = getAuthSession('agency');
      if (!session?.token) return false;
      setActiveAuthRole('agency', { notify: false });
      return true;
    };

    if (!ensureAgencySession()) {
      setIsLoading(false);
      navigate('/login', { replace: true });
      return () => {
        isMounted = false;
      };
    }

    const unsubscribe = subscribeAuthState(() => {
      if (!isMounted) return;
      if (!ensureAgencySession()) {
        setIsLoading(false);
        navigate('/login', { replace: true });
      }
    });

    const applyProfileData = (profileData, fallbackStatus = 'not_submitted') => {
      const requestedStatus = String(fallbackStatus || '').toLowerCase();
      const normalizedStatus = statusConfig[requestedStatus] ? requestedStatus : 'not_submitted';
      setVerificationStatus(normalizedStatus);
      setStatusMessage(statusConfig[normalizedStatus].message);

      if (!profileData) {
        setFormData(initialFormData);
        setFiles(initialFiles);
        setPreviews({ profilePhoto: null, companyLogo: null });
        setUploadedDocumentKeys([]);
        setTermsAccepted(false);
        setIsEditModeApproved(false);
        setSavedFormSignature(buildFormSignature(initialFormData));
        setSavedFilesSignature(buildFilesSignature(initialFiles));
        setSavedTermsAccepted(false);
        setReviewNote('');
        hasLocalEditsRef.current = false;
        return;
      }

      const profileForm = profileData.formData || {};
      const normalizedFormData = {
        ...initialFormData,
        ...profileForm,
        experience: Number(profileForm.experience || 0),
      };
      setFormData(normalizedFormData);

      const profileDocuments = profileData.documents || {};
      const nextFiles = { ...initialFiles };
      const keysFromDocuments = [];
      Object.entries(profileDocuments).forEach(([key, document]) => {
        if (document?.dataUrl || document?.name || document?.size) {
          keysFromDocuments.push(key);
          nextFiles[key] = {
            name: document.name || `${key}.file`,
            contentType: document.contentType || '',
            size: document.size || 0,
            dataUrl: document.dataUrl || null,
            fileId: document.fileId || null,
          };
        }
      });

      const keysFromPayload = Array.isArray(profileData.uploadedDocumentKeys)
        ? profileData.uploadedDocumentKeys
        : [];
      setUploadedDocumentKeys(
        Array.from(new Set([...keysFromPayload, ...keysFromDocuments]))
      );
      setFiles(nextFiles);
      setPreviews({
        profilePhoto: profileDocuments.profilePhoto?.dataUrl || null,
        companyLogo: profileDocuments.companyLogo?.dataUrl || null,
      });
      setReviewNote(profileData.reviewNote || '');
      setTermsAccepted(true);
      setIsEditModeApproved(false);
      setSavedFormSignature(buildFormSignature(normalizedFormData));
      setSavedFilesSignature(buildFilesSignature(nextFiles));
      setSavedTermsAccepted(true);
      hasLocalEditsRef.current = false;
    };

    const fetchProfile = async ({ silent = false } = {}) => {
      if (
        silent
        && (
          isSubmittingRef.current
          || isEditModeApprovedRef.current
          || isProfileDirtyRef.current
          || hasLocalEditsRef.current
        )
      ) {
        return;
      }
      try {
        if (!silent) setIsLoading(true);
        const response = await api.get('/agency/profile', {
          __skipGlobalLoading: silent,
          __authRole: 'agency',
          params: {
            includeDocuments: true,
            includeDocumentData: false,
          },
        });
        if (!isMounted) return;

        applyProfileData(
          response.data?.profile || null,
          response.data?.verificationStatus || 'not_submitted',
        );
      } catch (error) {
        if (!isMounted) return;
        const statusCode = error?.response?.status;
        if ([401, 403].includes(statusCode)) {
          clearAuthSession('agency');
          navigate('/login', { replace: true });
          return;
        }
        const message =
          error?.response?.data?.detail ||
          error?.response?.data?.message ||
          'Unable to load profile details';
        if (!silent) showToast(message, 'error');
      } finally {
        if (isMounted && !silent) {
          setIsLoading(false);
        }
      }
    };

    fetchProfile();
    const refreshTimer = setInterval(() => {
      void fetchProfile({ silent: true });
    }, 20000);

    return () => {
      isMounted = false;
      clearInterval(refreshTimer);
      unsubscribe();
    };
  }, [navigate]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (isInputDisabled(name)) return;
    markLocalEdit();
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'experience' ? Number(value || 0) : value,
    }));
  };

  const handleFileUpload = (key, file) => {
    if (isFileUploadDisabled(key)) {
      showToast('This document cannot be updated after profile approval.', 'error');
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      showToast('File size must be less than 5MB', 'error');
      return;
    }
    markLocalEdit();
    setFiles((prev) => ({ ...prev, [key]: file }));
    setUploadedDocumentKeys((prev) => (
      prev.includes(key) ? prev : [...prev, key]
    ));
    
    if ((key === 'profilePhoto' || key === 'companyLogo') && file?.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => setPreviews((prev) => ({ ...prev, [key]: e.target.result }));
      reader.readAsDataURL(file);
    }
    showToast('File uploaded successfully', 'success');
  };

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const formatAadhaar = (value) => {
    const clean = value.replace(/\D/g, '').slice(0, 12);
    return clean.replace(/(\d{4})(?=\d)/g, '$1 ');
  };

  const buildDocumentsPayload = async () => {
    const entries = await Promise.all(
      Object.entries(files).map(async ([key, file]) => {
        if (isApprovedProfile && APPROVED_LOCKED_DOCUMENT_KEYS.has(key)) {
          return null;
        }
        if (!file) return null;

        if (file instanceof File) {
          const dataUrl = await fileToDataUrl(file);
          return [
            key,
            {
              name: file.name,
              contentType: file.type || '',
              size: file.size || 0,
              dataUrl,
            },
          ];
        }

        if (file.dataUrl) {
          return [
            key,
            {
              name: file.name || `${key}.file`,
              contentType: file.contentType || '',
              size: file.size || 0,
              dataUrl: file.dataUrl,
            },
          ];
        }

        return null;
      })
    );

    return Object.fromEntries(entries.filter(Boolean));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (showApprovedEditButton) return;

    if (!termsAccepted) {
      showToast('Please accept terms and conditions', 'error');
      return;
    }

    const hasDocument = (key) => {
      const file = files[key];
      if (file instanceof File) return true;
      if (file?.dataUrl) return true;
      return uploadedDocumentKeys.includes(key);
    };
    const missingDocuments = requiredDocuments.filter((key) => !hasDocument(key));
    if (missingDocuments.length) {
      showToast(`Please upload required documents: ${missingDocuments.join(', ')}`, 'error');
      return;
    }

    try {
      setIsSubmitting(true);
      isSubmittingRef.current = true;
      const documents = await buildDocumentsPayload();
      const normalizedFormData = {
        ...formData,
        experience: Number(formData.experience || 0),
      };
      const payload = {
        formData: normalizedFormData,
        documents,
        termsAccepted: true,
      };

      const response = await api.post('/agency/profile', payload);
      const updatedProfile = response.data?.profile || null;
      const updatedStatusValue = String(response.data?.verificationStatus || 'pending').toLowerCase();
      const updatedStatus = statusConfig[updatedStatusValue] ? updatedStatusValue : 'pending';
      let snapshotFiles = files;

      if (updatedProfile) {
        const profileDocuments = updatedProfile.documents || {};
        const nextFiles = { ...initialFiles };
        const keysFromDocuments = [];
        Object.entries(profileDocuments).forEach(([key, document]) => {
          if (document?.dataUrl || document?.name || document?.size) {
            keysFromDocuments.push(key);
            nextFiles[key] = {
              name: document.name || `${key}.file`,
              contentType: document.contentType || '',
              size: document.size || 0,
              dataUrl: document.dataUrl || null,
              fileId: document.fileId || null,
            };
          }
        });
        const keysFromPayload = Array.isArray(updatedProfile.uploadedDocumentKeys)
          ? updatedProfile.uploadedDocumentKeys
          : [];
        setUploadedDocumentKeys(
          Array.from(new Set([...keysFromPayload, ...keysFromDocuments]))
        );

        setFiles(nextFiles);
        snapshotFiles = nextFiles;
        setPreviews({
          profilePhoto: profileDocuments.profilePhoto?.dataUrl || null,
          companyLogo: profileDocuments.companyLogo?.dataUrl || null,
        });
        setReviewNote(updatedProfile.reviewNote || '');
      }

      setVerificationStatus(updatedStatus);
      setStatusMessage(statusConfig[updatedStatus]?.message || statusConfig.pending.message);
      setShowModal(true);
      setSavedFormSignature(buildFormSignature(normalizedFormData));
      setSavedFilesSignature(buildFilesSignature(snapshotFiles));
      setSavedTermsAccepted(true);
      hasLocalEditsRef.current = false;
      setIsEditModeApproved(false);
      showToast(response.data?.message || 'Profile submitted successfully', 'success');
    } catch (error) {
      const message =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        'Could not submit profile';
      showToast(message, 'error');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const FileUploadBox = ({
    id,
    file,
    label = 'Upload document',
    required = false,
    preview = null,
    accept = 'image/*,.pdf',
    disabled = false,
  }) => (
    <div className="dp-file-upload-container">
      <label className="dp-label">{label} {required && '*'}</label>
      <div
        className={`dp-file-upload ${file ? 'dp-uploaded' : ''} ${disabled ? 'dp-file-upload-disabled' : ''}`}
        onClick={() => {
          if (!disabled) document.getElementById(id).click();
        }}
      >
        {preview ? (
          <img src={preview} alt="Preview" className="dp-preview-img" />
        ) : (
          <>
            <svg className="dp-upload-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" 
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span className="dp-upload-text">
              {file ? file.name.slice(0, 20) + (file.name.length > 20 ? '...' : '') : 'Click to upload'}
            </span>
          </>
        )}
      </div>
      <input id={id} type="file" accept={accept} className="dp-hidden" disabled={disabled}
             onChange={(e) => handleFileUpload(id.replace('upload-', ''), e.target.files[0])} />
    </div>
  );

  return (
    <div className="driver-profile-wrapper">
      <style>{`
        .driver-profile-wrapper { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #f9fafb; min-height: 100vh; }
        .dp-header { background: linear-gradient(135deg, #1e3a5f 0%, #2d5a87 100%); color: white; padding: 1rem; position: sticky; top: 0; z-index: 50; }
        .dp-header-content { max-width: 64rem; margin: 0 auto; display: flex; align-items: center; gap: 1rem; }
        .dp-logo { width: 64px; height: 64px; background: white; border-radius: 12px; display: flex; align-items: center; justify-content: center; }
        .dp-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
        /* STATUS BADGE */
        .dp-status {
          margin-left: auto;
          display: flex;
          align-items: center;
          gap: 0.4rem;
          padding: 0.35rem 0.75rem;
          border-radius: 999px;
          font-size: 0.75rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          backdrop-filter: blur(8px);
        }

        .dp-status svg {
          width: 16px;
          height: 16px;
        }

        /* VERIFIED */
        .dp-status.verified {
          background: rgba(34, 197, 94, 0.15);
          color: #22c55e;
          box-shadow: 0 0 12px rgba(34, 197, 94, 0.4);
        }

        /* PENDING */
        .dp-status.pending {
          background: rgba(245, 158, 11, 0.15);
          color: #f59e0b;
          box-shadow: 0 0 12px rgba(245, 158, 11, 0.4);
        }

        /* NOT VERIFIED */
        .dp-status.rejected {
          background: rgba(239, 68, 68, 0.15);
          color: #ef4444;
          box-shadow: 0 0 12px rgba(239, 68, 68, 0.4);
        }
        .dp-subtitle { font-size: 0.875rem; color: #bfdbfe; margin: 0; }
        .dp-progress { background: white; border-bottom: 1px solid #e5e7eb; position: sticky; top: 88px; z-index: 40; padding: 1rem; }
        .dp-progress-content { max-width: 64rem; margin: 0 auto; }
        .dp-steps { display: flex; align-items: center; gap: 0.5rem; }
        .dp-step { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 600; transition: all 0.3s; }
        .dp-step.active { background: #1e3a5f; color: white; }
        .dp-step.inactive { background: #e5e7eb; color: #6b7280; }
        .dp-line { height: 4px; flex: 1; transition: all 0.3s; }
        .dp-line.active { background: #1e3a5f; }
        .dp-line.inactive { background: #e5e7eb; }
        .dp-step-labels { display: flex; justify-content: space-between; margin-top: 0.5rem; font-size: 0.75rem; color: #6b7280; }
        .dp-main { max-width: 64rem; margin: 0 auto; padding: 2rem 1rem; }
        .dp-section { background: white; border-radius: 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); padding: 1.5rem; margin-bottom: 2rem; animation: slideIn 0.4s ease-out; }
        @keyframes slideIn { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        .dp-section-header { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
        .dp-section-icon { width: 48px; height: 48px; border-radius: 12px; display: flex; align-items: center; justify-content: center; }
        .dp-section-title { font-size: 1.25rem; font-weight: 600; margin: 0; }
        .dp-section-subtitle { font-size: 0.875rem; color: #6b7280; margin: 0; }
        .dp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1.5rem; }
        .dp-label { display: block; font-size: 0.875rem; font-weight: 500; color: #374151; margin-bottom: 0.5rem; }
        .dp-input { width: 100%; padding: 0.75rem 1rem; border: 2px solid #e5e7eb; border-radius: 12px; outline: none; transition: all 0.2s; }
        .dp-input:focus { border-color: #2d5a87; box-shadow: 0 0 0 3px rgba(45,90,135,0.1); }
        .dp-phone-group { display: flex; gap: 0.5rem; }
        .dp-phone-prefix { padding: 0.75rem; background: #f3f4f6; border: 2px solid #e5e7eb; border-right: 0; border-radius: 12px 0 0 12px; font-weight: 500; }
        .dp-phone-input { flex: 1; border-radius: 0 12px 12px 0; }
        .dp-doc-card { background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%); padding: 1.5rem; border-radius: 12px; border: 1px solid #fbbf24; }
        .dp-doc-header { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 1rem; font-weight: 600; }
        .dp-file-upload-container { margin-top: 1rem; }
        .dp-file-upload { border: 2px dashed #cbd5e1; border-radius: 12px; padding: 1.5rem; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; transition: all 0.3s; background: white; }
        .dp-file-upload:hover { border-color: #2d5a87; background: rgba(45,90,135,0.05); }
        .dp-file-upload.dp-uploaded { border-color: #10b981; background: rgba(16,185,129,0.05); }
        .dp-file-upload.dp-file-upload-disabled { cursor: not-allowed; opacity: 0.55; border-color: #cbd5e1; background: #f8fafc; }
        .dp-file-upload.dp-file-upload-disabled:hover { border-color: #cbd5e1; background: #f8fafc; }
        .dp-upload-icon { width: 32px; height: 32px; color: #9ca3af; }
        .dp-upload-text { font-size: 0.875rem; color: #6b7280; margin-top: 0.5rem; }
        .dp-preview-img { width: 100%; height: 100%; object-fit: cover; border-radius: 8px; }
        .dp-profile-upload { width: 128px; height: 128px; border-radius: 50%; overflow: hidden; margin: 0 auto; }
        .dp-logo-upload { width: 128px; height: 128px; overflow: hidden; margin: 0 auto; }
        .dp-slider-container { display: flex; align-items: center; gap: 1rem; }
        .dp-slider { flex: 1; accent-color: #7c3aed; }
        .dp-exp-input { width: 80px; text-align: center; }
        .dp-submit-section { display: flex; flex-direction: column; gap: 1rem; align-items: center; }
        .dp-submit-actions { width: 100%; max-width: 520px; display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
        .dp-btn-secondary { background: #f1f5f9; color: #1e3a5f; border: 1px solid #cbd5e1; }
        .dp-approved-note { width: 100%; max-width: 520px; background: #ecfdf3; border: 1px solid #86efac; color: #166534; border-radius: 12px; padding: 0.875rem 1rem; text-align: center; font-weight: 600; }
        .dp-terms { display: flex; align-items: start; gap: 0.75rem; }
        .dp-checkbox { width: 20px; height: 20px; accent-color: #2d5a87; cursor: pointer; }
        .dp-terms-text { font-size: 0.875rem; color: #4b5563; cursor: pointer; }
        .dp-link { color: #2563eb; text-decoration: none; }
        .dp-link:hover { text-decoration: underline; }
        .dp-btn { background: linear-gradient(135deg, #1e3a5f 0%, #2d5a87 100%); color: white; padding: 1rem 2rem; border: none; border-radius: 12px; font-weight: 600; cursor: pointer; transition: all 0.3s; display: flex; align-items: center; gap: 0.5rem; }
        .dp-btn:hover { transform: translateY(-2px); box-shadow: 0 6px 20px rgba(30,58,95,0.3); }
        .dp-btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }
        .dp-toast-container { position: fixed; bottom: 1rem; right: 1rem; z-index: 100; }
        .dp-toast { padding: 1rem 1.5rem; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); display: flex; align-items: center; gap: 0.5rem; animation: slideIn 0.3s ease-out; color: white; }
        .dp-toast.success { background: #10b981; }
        .dp-toast.error { background: #ef4444; }
        .dp-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 100; display: flex; align-items: center; justify-content: center; padding: 1rem; }
        .dp-modal { background: white; border-radius: 16px; max-width: 28rem; width: 100%; padding: 2rem; text-align: center; animation: slideIn 0.4s ease-out; }
        .dp-modal-icon { width: 80px; height: 80px; background: #d1fae5; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 1.5rem; }
        .dp-modal-title { font-size: 1.5rem; font-weight: 700; margin-bottom: 0.5rem; }
        .dp-modal-text { color: #6b7280; margin-bottom: 1.5rem; }
        .dp-ref-box { background: #f9fafb; border-radius: 12px; padding: 1rem; margin-bottom: 1.5rem; }
        .dp-ref-label { font-size: 0.875rem; color: #6b7280; }
        .dp-ref-number { font-size: 1.25rem; font-weight: 700; color: #1e3a5f; }
        .dp-status-note { max-width: 64rem; margin: 0.75rem auto 0; padding: 0 1rem; color: #e2e8f0; font-size: 0.875rem; }
        .dp-alert { max-width: 64rem; margin: 1rem auto; background: #fff3cd; border: 1px solid #fde68a; color: #92400e; border-radius: 12px; padding: 0.875rem 1rem; }
        .dp-loading { max-width: 64rem; margin: 1rem auto; background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; border-radius: 12px; padding: 0.875rem 1rem; }
        .dp-hidden { display: none; }
        .dp-col-span-2 { grid-column: span 2; }
        @media (max-width: 768px) { .dp-col-span-2 { grid-column: span 1; } .dp-submit-section { flex-direction: column; } }
      `}</style>

      <header className="dp-header">
        <div className="dp-header-content">
          <div className="dp-logo">
            <svg viewBox="0 0 64 64" style={{ width: '100%', height: '100%' }}>
              <circle cx="32" cy="32" r="30" fill="#1e3a5f" />
              <path d="M20 40 L32 20 L44 40 Z" fill="white" />
              <circle cx="32" cy="35" r="4" fill="#FF9933" />
              <rect x="30" y="40" width="4" height="8" fill="white" />
            </svg>
          </div>
          <div>
            <h1 className="dp-title">Agency Profile Registration</h1>
          </div>
          <div className={`dp-status ${statusView.className}`}>
            <svg viewBox="0 0 24 24">
              <path
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                fill="currentColor"
              />
            </svg>
            {statusView.label}
          </div>
        </div>
        <div className="dp-status-note">{statusMessage}</div>
      </header>

      <div className="dp-progress">
        <div className="dp-progress-content">
          <div className="dp-steps">
            {[1, 2, 3, 4, 5, 6].map((step, idx) => (
              <React.Fragment key={step}>
                <div className={`dp-step ${currentStep >= step ? 'active' : 'inactive'}`}>{step}</div>
                {idx < 5 && <div className={`dp-line ${currentStep > step ? 'active' : 'inactive'}`}></div>}
              </React.Fragment>
            ))}
          </div>
          <div className="dp-step-labels">
            {['Personal', 'Identity', 'Address', 'Experience', 'Company', 'Documents'].map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
        </div>
      </div>

      <main className="dp-main">
        {isLoading && <div className="dp-loading">Loading your profile data...</div>}
        {resolvedStatus === 'rejected' && reviewNote && (
          <div className="dp-alert">Admin note: {reviewNote}</div>
        )}
        <form onSubmit={handleSubmit} onChange={markLocalEdit}>
          <section className="dp-section" ref={(el) => (sectionRefs.current[0] = el)} data-section="1">
            <div className="dp-section-header">
              <div className="dp-section-icon" style={{ background: '#fed7aa' }}>
                <svg style={{ width: 24, height: 24, color: '#ea580c' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </div>
              <div>
                <h2 className="dp-section-title"> Personal Details</h2>
                <p className="dp-section-subtitle">Basic information about the agency representative</p>
              </div>
            </div>
            
            

            <div className="dp-grid" style={{ marginTop: '1.5rem' }}>
              <div>
                <label className="dp-label">Full Name (as per Aadhaar) *</label>
                <input type="text" name="fullName" value={formData.fullName} onChange={handleInputChange} 
                       className="dp-input" placeholder="Enter your full name" required disabled={isInputDisabled('fullName')} />
              </div>
              <div>
                <label className="dp-label">Date of Birth *</label>
                <input type="date" name="dob" value={formData.dob} onChange={handleInputChange} 
                       className="dp-input" required disabled={isInputDisabled('dob')} />
              </div>
              <div>
                <label className="dp-label">Mobile Number *</label>
                <div className="dp-phone-group">
                  <div className="dp-phone-prefix">+91</div>
                  <input type="tel" name="mobile" value={formData.mobile} onChange={handleInputChange} 
                         className="dp-input dp-phone-input" placeholder="10 digit mobile" maxLength="10" pattern="[0-9]{10}" required disabled={isInputDisabled('mobile')} />
                </div>
              </div>
             
            </div>
          </section>

          <section className="dp-section" ref={(el) => (sectionRefs.current[1] = el)} data-section="2">
            <div className="dp-section-header">
              <div className="dp-section-icon" style={{ background: '#dbeafe' }}>
                <svg style={{ width: 24, height: 24, color: '#2563eb' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2" />
                </svg>
              </div>
              <div>
                <h2 className="dp-section-title"> Identity Documents</h2>
                <p className="dp-section-subtitle">Mandatory documents for verification</p>
              </div>
            </div>
            
            <div className="dp-grid">
              <div className="dp-doc-card" style={{ background: 'linear-gradient(135deg, #fed7aa 0%, #fdba74 100%)', borderColor: '#fb923c' }}>
                <div className="dp-doc-header"><span style={{ fontSize: '1.5rem' }}>&#129731;</span> Aadhaar Card *</div>
                <label className="dp-label">Aadhaar Number</label>
                <input type="text" name="aadhaarNumber" value={formatAadhaar(formData.aadhaarNumber)}
                       onChange={(e) => {
                         if (isInputDisabled('aadhaarNumber')) return;
                         setFormData((prev) => ({ ...prev, aadhaarNumber: e.target.value }));
                       }}
                       className="dp-input" placeholder="XXXX XXXX XXXX" maxLength="14" required disabled={isInputDisabled('aadhaarNumber')} />
                <FileUploadBox id="upload-aadhaar" file={files.aadhaar} label="Upload Aadhaar (Front & Back)" required disabled={isFileUploadDisabled('aadhaar')} />
              </div>

              <div className="dp-doc-card" style={{ background: 'linear-gradient(135deg, #bfdbfe 0%, #93c5fd 100%)', borderColor: '#60a5fa' }}>
                <div className="dp-doc-header"><span style={{ fontSize: '1.5rem' }}>&#128179;</span> PAN Card *</div>
                <label className="dp-label">PAN Number</label>
                <input type="text" name="panNumber" value={formData.panNumber.toUpperCase()} 
                       onChange={handleInputChange} className="dp-input" placeholder="ABCDE1234F" maxLength="10" required disabled={isInputDisabled('panNumber')} />
                <FileUploadBox id="upload-pan" file={files.pan} label="Upload PAN Card" required disabled={isFileUploadDisabled('pan')} />
              </div>
            </div>
          </section>

          <section className="dp-section" ref={(el) => (sectionRefs.current[2] = el)} data-section="3">
            <div className="dp-section-header">
              <div className="dp-section-icon" style={{ background: '#d1fae5' }}>
                <svg style={{ width: 24, height: 24, color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div>
                <h2 className="dp-section-title"> Address Details</h2>
                <p className="dp-section-subtitle">Permanent and current address information</p>
              </div>
            </div>

            <div className="dp-grid">
              <div className="dp-col-span-2">
                <label className="dp-label">Full Address *</label>
                <textarea name="address" value={formData.address} onChange={handleInputChange} 
                          className="dp-input" rows="2" placeholder="House No., Street, Locality" required disabled={isInputDisabled('address')} />
              </div>
              <div>
                <label className="dp-label">City *</label>
                <input type="text" name="city" value={formData.city} onChange={handleInputChange} 
                       className="dp-input" placeholder="Enter city" required disabled={isInputDisabled('city')} />
              </div>
              <div>
                <label className="dp-label">State *</label>
                <select name="state" value={formData.state} onChange={handleInputChange} className="dp-input" required disabled={isInputDisabled('state')}>
                  <option value="">Select State</option>
                  {['Gujarat', 'Maharashtra', 'Delhi', 'Karnataka', 'Tamil Nadu', 'Rajasthan'].map((state) => (
                    <option key={state} value={state}>{state}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="dp-label">PIN Code *</label>
                <input type="text" name="pincode" value={formData.pincode} onChange={handleInputChange} 
                       className="dp-input" placeholder="6 digit PIN" maxLength="6" pattern="[0-9]{6}" required disabled={isInputDisabled('pincode')} />
              </div>
            </div>
          </section>

          <section className="dp-section" ref={(el) => (sectionRefs.current[3] = el)} data-section="4">
            <div className="dp-section-header">
              <div className="dp-section-icon" style={{ background: '#e9d5ff' }}>
                <svg style={{ width: 24, height: 24, color: '#9333ea' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
              </div>
              <div>
                <h2 className="dp-section-title"> Experience Details</h2>
                <p className="dp-section-subtitle">Driving experience and route preferences</p>
              </div>
            </div>

            <div className="dp-grid">
              <div>
                <label className="dp-label">Years of Driving Experience *</label>
                <div className="dp-slider-container">
                  <input type="range" min="0" max="40" value={formData.experience} 
                         onChange={(e) => {
                           if (isInputDisabled('experience')) return;
                           setFormData((prev) => ({ ...prev, experience: parseInt(e.target.value, 10) }));
                         }}
                         className="dp-slider" disabled={isInputDisabled('experience')} />
                  <input type="number" name="experience" value={formData.experience} onChange={handleInputChange}
                         className="dp-input dp-exp-input" min="0" max="40" required disabled={isInputDisabled('experience')} />
                  <span>years</span>
                </div>
              </div>
              
            </div>
          </section>

          <section className="dp-section" ref={(el) => (sectionRefs.current[4] = el)} data-section="5">
            <div className="dp-section-header">
              <div className="dp-section-icon" style={{ background: '#c7d2fe' }}>
                <svg style={{ width: 24, height: 24, color: '#4f46e5' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <div>
                <h2 className="dp-section-title"> Company Details</h2>
                <p className="dp-section-subtitle">Transport agency information</p>
              </div>
            </div>

            <div className="dp-logo-upload">
              <FileUploadBox id="upload-companyLogo" file={files.companyLogo} 
                             preview={previews.companyLogo}
                             accept="image/png,image/jpeg,image/jpg,image/svg+xml"
                             disabled={isFileUploadDisabled('companyLogo')} />
            </div>

            <div className="dp-grid" style={{ marginTop: '1.5rem' }}>
              <div>
                <label className="dp-label">Company Name *</label>
                <input type="text" name="companyName" value={formData.companyName} onChange={handleInputChange} 
                       className="dp-input" placeholder="Enter company name" required disabled={isInputDisabled('companyName')} />
              </div>
              <div>
                <label className="dp-label">Owner / Authorized Person Name *</label>
                <input type="text" name="ownerName" value={formData.ownerName} onChange={handleInputChange} 
                       className="dp-input" placeholder="Enter owner name" required disabled={isInputDisabled('ownerName')} />
              </div>
              <div>
                <label className="dp-label">Mobile Number *</label>
                <div className="dp-phone-group">
                  <div className="dp-phone-prefix">+91</div>
                  <input type="tel" name="companyMobile" value={formData.companyMobile} onChange={handleInputChange} 
                         className="dp-input dp-phone-input" placeholder="10 digit mobile" maxLength="10" pattern="[0-9]{10}" required disabled={isInputDisabled('companyMobile')} />
                </div>
              </div>
              <div>
                <label className="dp-label">Official Email *</label>
                <input type="email" name="companyEmail" value={formData.companyEmail} onChange={handleInputChange} 
                       className="dp-input" placeholder="company@example.com" required disabled={isInputDisabled('companyEmail')} />
              </div>
            </div>
          </section>

          <section className="dp-section" ref={(el) => (sectionRefs.current[5] = el)} data-section="6">
            <div className="dp-section-header">
              <div className="dp-section-icon" style={{ background: '#fecaca' }}>
                <svg style={{ width: 24, height: 24, color: '#dc2626' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h2 className="dp-section-title"> Legal & Business Documents</h2>
                <p className="dp-section-subtitle">Company registration and compliance documents</p>
              </div>
            </div>

            <div className="dp-grid">
              <div className="dp-doc-card" style={{ background: 'linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)', borderColor: '#34d399' }}>
                <div className="dp-doc-header"><span style={{ fontSize: '1.5rem' }}>&#128203;</span> GST Certificate *</div>
                <label className="dp-label">GSTIN Number</label>
                <input type="text" name="gstNumber" value={formData.gstNumber.toUpperCase()} onChange={handleInputChange} 
                       className="dp-input" placeholder="22AAAAA0000A1Z5" maxLength="15" required disabled={isInputDisabled('gstNumber')} />
                <FileUploadBox id="upload-gst" file={files.gst} label="Upload GST Certificate" required disabled={isFileUploadDisabled('gst')} />
              </div>

              <div className="dp-doc-card" style={{ background: 'linear-gradient(135deg, #bfdbfe 0%, #93c5fd 100%)', borderColor: '#60a5fa' }}>
                <div className="dp-doc-header"><span style={{ fontSize: '1.5rem' }}>&#128179;</span> Company PAN Card *</div>
                <label className="dp-label">PAN Number</label>
                <input type="text" name="companyPan" value={formData.companyPan.toUpperCase()} onChange={handleInputChange} 
                       className="dp-input" placeholder="ABCDE1234F" maxLength="10" required disabled={isInputDisabled('companyPan')} />
                <FileUploadBox id="upload-companyPan" file={files.companyPan} label="Upload Company PAN" required disabled={isFileUploadDisabled('companyPan')} />
              </div>

              

              <div className="dp-doc-card" style={{ background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)', borderColor: '#fbbf24' }}>
                <div className="dp-doc-header"><span style={{ fontSize: '1.5rem' }}>&#128196;</span> Trade License</div>
                <FileUploadBox id="upload-tradeLicense" file={files.tradeLicense} label="Upload Trade License (if applicable)" disabled={isFileUploadDisabled('tradeLicense')} />
              </div>
            </div>
          </section>


          

          <section className="dp-section dp-submit-section">
            <div className="dp-terms">
              <input type="checkbox" id="terms" checked={termsAccepted} onChange={(e) => {
                markLocalEdit();
                setTermsAccepted(e.target.checked);
              }} 
                     className="dp-checkbox" required disabled={isFormLocked} />
              <label htmlFor="terms" className="dp-terms-text">
                I declare all information is true and correct. I agree to the{' '}
                <a href="#" className="dp-link">Terms & Conditions</a> and{' '}
                <a href="#" className="dp-link">Privacy Policy</a>.
              </label>
            </div>
            <div className="dp-submit-actions">
              {showApprovedEditButton && (
                <button type="button" className="dp-btn" onClick={() => {
                  markLocalEdit();
                  isEditModeApprovedRef.current = true;
                  setIsEditModeApproved(true);
                }}>
                  Edit Profile
                </button>
              )}
              {showSubmitButton && (
                <button
                  type="submit"
                  className="dp-btn"
                  disabled={!termsAccepted || isSubmitting || (isApprovedProfile && !isProfileDirty)}
                >
                  <svg style={{ width: 20, height: 20 }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {isSubmitting ? 'Submitting...' : resolvedStatus === 'approved' ? 'Update Profile' : 'Submit Registration'}
                </button>
              )}
            </div>
            {showApprovedEditButton && (
              <div className="dp-approved-note">
                Profile is approved. Click Edit Profile to update details.
              </div>
            )}
            {isApprovedProfile && isEditModeApproved && (
              <div className="dp-approved-note">
                Identity and legal document fields are locked after approval. Other sections can be updated.
              </div>
            )}
          </section>



        </form>
      </main>

      {toast && (
        <div className="dp-toast-container">
          <div className={`dp-toast ${toast.type}`}>
            <svg style={{ width: 20, height: 20 }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {toast.type === 'success' ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              )}
            </svg>
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {showModal && (
        <div className="dp-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="dp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="dp-modal-icon">
              <svg style={{ width: 40, height: 40, color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="dp-modal-title">Registration Submitted!</h3>
            <p className="dp-modal-text">Your agency profile has been successfully submitted for verification. You will receive a confirmation shortly.</p>
            <button className="dp-btn" style={{ width: '100%' }} onClick={() => setShowModal(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DriverProfile;

