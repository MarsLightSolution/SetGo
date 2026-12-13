import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { checkSession, clearSession, hasSavedSession } from '../utils/authFetch';

// Login / register: a logged-in user is sent home. With nothing saved there is no session to check.
const PublicRoute = ({ children }) => {
  const [status, setStatus] = useState(() => (hasSavedSession() ? null : 'expired'));

  useEffect(() => {
    if (status !== null) return undefined;
    let active = true;
    checkSession().then((result) => {
      if (!active) return;
      if (result === 'expired') clearSession();
      setStatus(result);
    });
    return () => {
      active = false;
    };
  }, [status]);

  if (status === null) {
    return <div>Loading...</div>;
  }

  return status === 'valid' ? <Navigate to="/" replace /> : children;
};

export default PublicRoute;
