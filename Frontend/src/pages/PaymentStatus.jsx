import React, { useEffect, useState } from "react";
import { t } from 'i18next';
import { useTranslation } from 'react-i18next';
import { io } from "socket.io-client";

const PaymentStatus = () => {
  useTranslation(); // redraw in the new language when it changes
  const [status, setStatus] = useState("PENDING");
  const [price, setPrice] = useState(0); // Set appropriately or pass as prop
  const orderId = new URLSearchParams(window.location.search).get('orderId');

  useEffect(() => {
    if (!orderId) return;

    const socket = io(`${import.meta.env.VITE_SERVER}`, { withCredentials: true });
    socket.emit("subscribePayment", orderId);

    socket.on("paymentUpdate", (data) => {
      if (data.status === "PAID" && data.orderId === orderId) {
        setStatus("SUCCESS");
        // Run any post-success callbacks here
        setTimeout(() => {
          socket.disconnect();
        }, 1800);
      }
    });

    return () => {
      socket.off("paymentUpdate");
      socket.disconnect();
    };
  }, [orderId]);

  // Render UI based on status
  return (
    <div>
      {status === "SUCCESS"
        ? t('paymentStatus.success')
        : status === "PENDING"
        ? t('paymentStatus.waiting')
        : t('paymentStatus.failed')}
    </div>
  );
};

export default PaymentStatus;
