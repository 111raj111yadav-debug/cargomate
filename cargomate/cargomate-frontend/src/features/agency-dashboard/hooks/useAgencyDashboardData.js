import { useEffect, useState } from "react";
import { fetchRequests } from "../api/agencyApi";

function useAgencyDashboardData() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const data = await fetchRequests();
        if (mounted) setRequests(data?.requests || []);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  return { loading, requests };
}

export default useAgencyDashboardData;
