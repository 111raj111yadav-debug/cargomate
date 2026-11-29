import { useEffect, useState } from "react";
import { fetchUsers } from "../api/adminApi";

function useAdminUsers() {
  const [users, setUsers] = useState([]);

  useEffect(() => {
    let mounted = true;
    fetchUsers().then((data) => {
      if (mounted) setUsers(data?.users || []);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return { users };
}

export default useAdminUsers;
