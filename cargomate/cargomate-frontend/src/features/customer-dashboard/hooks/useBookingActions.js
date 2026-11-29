import { createBooking, deleteBooking } from "../api/customerApi";

export const bookTransport = (payload) => createBooking(payload);
export const removeBooking = (bookingId) => deleteBooking(bookingId);
