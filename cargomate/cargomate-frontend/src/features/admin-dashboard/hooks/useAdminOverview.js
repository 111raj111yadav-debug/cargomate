import { useEffect, useState } from "react";
import { fetchOverview } from "../api/adminApi";

function useAdminOverview() {
  const [overview, setOverview] = useState(null);

  useEffect(() => {
    let mounted = true;
    fetchOverview().then((data) => {
      if (mounted) setOverview(data);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return { overview };
}

export default useAdminOverview;
