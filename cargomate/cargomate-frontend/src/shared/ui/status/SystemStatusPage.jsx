import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../config/runtime";
import "./SystemStatusPage.css";

const PAGE_COPY = {
  offline: {
    eyebrow: "Offline Mode",
    code: "404",
    title: "Oops!",
    description:
      "CargoMate could not connect to the internet. Check your Wi-Fi or mobile data and try again.",
    detailLabel: "Connection",
    detailValue: "No internet access detected",
    primaryAction: "Try Again",
    secondaryAction: "Go Home",
  },
  "server-unavailable": {
    eyebrow: "Server Unavailable",
    code: "503",
    title: "Server is not ready",
    description:
      "The frontend is running, but the CargoMate backend is not reachable yet. Start the server and retry.",
    detailLabel: "Backend",
    detailValue: API_BASE_URL,
    primaryAction: "Retry Connection",
    secondaryAction: "Go Home",
  },
  "not-found": {
    eyebrow: "Page Not Found",
    code: "404",
    title: "Oops!",
    description:
      "We could not find the page you were looking for. The link may be broken or the page may have moved.",
    detailLabel: "Requested path",
    detailValue: "",
    primaryAction: "Go Home",
    secondaryAction: "Go Back",
  },
};

function SystemStatusPage({
  variant = "not-found",
  detailValue = "",
  onPrimaryAction,
  onSecondaryAction,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const copy = PAGE_COPY[variant] || PAGE_COPY["not-found"];

  const resolvedDetail = useMemo(() => {
    if (detailValue) return detailValue;
    if (variant === "not-found") {
      return location.pathname || copy.detailValue || "";
    }
    return copy.detailValue || "";
  }, [copy.detailValue, detailValue, location.pathname, variant]);

  const handlePrimaryAction = () => {
    if (typeof onPrimaryAction === "function") {
      onPrimaryAction();
      return;
    }

    if (variant === "not-found") {
      navigate("/", { replace: true });
      return;
    }

    window.location.reload();
  };

  const handleSecondaryAction = () => {
    if (typeof onSecondaryAction === "function") {
      onSecondaryAction();
      return;
    }

    if (variant === "not-found") {
      navigate(-1);
      return;
    }

    navigate("/", { replace: true });
  };

  return (
    <main className="system-status-page">
      <div className="system-status-card">
        <div className="system-status-illustration" aria-hidden="true">
          <div className="system-status-monitor">
            <div className="system-status-monitor-screen">
              <span className="system-status-screen-glow system-status-screen-glow-a" />
              <span className="system-status-screen-glow system-status-screen-glow-b" />
              <div className="system-status-color-bars">
                <span className="bar bar-cyan" />
                <span className="bar bar-lime" />
                <span className="bar bar-yellow" />
                <span className="bar bar-orange" />
                <span className="bar bar-violet" />
              </div>
              <div className="system-status-screen-code">
                <span>{copy.code.slice(0, 1)}</span>
                <span>{copy.code.slice(1, 2) || "0"}</span>
                <span>{copy.code.slice(2, 3) || "4"}</span>
              </div>
            </div>
            <div className="system-status-monitor-shadow" />
          </div>
        </div>

        <section className="system-status-content">
          <p className="system-status-eyebrow">{copy.eyebrow}</p>
          <h1>{copy.title}</h1>
          <p className="system-status-description">{copy.description}</p>

          {resolvedDetail ? (
            <div className="system-status-detail">
              <span>{copy.detailLabel}</span>
              <strong>{resolvedDetail}</strong>
            </div>
          ) : null}

          <div className="system-status-actions">
            <button
              type="button"
              className="system-status-button system-status-button-primary"
              onClick={handlePrimaryAction}
            >
              {copy.primaryAction}
            </button>
            <button
              type="button"
              className="system-status-button system-status-button-secondary"
              onClick={handleSecondaryAction}
            >
              {copy.secondaryAction}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

export default SystemStatusPage;
