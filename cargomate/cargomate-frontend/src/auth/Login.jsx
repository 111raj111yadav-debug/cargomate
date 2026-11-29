import React, { useCallback, useEffect, useRef, useState } from 'react';
import './Login.css';
import api from "../api/api";
import { getApiErrorMessage } from "../api/errorMessage";
import { useNavigate } from "react-router-dom";
import {
  decodeTokenPayload,
  normalizeAuthRole,
  setAuthSession,
} from "./authSession";

const CAPTCHA_LENGTH = 6;
const CAPTCHA_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const generateCaptchaText = () =>
  Array.from({ length: CAPTCHA_LENGTH }, () =>
    CAPTCHA_ALPHABET[Math.floor(Math.random() * CAPTCHA_ALPHABET.length)]
  ).join('');


const CargoMateLogin = () => {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    rememberMe: false
  });
  const [isLoading, setIsLoading] = useState(false);
  const [captchaText, setCaptchaText] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');
  const captchaCanvasRef = useRef(null);

  const config = {
    background_color: "#f8fafc",
    surface_color: "#ffffff",
    text_color: "#1e293b",
    primary_action_color: "#f97316",
    secondary_action_color: "#64748b",
    font_family: "Inter",
    font_size: 16,
    dashboard_title: "CargoMate",
    login_title: "Welcome to CargoMate",
  };

  const refreshCaptcha = useCallback(() => {
    setCaptchaText(generateCaptchaText());
    setCaptchaInput('');
  }, []);

  useEffect(() => {
    refreshCaptcha();
  }, [refreshCaptcha]);

  useEffect(() => {
    const canvas = captchaCanvasRef.current;
    if (!canvas || !captchaText) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    const bgGradient = ctx.createLinearGradient(0, 0, width, height);
    bgGradient.addColorStop(0, '#fff7ed');
    bgGradient.addColorStop(1, '#ffedd5');
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 6; i += 1) {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(15, 23, 42, ${0.12 + Math.random() * 0.18})`;
      ctx.lineWidth = 1 + Math.random() * 1.4;
      ctx.moveTo(Math.random() * width, Math.random() * height);
      ctx.lineTo(Math.random() * width, Math.random() * height);
      ctx.stroke();
    }

    const charGap = width / (captchaText.length + 1);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    captchaText.split('').forEach((char, index) => {
      const x = charGap * (index + 1) + (Math.random() * 8 - 4);
      const y = height / 2 + (Math.random() * 10 - 5);
      const rotation = (Math.random() * 22 - 11) * (Math.PI / 180);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.font = '700 30px "Inter", "Segoe UI", sans-serif';
      ctx.fillStyle = index % 2 === 0 ? '#ea580c' : '#1f2937';
      ctx.fillText(char, 0, 0);
      ctx.restore();
    });

    for (let i = 0; i < 30; i += 1) {
      ctx.beginPath();
      ctx.fillStyle = `rgba(100, 116, 139, ${0.15 + Math.random() * 0.2})`;
      ctx.arc(Math.random() * width, Math.random() * height, Math.random() * 1.5 + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [captchaText]);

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
      bottom: 24px;
      right: 24px;
      background-color: ${color.bg};
      color: ${color.text};
      padding: 16px 24px;
      border-radius: 8px;
      border: 1px solid ${color.border};
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      font-size: ${config.font_size * 0.875}px;
      max-width: 400px;
      z-index: 2000;
      animation: slideInRight 0.3s ease;
    `;
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'slideInRight 0.3s ease reverse';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  };

  const handleLogin = async (e) => {
  e.preventDefault();

  if (isLoading) return;

  if (!formData.email || !formData.password) {
    showToast("Please fill in all fields", "error");
    return;
  }

  if (captchaInput.trim().toUpperCase() !== captchaText) {
    showToast("Captcha does not match. Please try again.", "error");
    refreshCaptcha();
    return;
  }

  setIsLoading(true);

  try {
    const res = await api.post("/auth/login", {
      email: formData.email.trim().toLowerCase(),
      password: formData.password
    });

    const token = res.data.token;
    if (!token) throw new Error("Token missing");

    const payload = decodeTokenPayload(token);
    const role = normalizeAuthRole(payload?.role || res.data?.role);
    if (!role) {
      throw new Error("Unable to resolve account role");
    }

    setAuthSession(
      role,
      {
        token,
        role,
        userId: res.data?.userId || payload?.userId || payload?.sub || null,
        email: res.data?.email || formData.email.trim().toLowerCase(),
        name: res.data?.name || payload?.name || null,
      },
      { persist: Boolean(formData.rememberMe) },
    );

    showToast("Login successful! Welcome to CargoMate", "success");

    setTimeout(() => {
      if (role === "agency" || role === "driver") navigate("/agency");
      else if (role === "customer") navigate("/customer");
      else if (role === "admin") navigate("/admin/dashboard");
      else navigate("/");
    }, 1000);

  } catch (error) {
    refreshCaptcha();
    showToast(
      getApiErrorMessage(error, "Invalid email or password"),
      "error"
    );
  } finally {
    setIsLoading(false);
  }
};



  const handleInputChange = (e) => {
    const { id, value, type, checked } = e.target;
    if (id === 'captchaInput') {
      setCaptchaInput(value.toUpperCase().slice(0, CAPTCHA_LENGTH));
      return;
    }
    setFormData(prev => ({
      ...prev,
      [id]: type === 'checkbox' ? checked : value
    }));
  };

  return (
    <div className="login-wrapper" style={{ fontFamily: `${config.font_family}, system-ui, -apple-system, sans-serif` }}>
      
      {/* Floating Background Shapes */}
      <div className="floating-shape shape-1" style={{ backgroundColor: config.primary_action_color }}></div>
      <div className="floating-shape shape-2" style={{ backgroundColor: config.secondary_action_color }}></div>
      <div className="floating-shape shape-3" style={{ backgroundColor: config.primary_action_color }}></div>

      <div className="login-container">
        
        {/* Left Side - Branding & Features */}
        <div className="branding-section" style={{ background: `linear-gradient(135deg, ${config.primary_action_color}, #dc2626)` }}>
          <div className="branding-content">
            <div className="brand-header">
              <div className="brand-icon" style={{ fontSize: `${config.font_size * 2.5}px` }}>🚚</div>
              <h1 style={{ fontSize: `${config.font_size * 2}px` }}>{config.dashboard_title}</h1>
            </div>

            <h2 style={{ fontSize: `${config.font_size * 1.75}px` }}>
              {config.login_title}
            </h2>
            
            <p className="brand-subtitle" style={{ fontSize: `${config.font_size * 1.125}px` }}>
              {config.login_subtitle}
            </p>

            {/* Features List */}
            <div className="features-grid">
              <div className="feature-card">
                <div className="feature-icon" style={{ fontSize: `${config.font_size * 1.75}px` }}>🔍</div>
                <div className="feature-content">
                  <h3 style={{ fontSize: `${config.font_size * 1.125}px` }}>Smart Search</h3>
                  <p style={{ fontSize: `${config.font_size * 0.875}px` }}>Find the perfect vehicle for your cargo with advanced filters</p>
                </div>
              </div>

              <div className="feature-card">
                <div className="feature-icon" style={{ fontSize: `${config.font_size * 1.75}px` }}>📦</div>
                <div className="feature-content">
                  <h3 style={{ fontSize: `${config.font_size * 1.125}px` }}>Easy Booking</h3>
                  <p style={{ fontSize: `${config.font_size * 0.875}px` }}>Book cargo space in minutes with our streamlined process</p>
                </div>
              </div>

              <div className="feature-card">
                <div className="feature-icon" style={{ fontSize: `${config.font_size * 1.75}px` }}>🔒</div>
                <div className="feature-content">
                  <h3 style={{ fontSize: `${config.font_size * 1.125}px` }}>Secure Payments</h3>
                  <p style={{ fontSize: `${config.font_size * 0.875}px` }}>Multiple payment options with bank-grade security</p>
                </div>
              </div>

              <div className="feature-card">
                <div className="feature-icon" style={{ fontSize: `${config.font_size * 1.75}px` }}>📊</div>
                <div className="feature-content">
                  <h3 style={{ fontSize: `${config.font_size * 1.125}px` }}>Track Everything</h3>
                  <p style={{ fontSize: `${config.font_size * 0.875}px` }}>Real-time tracking of all your shipments and bookings</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side - Login Form */}
        <div className="form-section" style={{ backgroundColor: config.surface_color }}>
          <div className="form-content">
            
            <div className="form-header">
              <h2 style={{ fontSize: `${config.font_size * 1.75}px`, color: config.text_color }}>Sign In</h2>
              <p style={{ fontSize: `${config.font_size}px`, color: config.secondary_action_color }}>Enter your credentials to access your account</p>
            </div>

            <div className="login-form">
              
              {/* Email Field */}
              <div className="form-field">
                <label htmlFor="email" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                  Email Address
                </label>
                <input 
                  type="email" 
                  id="email"
                  required
                  placeholder="Enter your email"
                  className="input-field"
                  value={formData.email}
                  onChange={handleInputChange}
                  style={{ 
                    fontSize: `${config.font_size}px`,
                    backgroundColor: config.background_color,
                    color: config.text_color
                  }}
                />
              </div>

              {/* Password Field */}
              <div className="form-field">
                <label htmlFor="password" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                  Password
                </label>
                <div className="password-wrapper">
                  <input 
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    required
                    placeholder="Enter your password"
                    className="input-field"
                    value={formData.password}
                    onChange={handleInputChange}
                    style={{ 
                      fontSize: `${config.font_size}px`,
                      backgroundColor: config.background_color,
                      color: config.text_color
                    }}
                  />
                  <span 
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{ fontSize: `${config.font_size * 1.25}px` }}
                  >
                    {showPassword ? '👁️' : '👁️‍🗨️'}
                  </span>
                </div>
              </div>

              <div className="captcha-panel">
                <div className="captcha-panel-header">
                  <span className="captcha-title">Security Check</span>
                  <button
                    type="button"
                    className="captcha-refresh-btn"
                    onClick={refreshCaptcha}
                  >
                    New code
                  </button>
                </div>
                <div className="captcha-canvas-shell">
                  <canvas
                    ref={captchaCanvasRef}
                    className="captcha-canvas"
                    width={220}
                    height={72}
                    role="img"
                    aria-label="Captcha challenge"
                  />
                </div>
                <input
                  type="text"
                  id="captchaInput"
                  required
                  autoComplete="off"
                  spellCheck="false"
                  inputMode="text"
                  maxLength={CAPTCHA_LENGTH}
                  placeholder="Enter captcha code"
                  className="input-field captcha-input-field"
                  value={captchaInput}
                  onChange={handleInputChange}
                  style={{
                    fontSize: `${config.font_size}px`,
                    backgroundColor: config.background_color,
                    color: config.text_color
                  }}
                />
              </div>

              {/* Remember Me & Forgot Password */}
              <div className="form-options">
                <label className="remember-me" style={{ fontSize: `${config.font_size * 0.875}px`, color: config.text_color }}>
                  <input 
                    type="checkbox" 
                    id="rememberMe"
                    checked={formData.rememberMe}
                    onChange={handleInputChange}
                  />
                  Remember me
                </label>
                <a 
                  href="#" 
                  onClick={(e) => { e.preventDefault(); showToast('Password reset feature coming soon!', 'info'); }}
                  className="forgot-link"
                  style={{ fontSize: `${config.font_size * 0.875}px`, color: config.primary_action_color }}
                >
                  Forgot password?
                </a>
              </div>

              {/* Sign In Button */}
              <button 
                type="submit"
                onClick={handleLogin}
                disabled={isLoading}
                className="btn-primary"
                style={{ 
                  background: `linear-gradient(135deg, ${config.primary_action_color}, #dc2626)`,
                  fontSize: `${config.font_size * 1.125}px`
                }}
              >
                {isLoading ? (
                  <>
                    Signing in
                    <span className="spinner"></span>
                  </>
                ) : 'Sign In'}
              </button>
              {/* Sign Up Link */}
              <div className="signup-link">
                <p style={{ fontSize: `${config.font_size * 0.875}px`, color: config.secondary_action_color }}>
                  Don't have an account?{' '}
                  <a 
                    href="#" 
onClick={(e) => {
  e.preventDefault();
  navigate("/register");
}}
                    style={{ color: config.primary_action_color }}
                  >
                    Create one now
                  </a>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CargoMateLogin;

