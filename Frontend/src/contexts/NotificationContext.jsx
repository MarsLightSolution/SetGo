import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';
import { chatNotifications } from '../Notification/notification';

import { socketAuth, reconnectAfterTokenRefresh } from '../utils/serverAuth';
import i18n from 'i18next';
import { authFetch } from '../utils/authFetch';
const NotificationContext = createContext();

// Notifications saved on the server (GET /api/notifications) have Mongo ids; socket-only ones don't.
const isSavedId = (id) => /^[0-9a-f]{24}$/i.test(String(id || ''));
const orderIdOf = (n) => String(n.orderId || n.metadata?.orderId || '');
const close = (a, b) => Math.abs(new Date(a.timestamp) - new Date(b.timestamp)) < 2 * 60 * 1000;

const fromServer = (doc) => ({
  id: String(doc._id),
  type: doc.type,
  title: doc.title,
  message: doc.message,
  timestamp: doc.createdAt,
  isRead: Boolean(doc.isRead),
  metadata: doc.metadata || {},
  orderId: doc.metadata?.orderId,
  saved: true,
});

// Tells the server the site language, so order notifications are written in it (v2 servers).
const syncLanguage = (lang) => {
  const code = String(lang || '').slice(0, 2);
  if (!['en', 'az', 'ru'].includes(code) || !localStorage.getItem('accessToken')) return;
  authFetch('/api/v2/profile/language', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: code }),
  }).catch(() => {});
};

// Best-effort server call for a saved notification (read / delete).
const serverCall = (path, method) => {
  if (!localStorage.getItem('accessToken')) return;
  authFetch(path, { method }).catch(() => {});
};

export const useNotificationContext = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotificationContext must be used within a NotificationProvider');
  }
  return context;
};

