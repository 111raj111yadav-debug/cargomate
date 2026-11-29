import React, { useState } from 'react';
import './Landing.css';
import { useNavigate } from "react-router-dom";


const CargoMate = () => {
  const defaultConfig = {
    background_color: "#ffffff",
    surface_color: "#f8fafc",
    text_color: "#1e293b",
    primary_action_color: "#f97316",
    secondary_action_color: "#64748b",
    font_family: "Inter",
    font_size: 16,
    main_headline: "Transport Made Simple",
    sub_headline: "Connect transport agencies with cargo owners seamlessly across India",
    cta_driver: "Join as Agency",
    cta_customer: "Ship Your Cargo",
    feature_1_title: "Real-Time Tracking",
    feature_1_desc: "Track your cargo in real-time with live GPS updates and notifications",
    feature_2_title: "Verified Drivers",
    feature_2_desc: "All drivers are thoroughly verified and background checked for safety",
    feature_3_title: "Best Prices",
    feature_3_desc: "Competitive and transparent pricing with no hidden charges",
    footer_text: "© 2026 CargoMate. All rights reserved."
  };

  const [config] = useState({ ...defaultConfig });
  const navigate = useNavigate();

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
      animation: slideInRight 0.3s ease;
      z-index: 2000;
    `;
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'slideInRight 0.3s ease reverse';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  };

  const handleDriverSignup = () => {
  navigate("/register");
};

const handleCustomerSignup = () => {
  navigate("/register");
};

const handleLogin = () => {
  navigate("/login");
};


  const handleContact = (e) => {
    e.preventDefault();
    showToast("Contact form would open here", "info");
  };

  const handleHelp = (e) => {
    e.preventDefault();
    showToast("Help documentation would open here", "info");
  };

  return (
    <div 
      id="cargomate-app"
      className="cargomate-app-container"
      style={{
        backgroundColor: backgroundColor,
        fontFamily: `${customFont}, system-ui, -apple-system, sans-serif`,
        color: textColor
      }}
    >
      {/* Navigation */}
      <nav 
        className="cargomate-navbar"
        style={{ backgroundColor: backgroundColor }}
      >
        <div className="cargomate-nav-content">
          <div className="cargomate-nav-brand">
            <div style={{ fontSize: `${baseSize * 2}px` }}>🚚</div>
            <h1 className="cargomate-brand-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>CargoMate</h1>
          </div>
          
          <div className="cargomate-nav-links">
            <a href="#features" className="cargomate-nav-link" style={{ fontSize: `${baseSize}px`, color: textColor }}>Features</a>
            <a href="#how-it-works" className="cargomate-nav-link" style={{ fontSize: `${baseSize}px`, color: textColor }}>How It Works</a>
            <a href="#about" className="cargomate-nav-link" style={{ fontSize: `${baseSize}px`, color: textColor }}>About</a>
            <button 
              onClick={handleLogin}
              className="cargomate-login-btn"
              style={{ 
                borderColor: primaryColor, 
                color: primaryColor,
                fontSize: `${baseSize}px`
              }}
            >
              Login
            </button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="cargomate-hero-gradient">
        {/* Floating Shapes */}
        <div className="cargomate-floating-shape cargomate-shape-1" style={{ fontSize: `${baseSize * 6}px` }}>🚛</div>
        <div className="cargomate-floating-shape cargomate-shape-2" style={{ fontSize: `${baseSize * 5}px` }}>📦</div>
        <div className="cargomate-floating-shape cargomate-shape-3" style={{ fontSize: `${baseSize * 3}px` }}>🌍</div>
        
        <div className="cargomate-hero-content">
          <div className="cargomate-animate-in" style={{ animationDelay: '0.1s' }}>
            <h2 className="cargomate-hero-title" style={{ fontSize: `${baseSize * 3.5}px` }}>
              {config.main_headline || defaultConfig.main_headline}
            </h2>
            <p className="cargomate-hero-subtitle" style={{ fontSize: `${baseSize * 1.25}px` }}>
              {config.sub_headline || defaultConfig.sub_headline}
            </p>
          </div>
          
          <div className="cargomate-hero-buttons cargomate-animate-in" style={{ animationDelay: '0.3s' }}>
            <button 
              onClick={handleDriverSignup}
              className="cargomate-btn-primary"
              style={{ 
                backgroundColor: backgroundColor, 
                color: primaryColor,
                fontSize: `${baseSize * 1.125}px`
              }}
            >
              <span style={{ fontSize: `${baseSize * 1.5}px` }}>🚚</span>
              {config.cta_driver || defaultConfig.cta_driver}
            </button>
            
            <button 
              onClick={handleCustomerSignup}
              className="cargomate-btn-secondary"
              style={{ fontSize: `${baseSize * 1.125}px` }}
            >
              <span style={{ fontSize: `${baseSize * 1.5}px` }}>📦</span>
              {config.cta_customer || defaultConfig.cta_customer}
            </button>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section className="cargomate-stats-section" style={{ backgroundColor: surfaceColor }}>
        <div className="cargomate-stats-container">
          <div className="cargomate-stats-grid">
            <div>
              <div className="cargomate-stats-counter" style={{ fontSize: `${baseSize * 3}px`, color: primaryColor }}>50,000+</div>
              <div style={{ fontSize: `${baseSize * 1.125}px`, color: secondaryColor }}>Active Agencies</div>
            </div>
            <div>
              <div className="cargomate-stats-counter" style={{ fontSize: `${baseSize * 3}px`, color: primaryColor }}>100,000+</div>
              <div style={{ fontSize: `${baseSize * 1.125}px`, color: secondaryColor }}>Successful Deliveries</div>
            </div>
            <div>
              <div className="cargomate-stats-counter" style={{ fontSize: `${baseSize * 3}px`, color: primaryColor }}>500+</div>
              <div style={{ fontSize: `${baseSize * 1.125}px`, color: secondaryColor }}>Cities Covered</div>
            </div>
            <div>
              <div className="cargomate-stats-counter" style={{ fontSize: `${baseSize * 3}px`, color: primaryColor }}>4.8★</div>
              <div style={{ fontSize: `${baseSize * 1.125}px`, color: secondaryColor }}>Average Rating</div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="cargomate-features-section" style={{ backgroundColor: backgroundColor }}>
        <div className="cargomate-section-container">
          <div className="cargomate-section-header">
            <h3 className="cargomate-section-title" style={{ fontSize: `${baseSize * 2.5}px`, color: textColor }}>Why Choose CargoMate?</h3>
            <p className="cargomate-section-subtitle" style={{ fontSize: `${baseSize * 1.125}px`, color: secondaryColor }}>Trusted by thousands of agencies and businesses across India</p>
          </div>
          
          <div className="cargomate-features-grid">
            <div className="cargomate-card-hover cargomate-feature-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-feature-icon" style={{ fontSize: `${baseSize * 4}px` }}>📍</div>
              <h4 className="cargomate-feature-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>{config.feature_1_title || defaultConfig.feature_1_title}</h4>
              <p className="cargomate-feature-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>{config.feature_1_desc || defaultConfig.feature_1_desc}</p>
            </div>
            
            <div className="cargomate-card-hover cargomate-feature-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-feature-icon" style={{ fontSize: `${baseSize * 4}px` }}>✅</div>
              <h4 className="cargomate-feature-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>{config.feature_2_title || defaultConfig.feature_2_title}</h4>
              <p className="cargomate-feature-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>{config.feature_2_desc || defaultConfig.feature_2_desc}</p>
            </div>
            
            <div className="cargomate-card-hover cargomate-feature-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-feature-icon" style={{ fontSize: `${baseSize * 4}px` }}>💰</div>
              <h4 className="cargomate-feature-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>{config.feature_3_title || defaultConfig.feature_3_title}</h4>
              <p className="cargomate-feature-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>{config.feature_3_desc || defaultConfig.feature_3_desc}</p>
            </div>
            
            <div className="cargomate-card-hover cargomate-feature-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-feature-icon" style={{ fontSize: `${baseSize * 4}px` }}>🔒</div>
              <h4 className="cargomate-feature-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>Secure Payments</h4>
              <p className="cargomate-feature-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>Safe and secure payment gateway with multiple payment options</p>
            </div>
            
            <div className="cargomate-card-hover cargomate-feature-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-feature-icon" style={{ fontSize: `${baseSize * 4}px` }}>💬</div>
              <h4 className="cargomate-feature-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>24/7 Support</h4>
              <p className="cargomate-feature-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>Round-the-clock customer support for all your queries and issues</p>
            </div>
            
            <div className="cargomate-card-hover cargomate-feature-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-feature-icon" style={{ fontSize: `${baseSize * 4}px` }}>📱</div>
              <h4 className="cargomate-feature-title" style={{ fontSize: `${baseSize * 1.5}px`, color: textColor }}>Mobile App</h4>
              <p className="cargomate-feature-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>Manage everything on the go with our easy-to-use mobile application</p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="cargomate-how-it-works-section" style={{ backgroundColor: surfaceColor }}>
        <div className="cargomate-section-container">
          <div className="cargomate-section-header">
            <h3 className="cargomate-section-title" style={{ fontSize: `${baseSize * 2.5}px`, color: textColor }}>How It Works</h3>
            <p className="cargomate-section-subtitle" style={{ fontSize: `${baseSize * 1.125}px`, color: secondaryColor }}>Simple steps to get started</p>
          </div>
          
          <div className="cargomate-steps-grid">
            <div className="cargomate-step-item">
              <div className="cargomate-step-number" style={{ background: `linear-gradient(135deg, ${primaryColor}, #dc2626)`, fontSize: `${baseSize * 2}px` }}>1</div>
              <h4 className="cargomate-step-title" style={{ fontSize: `${baseSize * 1.25}px`, color: textColor }}>Register & Verify</h4>
              <p className="cargomate-step-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>Sign up and complete your agency verification process</p>
            </div>
            
            <div className="cargomate-step-item">
              <div className="cargomate-step-number" style={{ background: `linear-gradient(135deg, ${primaryColor}, #dc2626)`, fontSize: `${baseSize * 2}px` }}>2</div>
              <h4 className="cargomate-step-title" style={{ fontSize: `${baseSize * 1.25}px`, color: textColor }}>Post Your Schedule</h4>
              <p className="cargomate-step-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>Add your vehicle details and transport availability</p>
            </div>
            
            <div className="cargomate-step-item">
              <div className="cargomate-step-number" style={{ background: `linear-gradient(135deg, ${primaryColor}, #dc2626)`, fontSize: `${baseSize * 2}px` }}>3</div>
              <h4 className="cargomate-step-title" style={{ fontSize: `${baseSize * 1.25}px`, color: textColor }}>Accept Bookings</h4>
              <p className="cargomate-step-desc" style={{ fontSize: `${baseSize}px`, color: secondaryColor }}>Receive booking requests and start earning</p>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials Section */}
      <section className="cargomate-testimonials-section" style={{ backgroundColor: backgroundColor }}>
        <div className="cargomate-section-container">
          <div className="cargomate-section-header">
            <h3 className="cargomate-section-title" style={{ fontSize: `${baseSize * 2.5}px`, color: textColor }}>What Our Users Say</h3>
            <p className="cargomate-section-subtitle" style={{ fontSize: `${baseSize * 1.125}px`, color: secondaryColor }}>Trusted by thousands across India</p>
          </div>
          
          <div className="cargomate-testimonials-grid">
            <div className="cargomate-card-hover cargomate-testimonial-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-rating" style={{ fontSize: `${baseSize * 2}px` }}>⭐⭐⭐⭐⭐</div>
              <p className="cargomate-testimonial-text" style={{ fontSize: `${baseSize}px`, color: textColor }}>"CargoMate has transformed my business. I can now easily find reliable drivers for all my shipments. Highly recommended!"</p>
              <div className="cargomate-testimonial-author">
                <div className="cargomate-author-avatar cargomate-avatar-purple">R</div>
                <div>
                  <div className="cargomate-author-name" style={{ fontSize: `${baseSize}px`, color: textColor }}>Rajesh Kumar</div>
                  <div className="cargomate-author-title" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>Business Owner, Mumbai</div>
                </div>
              </div>
            </div>
            
            <div className="cargomate-card-hover cargomate-testimonial-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-rating" style={{ fontSize: `${baseSize * 2}px` }}>⭐⭐⭐⭐⭐</div>
              <p className="cargomate-testimonial-text" style={{ fontSize: `${baseSize}px`, color: textColor }}>"As a driver, this platform has helped me find consistent work. The payment system is transparent and reliable."</p>
              <div className="cargomate-testimonial-author">
                <div className="cargomate-author-avatar cargomate-avatar-orange">S</div>
                <div>
                  <div className="cargomate-author-name" style={{ fontSize: `${baseSize}px`, color: textColor }}>Suresh Patil</div>
                  <div className="cargomate-author-title" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>Truck Driver, Pune</div>
                </div>
              </div>
            </div>
            
            <div className="cargomate-card-hover cargomate-testimonial-card" style={{ backgroundColor: surfaceColor }}>
              <div className="cargomate-rating" style={{ fontSize: `${baseSize * 2}px` }}>⭐⭐⭐⭐⭐</div>
              <p className="cargomate-testimonial-text" style={{ fontSize: `${baseSize}px`, color: textColor }}>"Excellent service! Real-time tracking gives me peace of mind. Customer support is always there when I need help."</p>
              <div className="cargomate-testimonial-author">
                <div className="cargomate-author-avatar cargomate-avatar-green">P</div>
                <div>
                  <div className="cargomate-author-name" style={{ fontSize: `${baseSize}px`, color: textColor }}>Priya Sharma</div>
                  <div className="cargomate-author-title" style={{ fontSize: `${baseSize * 0.875}px`, color: secondaryColor }}>Logistics Manager, Delhi</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="cargomate-cta-section" style={{ background: `linear-gradient(135deg, ${primaryColor}, #dc2626)` }}>
        <div className="cargomate-cta-content">
          <h3 className="cargomate-cta-title" style={{ fontSize: `${baseSize * 2.5}px` }}>Ready to Get Started?</h3>
          <p className="cargomate-cta-subtitle" style={{ fontSize: `${baseSize * 1.25}px` }}>Join thousands of agencies and businesses already using CargoMate</p>
          
          <div className="cargomate-cta-buttons">
            <button 
              onClick={handleDriverSignup}
              className="cargomate-btn-primary"
              style={{ 
                backgroundColor: 'white', 
                color: primaryColor,
                fontSize: `${baseSize * 1.125}px`
              }}
            >
              {config.cta_driver || defaultConfig.cta_driver}
            </button>
            
            <button 
              onClick={handleCustomerSignup}
              className="cargomate-btn-secondary cargomate-cta-secondary"
              style={{ fontSize: `${baseSize * 1.125}px` }}
            >
              {config.cta_customer || defaultConfig.cta_customer}
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="about" className="cargomate-footer" style={{ backgroundColor: textColor }}>
        <div className="cargomate-footer-content">
          <div className="cargomate-footer-grid">
            <div>
              <div className="cargomate-footer-brand">
                <div style={{ fontSize: `${baseSize * 2}px` }}>🚚</div>
                <h4 className="cargomate-footer-brand-title" style={{ fontSize: `${baseSize * 1.5}px` }}>CargoMate</h4>
              </div>
              <p className="cargomate-footer-desc" style={{ fontSize: `${baseSize}px` }}>Connecting transport agencies and cargo owners across India for seamless transport solutions.</p>
            </div>
            
            <div>
              <h5 className="cargomate-footer-heading" style={{ fontSize: `${baseSize * 1.125}px` }}>Quick Links</h5>
              <div className="cargomate-footer-links">
                <a href="#features" className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Features</a>
                <a href="#how-it-works" className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>How It Works</a>
                <a href="#about" className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>About Us</a>
                <a href="#" onClick={handleContact} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Contact</a>
              </div>
            </div>
            
            <div>
              <h5 className="cargomate-footer-heading" style={{ fontSize: `${baseSize * 1.125}px` }}>For Agencies</h5>
              <div className="cargomate-footer-links">
                <a href="#" onClick={handleDriverSignup} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Register as Agency</a>
                <a href="#" onClick={handleHelp} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Agency Guidelines</a>
                <a href="#" onClick={handleHelp} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Earnings</a>
                <a href="#" onClick={handleHelp} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Support</a>
              </div>
            </div>
            
            <div>
              <h5 className="cargomate-footer-heading" style={{ fontSize: `${baseSize * 1.125}px` }}>For Customers</h5>
              <div className="cargomate-footer-links">
                <a href="#" onClick={handleCustomerSignup} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Ship Your Cargo</a>
                <a href="#" onClick={handleHelp} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Pricing</a>
                <a href="#" onClick={handleHelp} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Track Shipment</a>
                <a href="#" onClick={handleHelp} className="cargomate-footer-link" style={{ fontSize: `${baseSize}px` }}>Help Center</a>
              </div>
            </div>
          </div>
          
          <div className="cargomate-footer-bottom">
            <p className="cargomate-footer-copyright" style={{ fontSize: `${baseSize * 0.875}px` }}>{config.footer_text || defaultConfig.footer_text}</p>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default CargoMate;
