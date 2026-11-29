import { useEffect, useState } from 'react';
import { useNavigate } from "react-router-dom";
import api from "../api/api";
import { getApiErrorMessage } from "../api/errorMessage";
import { getAuthSession, setAuthSession } from "./authSession";

const PREDEFINED_ADMIN_EMAIL = "admin@gmail.com";
const PREDEFINED_ADMIN_PASSWORD = "admin@123";

function CargoMateLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState(PREDEFINED_ADMIN_EMAIL);
  const [password, setPassword] = useState(PREDEFINED_ADMIN_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    setRememberMe(localStorage.getItem("adminRemember") === "true");

    const session = getAuthSession("admin");
    if (session?.token) {
      navigate("/admin/dashboard", { replace: true });
    }
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = password.trim();

    setErrorMessage("");
    setIsLoading(true);

    try {
      const response = await api.post("/admin/login", {
        email: normalizedEmail,
        password: normalizedPassword,
      });
      const responseData = response?.data ?? {};
      const token = responseData.token;

      if (!token || responseData.role !== "admin") {
        throw new Error("Invalid admin login response");
      }

      setAuthSession(
        "admin",
        {
          token,
          role: "admin",
          userId: responseData.userId || "admin-static-user",
          email: responseData.email || PREDEFINED_ADMIN_EMAIL,
          name: responseData.name || "Admin User",
        },
        { persist: rememberMe },
      );

      if (rememberMe) localStorage.setItem("adminRemember", "true");
      else localStorage.removeItem("adminRemember");

      navigate("/admin/dashboard", { replace: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, "Invalid admin email or password"));
    } finally {
      setIsLoading(false);
    }
  };

  const styles = {
    container: {
      minHeight: '100vh',
      background: 'linear-gradient(to bottom right, #0f172a, #1e293b, #0f172a)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
      position: 'relative',
      overflow: 'hidden',
      fontFamily: "'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    },
    backgroundGrid: {
      position: 'absolute',
      inset: 0,
      backgroundImage: 'linear-gradient(to right, #1e293b 1px, transparent 1px), linear-gradient(to bottom, #1e293b 1px, transparent 1px)',
      backgroundSize: '4rem 4rem',
      opacity: 0.2,
      maskImage: 'radial-gradient(ellipse 80% 50% at 50% 50%, #000 70%, transparent 110%)',
      WebkitMaskImage: 'radial-gradient(ellipse 80% 50% at 50% 50%, #000 70%, transparent 110%)'
    },
    floatingBox1: {
      position: 'absolute',
      top: '5rem',
      left: '2.5rem',
      width: '4rem',
      height: '4rem',
      border: '2px solid rgba(249, 115, 22, 0.2)',
      borderRadius: '0.5rem',
      transform: 'rotate(12deg)',
      animation: 'float 6s ease-in-out infinite'
    },
    floatingBox2: {
      position: 'absolute',
      bottom: '8rem',
      right: '5rem',
      width: '3rem',
      height: '3rem',
      border: '2px solid rgba(59, 130, 246, 0.2)',
      borderRadius: '0.5rem',
      transform: 'rotate(-6deg)',
      animation: 'floatDelayed 8s ease-in-out infinite'
    },
    floatingBox3: {
      position: 'absolute',
      top: '33%',
      right: '25%',
      width: '2rem',
      height: '2rem',
      border: '2px solid rgba(16, 185, 129, 0.2)',
      borderRadius: '0.5rem',
      transform: 'rotate(45deg)',
      animation: 'floatSlow 10s ease-in-out infinite'
    },
    cardWrapper: {
      position: 'relative',
      width: '100%',
      maxWidth: '28rem',
      zIndex: 10
    },
    cardGlow: {
      position: 'absolute',
      inset: 0,
      background: 'linear-gradient(to right, rgba(249, 115, 22, 0.2), rgba(59, 130, 246, 0.2))',
      borderRadius: '1rem',
      filter: 'blur(40px)'
    },
    card: {
      position: 'relative',
      background: 'rgba(30, 41, 59, 0.9)',
      backdropFilter: 'blur(20px)',
      WebkitBackdropFilter: 'blur(20px)',
      borderRadius: '1rem',
      boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
      border: '1px solid rgba(51, 65, 85, 0.5)',
      padding: '2rem',
      transition: 'all 0.5s'
    },
    logoContainer: {
      textAlign: 'center',
      marginBottom: '2rem'
    },
    logoBox: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '4rem',
      height: '4rem',
      background: 'linear-gradient(to bottom right, #f97316, #ea580c)',
      borderRadius: '0.75rem',
      marginBottom: '1rem',
      transform: 'scale(1)',
      transition: 'transform 0.3s',
      cursor: 'pointer'
    },
    title: {
      fontSize: '1.875rem',
      fontWeight: 700,
      color: 'white',
      marginBottom: '0.5rem'
    },
    titleAccent: {
      color: '#f97316'
    },
    subtitle: {
      color: '#94a3b8',
      fontSize: '0.875rem'
    },
    formGroup: {
      marginBottom: '1.25rem'
    },
    label: {
      display: 'block',
      fontSize: '0.875rem',
      fontWeight: 500,
      color: '#cbd5e1',
      marginBottom: '0.5rem'
    },
    input: {
      width: '100%',
      padding: '0.75rem 1rem',
      background: 'rgba(15, 23, 42, 0.5)',
      border: '1px solid #334155',
      borderRadius: '0.5rem',
      color: 'white',
      fontSize: '1rem',
      outline: 'none',
      transition: 'all 0.3s',
      boxSizing: 'border-box'
    },
    inputFocused: {
      borderColor: '#f97316',
      boxShadow: '0 0 0 2px rgba(249, 115, 22, 0.2)'
    },
    passwordWrapper: {
      position: 'relative'
    },
    toggleButton: {
      position: 'absolute',
      right: '0.75rem',
      top: '50%',
      transform: 'translateY(-50%)',
      background: 'none',
      border: 'none',
      color: '#94a3b8',
      cursor: 'pointer',
      padding: '0.25rem',
      display: 'flex',
      alignItems: 'center',
      transition: 'color 0.3s'
    },
    rememberRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      fontSize: '0.875rem',
      marginBottom: '1.25rem'
    },
    checkboxLabel: {
      display: 'flex',
      alignItems: 'center',
      cursor: 'pointer',
      color: '#cbd5e1',
      transition: 'color 0.3s'
    },
    checkbox: {
      width: '1rem',
      height: '1rem',
      marginRight: '0.5rem',
      cursor: 'pointer',
      accentColor: '#f97316'
    },
    link: {
      color: '#f97316',
      textDecoration: 'none',
      transition: 'color 0.3s'
    },
    submitButton: {
      width: '100%',
      background: 'linear-gradient(to right, #f97316, #ea580c)',
      color: 'white',
      fontWeight: 600,
      padding: '0.75rem',
      borderRadius: '0.5rem',
      border: 'none',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.5rem',
      transition: 'all 0.3s',
      boxShadow: '0 10px 25px -5px rgba(249, 115, 22, 0.3)',
      fontSize: '1rem'
    },
    submitButtonDisabled: {
      opacity: 0.5,
      cursor: 'not-allowed'
    },
    footer: {
      marginTop: '1.5rem',
      paddingTop: '1.5rem',
      borderTop: '1px solid rgba(51, 65, 85, 0.5)',
      textAlign: 'center',
      fontSize: '0.875rem',
      color: '#94a3b8'
    },
    copyright: {
      textAlign: 'center',
      marginTop: '1.5rem',
      fontSize: '0.875rem',
      color: '#64748b'
    },
    spinner: {
      width: '1.25rem',
      height: '1.25rem',
      border: '2px solid rgba(255, 255, 255, 0.3)',
      borderTopColor: 'white',
      borderRadius: '50%',
      animation: 'spin 0.6s linear infinite'
    }
  };

  const PackageIcon = () => (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'white' }}>
      <path d="M16 16h6v5a1 1 0 0 1-1 1h-5v-6z"></path>
      <path d="M8 16H2v5a1 1 0 0 0 1 1h5v-6z"></path>
      <path d="M16 8h6V3a1 1 0 0 0-1-1h-5v6z"></path>
      <path d="M8 8H2V3a1 1 0 0 1 1-1h5v6z"></path>
      <rect x="8" y="8" width="8" height="8"></rect>
    </svg>
  );

  const EyeIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>
      <circle cx="12" cy="12" r="3"></circle>
    </svg>
  );

  const EyeOffIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path>
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"></path>
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"></path>
      <line x1="2" y1="2" x2="22" y2="22"></line>
    </svg>
  );

  const ArrowRightIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: 'transform 0.3s' }}>
      <line x1="5" y1="12" x2="19" y2="12"></line>
      <polyline points="12 5 19 12 12 19"></polyline>
    </svg>
  );

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap');
        
        @keyframes float {
          0%, 100% { transform: translateY(0px) rotate(12deg); }
          50% { transform: translateY(-20px) rotate(12deg); }
        }
        
        @keyframes floatDelayed {
          0%, 100% { transform: translateY(0px) rotate(-6deg); }
          50% { transform: translateY(-15px) rotate(-6deg); }
        }
        
        @keyframes floatSlow {
          0%, 100% { transform: translateY(0px) rotate(45deg); }
          50% { transform: translateY(-25px) rotate(45deg); }
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        input::placeholder {
          color: #64748b;
        }

        input:focus::placeholder {
          color: #475569;
        }
      `}</style>

      <div style={styles.container}>
        <div style={styles.backgroundGrid}></div>
        
        <div style={styles.floatingBox1}></div>
        <div style={styles.floatingBox2}></div>
        <div style={styles.floatingBox3}></div>

        <div style={styles.cardWrapper}>
          <div style={styles.cardGlow}></div>
          
          <div style={styles.card}>
            <div style={styles.logoContainer}>
              <div 
                style={styles.logoBox}
                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.1)'}
                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
              >
                <PackageIcon />
              </div>
              <h1 style={styles.title}>
                Cargo<span style={styles.titleAccent}>Mate</span>
              </h1>
              <p style={styles.subtitle}>Admin Portal</p>
            </div>

            <form onSubmit={handleSubmit}>
              <div style={styles.formGroup}>
                <label htmlFor="email" style={styles.label}>
                  Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="admin@gmail.com"
                  style={styles.input}
                  onFocus={(e) => Object.assign(e.target.style, styles.inputFocused)}
                  onBlur={(e) => {
                    e.target.style.borderColor = '#334155';
                    e.target.style.boxShadow = 'none';
                  }}
                />
              </div>

              <div style={styles.formGroup}>
                <label htmlFor="password" style={styles.label}>
                  Password
                </label>
                <div style={styles.passwordWrapper}>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="admin@123"
                    style={styles.input}
                    onFocus={(e) => Object.assign(e.target.style, styles.inputFocused)}
                    onBlur={(e) => {
                      e.target.style.borderColor = '#334155';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={styles.toggleButton}
                    onMouseEnter={(e) => e.currentTarget.style.color = '#cbd5e1'}
                    onMouseLeave={(e) => e.currentTarget.style.color = '#94a3b8'}
                  >
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </div>
              </div>

              <div style={styles.rememberRow}>
                <label 
                  style={styles.checkboxLabel}
                  onMouseEnter={(e) => e.currentTarget.style.color = 'white'}
                  onMouseLeave={(e) => e.currentTarget.style.color = '#cbd5e1'}
                >
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    style={styles.checkbox}
                  />
                  Remember me
                </label>
                <a 
                  href="#" 
                  style={styles.link}
                  onMouseEnter={(e) => e.currentTarget.style.color = '#fb923c'}
                  onMouseLeave={(e) => e.currentTarget.style.color = '#f97316'}
                >
                  Forgot password?
                </a>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                style={{
                  ...styles.submitButton,
                  ...(isLoading ? styles.submitButtonDisabled : {})
                }}
                onMouseEnter={(e) => {
                  if (!isLoading) {
                    e.currentTarget.style.background = 'linear-gradient(to right, #ea580c, #c2410c)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'linear-gradient(to right, #f97316, #ea580c)';
                }}
              >
                {isLoading ? (
                  <>
                    <div style={styles.spinner}></div>
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRightIcon />
                  </>
                )}
              </button>

              {errorMessage ? (
                <p style={{ marginTop: '0.75rem', color: '#f87171', fontSize: '0.875rem' }}>
                  {errorMessage}
                </p>
              ) : null}

              <p style={{ marginTop: '0.75rem', color: '#94a3b8', fontSize: '0.8rem' }}>
                Admin credentials: {PREDEFINED_ADMIN_EMAIL} / {PREDEFINED_ADMIN_PASSWORD}
              </p>
            </form>

            <div style={styles.footer}>
              <p>
                Need help? Contact{' '}
                <a 
                  href="#" 
                  style={styles.link}
                  onMouseEnter={(e) => e.currentTarget.style.color = '#fb923c'}
                  onMouseLeave={(e) => e.currentTarget.style.color = '#f97316'}
                >
                  support
                </a>
              </p>
            </div>
          </div>

          <div style={styles.copyright}>
            ©  CargoMate. All rights reserved.
          </div>
        </div>
      </div>
    </>
  );
}

export default CargoMateLogin;
