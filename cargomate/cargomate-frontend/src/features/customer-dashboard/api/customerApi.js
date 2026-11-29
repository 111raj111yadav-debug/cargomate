import api from "../../../shared/api/client";

export const fetchTransports = (params = {}) => api.get("/customer/transports", { params }).then((res) => res.data);
export const fetchBookings = () => api.get("/customer/bookings").then((res) => res.data);
export const createBooking = (payload) => api.post("/customer/bookings", payload).then((res) => res.data);
export const deleteBooking = (bookingId) => api.delete(`/customer/bookings/${bookingId}`).then((res) => res.data);
