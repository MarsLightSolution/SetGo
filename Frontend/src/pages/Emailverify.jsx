import React, { useEffect, useState } from 'react';
import { t } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useNavigate } from 'react-router-dom';
import axios from 'axios';

function EmailVerify() {
  useTranslation(); // redraw in the new language when it changes
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [message, setMessage] = useState(t('smsVerify.verifying'));

  useEffect(() => {
    const verifyEmail = async () => {
      const token = searchParams.get('token');

      if (!token) {
        setMessage(t('emailVerify.invalidLink'));
        return;
      }

      try {
        const res = await axios.post(`${import.meta.env.VITE_SERVER}/verifyemail`, { token });
        if (res.status === 200 || res.status === 201) {
          navigate("/postcard1");
        } else {
          setMessage(t('emailVerify.failed'));
        }
      } catch (err) {
        setMessage(t('emailVerify.expired'));
        console.error("Verification error:", err);
      }
    };

    verifyEmail();
  }, [searchParams, navigate]);

  return (
    <div>
      <h2>{message}</h2>
    </div>
  );
}

export default EmailVerify;