import { useEffect, useState } from "react";
import { fetchAdminRequests } from "../api/adminApi";

function useAdminRequests() {
  const [requests, setRequests] = useState([]);

  useEffect(() => {
    let mounted = true;
    fetchAdminRequests().then((data) => {
      if (mounted) setRequests(data?.requests || []);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return { requests };
}

export default useAdminRequests;
