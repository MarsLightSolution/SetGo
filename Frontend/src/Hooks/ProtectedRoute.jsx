import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { checkSession, clearSession } from '../utils/authFetch';

// Sends the access token (renewed from the refresh cookie when it has expired), the same way the
// rest of the app talks to the API. A dead session is cleared so the header stops showing the user.
const ProtectedRoute = ({ children }) => {
  const location = useLocation();
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let active = true;
    checkSession().then((result) => {
      if (!active) return;
      if (result === 'expired') clearSession();
      setStatus(result);
    });
    return () => {
      active = false;
    };
  }, []);

  if (status === null) {
    return <div>Loading...</div>;
  }

  if (status === 'valid') return children;

  return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
};

export default ProtectedRoute;
