import React, { useState } from 'react';
import './Register.css';
import api from "../api/api";
import { getApiErrorMessage } from "../api/errorMessage";
import { useNavigate } from "react-router-dom";

const initialFormData = {
  name: '',
  email: '',
  mobile: '',
  password: '',
  confirmPassword: '',
  agreeTerms: false
};

const LEGACY_AGENCY_MODE_KEY = 'cargomate_legacy_agency_mode';

const CargoMateRegister = () => {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [selectedRole, setSelectedRole] = useState('');
  const [formData, setFormData] = useState(initialFormData);
  const [isLoading, setIsLoading] = useState(false);

  const config = {
    background_color: "#f8fafc",
    surface_color: "#ffffff",
    text_color: "#1e293b",
    primary_action_color: "#2563eb",
    secondary_action_color: "#64748b",
    font_family: "Inter",
    font_size: 16,
    site_title: "CargoMate",
    tagline: "Your Trusted Cargo Partner",
    register_title: "Create Account",
    register_subtitle: "Create your account to continue",
    register_button: "Create Account"
  };

  const showToast = (message, type = "info") => {
    const colors = {
      success: { bg: "#d1fae5", text: "#065f46", border: "#10b981" },
      error: { bg: "#fee2e2", text: "#991b1b", border: "#ef4444" },
      info: { bg: "#dbeafe", text: "#1e40af", border: "#3b82f6" }
    };
    
    const color = colors[type] || colors.info;
    
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.style.cssText = `
      position: fixed;
      top: 24px;
      right: 24px;
      background-color: ${color.bg};
      color: ${color.text};
      padding: 16px 20px;
      border-radius: 8px;
      border: 1px solid ${color.border};
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      font-size: ${config.font_size * 0.875}px;
      max-width: 400px;
      z-index: 1000;
    `;
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'slideInRight 0.3s ease reverse';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  };




  const handleRegister = async (e) => {
    e.preventDefault();

    if (isLoading) return;

    if (!formData.name || !formData.email || !formData.mobile ||
        !formData.password || !formData.confirmPassword) {
      showToast("Please fill in all required fields", "error");
      return;
    }

    if (!selectedRole) {
      showToast("Please select a role", "error");
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      showToast("Passwords do not match", "error");
      return;
    }

    if (!formData.agreeTerms) {
      showToast("Please agree to the Terms of Service", "error");
      return;
    }

    const payload = {
      name: formData.name.trim(),
      email: formData.email.trim().toLowerCase(),
      mobile: formData.mobile.trim(),
      password: formData.password,
      confirmPassword: formData.confirmPassword,
      role:
        selectedRole === 'agency' &&
        localStorage.getItem(LEGACY_AGENCY_MODE_KEY) === '1'
          ? 'driver'
          : selectedRole
    };

    try {
      setIsLoading(true);
      try {
        await api.post("/auth/register", payload);
      } catch (error) {
        const statusCode = error?.response?.status;
        const errorMessage = String(
          error?.response?.data?.detail || error?.response?.data?.message || ''
        ).toLowerCase();
        const shouldRetryWithLegacyRole =
          payload.role === 'agency' &&
          statusCode === 400 &&
          errorMessage.includes('invalid role');

        if (!shouldRetryWithLegacyRole) {
          throw error;
        }

        localStorage.setItem(LEGACY_AGENCY_MODE_KEY, '1');
        await api.post("/auth/register", { ...payload, role: 'driver' });
      }
      showToast("Account created successfully! Please login.", "success");
      setFormData({ ...initialFormData });
      setSelectedRole('');
      setTimeout(() => navigate("/login"), 900);
    } catch (error) {
      showToast(
        getApiErrorMessage(error, "Registration failed"),
        "error"
      );
    } finally {
      setIsLoading(false);
    }
  };


  const handleInputChange = (e) => {
    const { id, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [id]: type === 'checkbox' ? checked : value
    }));
  };

  return (
    <div 
      className="container" 
      style={{ 
        backgroundColor: config.background_color,
        fontFamily: `${config.font_family}, system-ui, -apple-system, sans-serif`,
        color: config.text_color
      }}
    >
      <div className="main-wrapper">
        
        {/* Left Panel - Branding */}
        <div 
          className={`branding-panel ${
            selectedRole === 'agency' ? 'auth-gradient-driver' : 
            selectedRole === 'customer' ? 'auth-gradient-customer' : 
            'auth-gradient'
          }`}
        >
          {/* Animated Background Shapes */}
          <div className="floating-shapes">
            <div className="shape shape-1">🚚</div>
            <div className="shape shape-2" style={{ fontSize: `${config.font_size * 3}px` }}>📦</div>
            <div className="shape shape-3" style={{ fontSize: `${config.font_size * 2.5}px` }}>🌍</div>
            <div className="shape shape-4" style={{ fontSize: `${config.font_size * 2}px` }}>⚡</div>
          </div>
          
          <div className="brand-logo">
            <div style={{ fontSize: `${config.font_size * 2}px` }}>📦</div>
            <h1 style={{ fontSize: `${config.font_size * 1.5}px` }}>{config.site_title}</h1>
          </div>
          
          <div className="brand-content">
            <h2 style={{ fontSize: `${config.font_size * 2.5}px` }}>
              {selectedRole === 'agency' ? 'Grow Your Agency with CargoMate' : 
               selectedRole === 'customer' ? 'Ship with Confidence' : 
               'Start Your Journey With Us'}
            </h2>
            <p style={{ fontSize: `${config.font_size * 1.125}px` }}>
              {selectedRole === 'agency' ? 'Join as a transport agency and grow your business' : 
               selectedRole === 'customer' ? 'Connect with verified drivers for seamless cargo transport' : 
               config.tagline}
            </p>
            
            <div className="features-list">
              <div className="feature-item">
                <div className="feature-icon" style={{ fontSize: `${config.font_size * 1.5}px` }}>
                  {selectedRole === 'agency' ? '💰' : '✅'}
                </div>
                <div>
                  <div className="feature-title" style={{ fontSize: `${config.font_size}px` }}>
                    {selectedRole === 'agency' ? 'Earn More' : 'Verified Drivers'}
                  </div>
                  <div className="feature-desc" style={{ fontSize: `${config.font_size * 0.875}px` }}>
                    {selectedRole === 'agency' ? 'Higher earnings with every trip' : 'Professional and trusted'}
                  </div>
                </div>
              </div>
              
              <div className="feature-item">
                <div className="feature-icon" style={{ fontSize: `${config.font_size * 1.5}px` }}>
                  {selectedRole === 'agency' ? '📱' : '📍'}
                </div>
                <div>
                  <div className="feature-title" style={{ fontSize: `${config.font_size}px` }}>
                    {selectedRole === 'agency' ? 'Easy App' : 'Real-Time Tracking'}
                  </div>
                  <div className="feature-desc" style={{ fontSize: `${config.font_size * 0.875}px` }}>
                    {selectedRole === 'agency' ? 'Manage bookings on the go' : 'Monitor your cargo 24/7'}
                  </div>
                </div>
              </div>
              
              <div className="feature-item">
                <div className="feature-icon" style={{ fontSize: `${config.font_size * 1.5}px` }}>
                  {selectedRole === 'agency' ? '🤝' : '💰'}
                </div>
                <div>
                  <div className="feature-title" style={{ fontSize: `${config.font_size}px` }}>
                    {selectedRole === 'agency' ? 'Full Support' : 'Best Prices'}
                  </div>
                  <div className="feature-desc" style={{ fontSize: `${config.font_size * 0.875}px` }}>
                    {selectedRole === 'agency' ? '24/7 agency assistance' : 'Transparent and competitive'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Panel - Register Form */}
        <div className="form-panel" style={{ backgroundColor: config.surface_color }}>
          
          <div className="form-container">
            <h3 style={{ fontSize: `${config.font_size * 2}px`, color: config.text_color }}>
              {config.register_title}
            </h3>
            <p style={{ fontSize: `${config.font_size}px`, color: config.secondary_action_color }}>
              {config.register_subtitle}
            </p>
            
            {!selectedRole ? (
              /* Role Selection */
              <div className="role-selection">
                <div 
                  className={`role-card ${selectedRole === 'agency' ? 'selected' : ''}`}
                  onClick={() => setSelectedRole('agency')}
                  style={{ 
                    borderColor: selectedRole === 'agency' ? config.primary_action_color : '#e2e8f0',
                    backgroundColor: config.surface_color
                  }}
                >
                  <div style={{ fontSize: `${config.font_size * 3}px` }}>🚚</div>
                  <div style={{ fontSize: `${config.font_size * 1.125}px`, color: config.text_color }}>Agency</div>
                  <div style={{ fontSize: `${config.font_size * 0.875}px`, color: config.secondary_action_color }}>Manage transport operations</div>
                </div>
                
                <div 
                  className={`role-card ${selectedRole === 'customer' ? 'selected' : ''}`}
                  onClick={() => setSelectedRole('customer')}
                  style={{ 
                    borderColor: selectedRole === 'customer' ? config.primary_action_color : '#e2e8f0',
                    backgroundColor: config.surface_color
                  }}
                >
                  <div style={{ fontSize: `${config.font_size * 3}px` }}>📦</div>
                  <div style={{ fontSize: `${config.font_size * 1.125}px`, color: config.text_color }}>Customer</div>
                  <div style={{ fontSize: `${config.font_size * 0.875}px`, color: config.secondary_action_color }}>Ship your cargo</div>
                </div>
              </div>
            ) : (
              <>
                {/* Selected Role Display */}
                <div 
                  className="selected-role-display" 
                  style={{ 
                    backgroundColor: config.background_color,
                    borderColor: config.primary_action_color
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ fontSize: `${config.font_size * 2}px` }}>
                      {selectedRole === 'agency' ? '🚚' : '📦'}
                    </div>
                    <div>
                      <div style={{ fontSize: `${config.font_size * 0.875}px`, color: config.secondary_action_color }}>
                        Registering as
                      </div>
                      <div style={{ fontSize: `${config.font_size}px`, color: config.text_color, textTransform: 'capitalize' }}>
                        {selectedRole}
                      </div>
                    </div>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setSelectedRole('')}
                    style={{ color: config.primary_action_color, fontSize: `${config.font_size * 0.875}px` }}
                    className="change-role-btn"
                  >
                    Change
                  </button>
                </div>
                
                {/* Register Form */}
                <form onSubmit={handleRegister} className="register-form">
                  <div className="form-field">
                    <label htmlFor="name" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                      Full Name
                    </label>
                    <input 
                      type="text" 
                      id="name" 
                      className="input-field"
                      required
                      placeholder="John Doe"
                      value={formData.name}
                      onChange={handleInputChange}
                      style={{ fontSize: `${config.font_size}px`, color: config.text_color, backgroundColor: config.surface_color }}
                    />
                  </div>
                  
                  <div className="form-field">
                    <label htmlFor="email" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                      Email Address
                    </label>
                    <input 
                      type="email" 
                      id="email" 
                      className="input-field"
                      required
                      placeholder="you@example.com"
                      value={formData.email}
                      onChange={handleInputChange}
                      style={{ fontSize: `${config.font_size}px`, color: config.text_color, backgroundColor: config.surface_color }}
                    />
                  </div>
                  
                  <div className="form-field">
                    <label htmlFor="mobile" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                      Phone Number
                    </label>
                    <input 
                      type="tel" 
                      id="mobile"
                      className="input-field"
                      required
                      placeholder="+91 1234567890"
                      value={formData.mobile}
                      onChange={handleInputChange}
                      style={{ fontSize: `${config.font_size}px`, color: config.text_color, backgroundColor: config.surface_color }}
                    />
                  </div>
                           
                  <div className="form-field">
                    <label htmlFor="password" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                      Password
                    </label>
                    <div className="password-wrapper">
                      <input 
                        type={showPassword ? 'text' : 'password'}
                        id="password" 
                        className="input-field"
                        required
                        placeholder="Create a strong password"
                        value={formData.password}
                        onChange={handleInputChange}
                        style={{ fontSize: `${config.font_size}px`, color: config.text_color, backgroundColor: config.surface_color }}
                      />
                      <button 
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="password-toggle"
                        style={{ fontSize: `${config.font_size * 1.25}px` }}
                      >
                        {showPassword ? '👁️' : '👁️‍🗨️'}
                      </button>
                    </div>
                  </div>
                  
                  <div className="form-field">
                    <label htmlFor="confirmPassword" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                      Confirm Password
                    </label>
                    <div className="password-wrapper">
                      <input 
                        type={showConfirmPassword ? 'text' : 'password'}
                        id="confirmPassword" 
                        className="input-field"
                        required
                        placeholder="Confirm your password"
                        value={formData.confirmPassword}
                        onChange={handleInputChange}
                        style={{ fontSize: `${config.font_size}px`, color: config.text_color, backgroundColor: config.surface_color }}
                      />
                      <button 
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="password-toggle"
                        style={{ fontSize: `${config.font_size * 1.25}px` }}
                      >
                        {showConfirmPassword ? '👁️' : '👁️‍🗨️'}
                      </button>
                    </div>
                  </div>
                  
                  <label className="terms-label" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                    <input 
                      type="checkbox" 
                      id="agreeTerms"
                      checked={formData.agreeTerms}
                      onChange={handleInputChange}
                    />
                    <span>
                      I agree to the{' '}
                      <a 
                        href="#" 
                        onClick={(e) => { e.preventDefault(); showToast("Terms of Service would open in a new window.", "info"); }}
                        style={{ color: config.primary_action_color }}
                      >
                        Terms of Service
                      </a>
                      {' '}and{' '}
                      <a 
                        href="#" 
                        onClick={(e) => { e.preventDefault(); showToast("Privacy Policy would open in a new window.", "info"); }}
                        style={{ color: config.primary_action_color }}
                      >
                        Privacy Policy
                      </a>
                    </span>
                  </label>
                  
                  <button 
                    type="submit" 
                    disabled={isLoading}
                    className="btn-primary"
                    style={{ 
                      backgroundColor: config.primary_action_color,
                      fontSize: `${config.font_size}px`
                    }}
                  >
                    {isLoading ? "Creating Account..." : config.register_button}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CargoMateRegister;
