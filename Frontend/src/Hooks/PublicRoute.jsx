import React, { useEffect, useState } from 'react';
import { t } from 'i18next';
import { Navigate } from 'react-router-dom';
import axiosInstance from './axiosInstance';

const PublicRoute = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(null);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await axiosInstance.get('/protected'); // Endpoint to verify token
        if (response.status === 200) {
          setIsAuthenticated(true);
        }
      } catch (error) {
        console.log(error);
        setIsAuthenticated(false);
      }
    };

    checkAuth();
  }, []);

  if (isAuthenticated === null) {
    return <div>{t('common.loading')}</div>; // Show a loader while checking
  }

  return isAuthenticated ? <Navigate to="/" /> : children;
};

export default PublicRoute;