export const NotificationProvider = ({ children }) => {
  const [notifications, setNotifications] = useState([]);
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  // Initialize Socket.IO connection
  useEffect(() => {
    const userId = localStorage.getItem('userId');
    const userEmail = localStorage.getItem('userEmail');
    
    if (userId || userEmail) {
      const socketInstance = io(`${import.meta.env.VITE_SERVER}`, {
        withCredentials: true,
        auth: socketAuth, // the server rejects sockets without a valid login token
        transports: ['websocket', 'polling']
      });
      reconnectAfterTokenRefresh(socketInstance);

      socketInstance.on('connect', () => {
        console.log('Connected to notification server');
        setIsConnected(true);

        // Join user's personal notification room (prefer MongoDB userId so it
        // matches what order/concern/chat controllers emit to)
        socketInstance.emit('v2:join-user'); // server joins this login's own room
        // Notifications saved while this user was away (orders, ...).
        loadSaved();
      });

      // Saved order notifications (v2 servers): already stored on the server.
      socketInstance.on('v2:notification', (data) => {
        addNotification({ ...data, id: String(data.id), metadata: { orderId: data.orderId, event: data.event }, saved: true });
        if (chatNotifications.isEnabled()) {
          chatNotifications.showBrowserNotification(data.title, {
            body: data.message,
            icon: '/favicon.ico',
            onClick: () => {
              if (data.orderId) window.location.assign(`/order/${data.orderId}`);
            },
          });
        }
        chatNotifications.playNotificationSound();
      });

      socketInstance.on('disconnect', () => {
        console.log('Disconnected from notification server');
        setIsConnected(false);
      });

      // Listen for notifications
      socketInstance.on('notification', (notificationData) => {
        console.log('Received notification:', notificationData);
        const notificationWithId = {
          ...notificationData,
          id: notificationData.id || `socket_${Date.now()}_${Math.random()}`
        };
        addNotification(notificationWithId);
        
        // Show browser notification
        if (chatNotifications.isEnabled()) {
          chatNotifications.showBrowserNotification(
            notificationData.title,
            {
              body: notificationData.message,
              icon: '/favicon.ico',
              onClick: () => {
                handleNotificationClick(notificationData);
              }
            }
          );
        }
        
        // Play notification sound
        chatNotifications.playNotificationSound();
      });

      // Listen for new messages (if not already handled by chat)
      socketInstance.on('new-message', (messageData) => {
        const notification = {
          id: `msg_${Date.now()}`,
          type: 'message',
          title: `New message from ${messageData.senderName || 'Unknown'}`,
          message: messageData.message.content || messageData.message,
          timestamp: Date.now(),
          isRead: false,
          conversationId: messageData.conversationId,
          senderId: messageData.senderId
        };
        
        // Only show notification if user is not currently in the chat
        const currentPath = window.location.pathname;
        if (!currentPath.includes('/chat')) {
          addNotification(notification);
          
          if (chatNotifications.isEnabled()) {
            chatNotifications.showMessageNotification(
              messageData.senderName || 'Unknown',
              messageData.message.content || messageData.message,
              'text',
              messageData.conversationId
            );
          }
        }
      });

      // Listen for product-related notifications
      socketInstance.on('product-notification', (data) => {
        const notification = {
          id: `product_${Date.now()}`,
          type: 'product',
          title: data.title,
          message: data.message,
          timestamp: Date.now(),
          isRead: false,
          productId: data.productId,
          userId: data.userId
        };
        
        addNotification(notification);
      });

      // Listen for like notifications
      socketInstance.on('like-notification', (data) => {
        const notification = {
          id: `like_${Date.now()}`,
          type: 'like',
          title: `${data.userName} liked your item`,
          message: data.productTitle,
          timestamp: Date.now(),
          isRead: false,
          productId: data.productId,
          userId: data.userId
        };
        
        addNotification(notification);
      });

      // Listen for system notifications
      socketInstance.on('system-notification', (data) => {
        const notification = {
          id: `system_${Date.now()}`,
          type: 'system',
          title: data.title,
          message: data.message,
          timestamp: Date.now(),
          isRead: false
        };
        
        addNotification(notification);
      });

      setSocket(socketInstance);

      return () => {
        socketInstance.disconnect();
      };
    }
  }, []);

  // Load saved notifications from localStorage on mount
  useEffect(() => {
    const savedNotifications = localStorage.getItem('notifications');
    if (savedNotifications) {
      try {
        const parsed = JSON.parse(savedNotifications);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setNotifications(parsed);
          console.log('Loaded', parsed.length, 'notifications from localStorage');
        }
      } catch (error) {
        console.error('Error parsing saved notifications:', error);
      }
    }
    setIsInitialized(true);
  }, []);

  // Save notifications to localStorage whenever they change (but avoid overwriting on mount)
  useEffect(() => {
    if (isInitialized && notifications.length >= 0) {
      localStorage.setItem('notifications', JSON.stringify(notifications));
      console.log('Saved', notifications.length, 'notifications to localStorage');
    }
  }, [notifications, isInitialized]);

  const addNotification = useCallback((notification) => {
    setNotifications(prev => {
      // Avoid duplicates
      const exists = prev.some(n => n.id === notification.id);
      if (exists) return prev;

      // The same order event can arrive twice: the older socket-only "notification" and the
      // saved "v2:notification". Keep the saved one.
      let list = prev;
      const oid = orderIdOf(notification);
      if (notification.type === 'order' && oid) {
        if (notification.saved) {
          list = prev.filter(n => !(n.type === 'order' && !n.saved && orderIdOf(n) === oid && close(n, notification)));
        } else if (prev.some(n => n.saved && n.type === 'order' && orderIdOf(n) === oid && close(n, notification))) {
          return prev;
        }
      }

      // Add new notification at the beginning
      const updated = [notification, ...list];

      // Keep only last 50 notifications
      return updated.slice(0, 50);
    });
  }, []);

  // Load the notifications saved on the server and merge them in (newest first).
  const loadSaved = useCallback(async () => {
    if (!localStorage.getItem('accessToken')) return;
    try {
      const res = await authFetch('/api/notifications?limit=50');
      if (!res.ok) return;
      const body = await res.json();
      const saved = (body?.data?.notifications || []).map(fromServer);
      setNotifications(prev => {
        const byId = new Map(saved.map(n => [n.id, n]));
        const savedOrders = saved.filter(n => n.type === 'order' && orderIdOf(n));
        const local = prev.filter(n =>
          !byId.has(n.id) &&
          // saved notifications not on the server any more were deleted elsewhere
          !n.saved &&
          !(n.type === 'order' && savedOrders.some(s => orderIdOf(s) === orderIdOf(n) && close(s, n))));
        return [...saved, ...local]
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
          .slice(0, 50);
      });
    } catch (err) {
      console.warn('Could not load saved notifications:', err);
    }
  }, []);

  // Language for server-written notifications: now and whenever it changes.
  useEffect(() => {
    syncLanguage(i18n.language);
    const onChange = (lng) => syncLanguage(lng);
    i18n.on('languageChanged', onChange);
    return () => i18n.off('languageChanged', onChange);
  }, []);

  const markAsRead = useCallback((notificationId) => {
    if (isSavedId(notificationId)) serverCall(`/api/notifications/${notificationId}/read`, 'PATCH');
    setNotifications(prev =>
      prev.map(notification =>
        notification.id === notificationId
          ? { ...notification, isRead: true }
          : notification
      )
    );
  }, []);

  const markAllAsRead = useCallback(() => {
    serverCall('/api/notifications/mark-all-read', 'PATCH');
    setNotifications(prev =>
      prev.map(notification => ({ ...notification, isRead: true }))
    );
  }, []);

  const clearNotification = useCallback((notificationId) => {
    if (isSavedId(notificationId)) serverCall(`/api/notifications/${notificationId}`, 'DELETE');
    setNotifications(prev =>
      prev.filter(notification => notification.id !== notificationId)
    );
  }, []);

  const clearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const handleNotificationClick = useCallback((notification) => {
    // Handle different notification types - this is used in the notifications page
    // The actual navigation should be handled by the component using this context
    console.log('Notification clicked:', notification);
    
    // Mark as read if not already read
    if (!notification.isRead) {
      const updatedNotifications = notifications.map(n => 
        n.id === notification.id ? { ...n, isRead: true } : n
      );
      setNotifications(updatedNotifications);
    }
  }, [notifications]);

  // Send notification through socket
  const sendNotification = useCallback((recipientId, notificationData) => {
    if (socket && isConnected) {
      socket.emit('v2:send-notification', {
        recipientId,
        ...notificationData
      });
    }
  }, [socket, isConnected]);

  // Get unread count
  const unreadCount = notifications.filter(n => !n.isRead).length;

  const value = {
    notifications,
    unreadCount,
    isConnected,
    socket,
    addNotification,
    markAsRead,
    markAllAsRead,
    clearNotification,
    clearAllNotifications,
    sendNotification,
    handleNotificationClick
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export default NotificationProvider;