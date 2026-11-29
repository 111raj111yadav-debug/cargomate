import { useEffect, useState } from "react";
import { fetchBookings } from "../api/customerApi";

function useCustomerDashboardData() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const data = await fetchBookings();
        if (mounted) setBookings(data?.bookings || []);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  return { bookings, loading };
}

export default useCustomerDashboardData;
