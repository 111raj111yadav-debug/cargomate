import { API_ORIGIN } from "../shared/config/runtime";

export const getApiErrorMessage = (error, fallbackMessage) => {
  const detail = error?.response?.data?.detail || error?.response?.data?.message;
  if (typeof detail === "string" && detail.trim()) {
    return detail.trim();
  }

  if (error?.code === "ECONNABORTED") {
    return "The server took too long to respond. Please try again.";
  }

  if (!error?.response) {
    return `Unable to reach the server at ${API_ORIGIN}. Make sure the backend is running and refresh the page.`;
  }

  return fallbackMessage;
};

export default getApiErrorMessage;
