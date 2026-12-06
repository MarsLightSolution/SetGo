import React, { useEffect, useState } from 'react';
import { t } from 'i18next';
import { Navigate } from 'react-router-dom';
import axiosInstance from './axiosInstance';

const ProtectedRoute = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(null);
  const [loading, setLoading] = useState(true); // Optional: separate loading state

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await axiosInstance.get('/protected');
        if (response.status === 200) {
          setIsAuthenticated(true);
        } else {
          setIsAuthenticated(false);
        }
      } catch (error) {
        console.log(error);
        setIsAuthenticated(false);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  if (loading) {
    return <div>{t('common.loading')}</div>; // You can replace with spinner component if needed
  }

  return isAuthenticated ? children : <Navigate to="/login" replace />;
};

export default ProtectedRoute;