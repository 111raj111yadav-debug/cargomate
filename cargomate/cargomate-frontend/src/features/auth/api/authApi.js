import api from "../../../shared/api/client";

export const registerUser = (payload) => api.post("/auth/register", payload).then((res) => res.data);
export const loginUser = (payload) => api.post("/auth/login", payload).then((res) => res.data);
export const loginAdmin = (payload) => api.post("/admin/login", payload).then((res) => res.data);
