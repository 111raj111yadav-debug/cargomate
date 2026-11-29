import api from "../../../shared/api/client";

export const fetchRequests = () => api.get("/agency/requests").then((res) => res.data);
export const fetchBookings = () => api.get("/agency/bookings").then((res) => res.data);
export const acceptRequest = (bookingId) => api.post(`/agency/requests/${bookingId}/accept`).then((res) => res.data);
