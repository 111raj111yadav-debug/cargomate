import api from "../../../shared/api/client";

export const fetchOverview = () => api.get("/admin/dashboard/overview").then((res) => res.data);
export const fetchUsers = () => api.get("/admin/users").then((res) => res.data);
export const fetchAdminRequests = () => api.get("/admin/transport-requests").then((res) => res.data);
