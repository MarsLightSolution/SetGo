import { Stack, usePathname, useRouter } from 'expo-router';
import { t } from 'i18next';
import { Provider, useDispatch } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { store, persistor } from '../Store/store';
import { setWishlistOwner } from '../Store/wishSlice';
import { FilterProvider } from '../context/FilterContext';
import { useAuthStore } from '../Store/authStore';
import { useOnboardingStore } from '../Store/onboardingStore';
import BottomTabBar from '../Components/BottomTabBar';
import ErrorBoundary from '../Components/ErrorBoundary';
import SplashScreen from '../Components/SplashScreen';
import OfflineBanner from '../Components/OfflineBanner';
import { useEffect, useState, useCallback } from 'react';
import { View, StatusBar, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { queryClient, asyncStoragePersister } from '../services/queryClient';
import { fetchAndCacheRemoteConfig, getMinRequiredVersion } from '../services/remoteConfig';
import { registerPushToken, onForegroundNotification, onNotificationResponse, getLaunchNotificationResponse } from '../services/pushNotifications';
import { useNotificationSocket } from '../hooks/useNotificationQuery';
import { usePendingPaymentCheck } from '../hooks/usePendingPaymentCheck';
import Constants from 'expo-constants';
import { setupGlobalErrorHandlers } from '../utils/globalErrorHandlers';
import { captureException } from '../services/errorReporter';
import '../i18n';

// Installed once, at module scope, before anything renders — catches errors
// React's <ErrorBoundary> can't see (event handlers, timers, unhandled
// promise rejections). See utils/globalErrorHandlers.js.
setupGlobalErrorHandlers();

function _isVersionLower(current, minimum) {
  const parse = (v) => v.split('.').map(Number);
  const [ca, cb, cc] = parse(current);
  const [ma, mb, mc] = parse(minimum);
  if (ca !== ma) return ca < ma;
  if (cb !== mb) return cb < mb;
  return cc < mc;
}

// The notification tap already opened (the launch tap is seen again after e.g. a re-login).
let lastHandledNotification = null;

function AppContent() {
  const router = useRouter();
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const initialized = useAuthStore((state) => state.initialized);
  const sessionExpired = useAuthStore((state) => state.sessionExpired);
  const setSessionExpired = useAuthStore((state) => state.setSessionExpired);
  const initOnboarding = useOnboardingStore((state) => state.initialize);
  const hasSeenOnboarding = useOnboardingStore((state) => state.hasSeenOnboarding);
  const pathname = usePathname();
  const [showSplash, setShowSplash] = useState(true);
  const [appReady, setAppReady] = useState(false);
  const [onboardingChecked, setOnboardingChecked] = useState(false);

  useEffect(() => {
    // Fetch remote config in background; on version mismatch redirect to update screen
    fetchAndCacheRemoteConfig().then(async () => {
      const minVersion = await getMinRequiredVersion();
      const appVersion = Constants.expoConfig?.version || '0.0.0';
      if (_isVersionLower(appVersion, minVersion)) {
        router.replace('/update-required');
      }
    });

    // Run auth check and onboarding check in parallel
    checkAuth();
    initOnboarding()
      .then(() => setOnboardingChecked(true))
      .catch(() => setOnboardingChecked(true)); // always unblock even if i18n/storage fails
  }, []);

  // Redirect to auth when the session expires (token refresh failed)
  useEffect(() => {
    if (sessionExpired && appReady && !showSplash) {
      setSessionExpired(false); // reset flag before navigating
      Toast.show({
        type: 'info',
        text1: t('myAds.sessionExpired'),
        text2: t('errors.loginAgainContinue'),
        visibilityTime: 4000,
      });
      router.replace('/auth');
    }
  }, [sessionExpired, appReady, showSplash]);

  // Mark app as ready only when both auth and onboarding have been checked
  useEffect(() => {
    if (initialized && onboardingChecked) {
      setAppReady(true);
    }
  }, [initialized, onboardingChecked]);

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const userId = useAuthStore((state) => state.user?._id || state.user?.userId);
  const dispatch = useDispatch();

  // The saved wishlist belongs to one account: another account logging in starts empty.
  useEffect(() => {
    if (userId) dispatch(setWishlistOwner(userId));
  }, [userId, dispatch]);

  // Real-time notification updates via Socket
  useNotificationSocket(isAuthenticated);
  // A card payment left open when the app was closed: tell the buyer how it ended.
  usePendingPaymentCheck({ enabled: appReady && !showSplash && isAuthenticated, router });
  useEffect(() => {
    // After the splash: the screens (and so navigation) only exist from then on.
    if (!appReady || showSplash || !isAuthenticated) return;
    registerPushToken();
    const removeFg = onForegroundNotification(() => {});
    const openFromNotification = (response) => {
      const id = response?.notification?.request?.identifier;
      if (!response || (id && id === lastHandledNotification)) return;
      lastHandledNotification = id;
      const data = response.notification.request.content.data;
      if (!data?.route) return;
      try {
        router.push(data.route);
      } catch (err) {
        // Stale/malformed notification payload (e.g. route renamed since
        // the notification was sent) — fall back instead of crashing.
        captureException(err, { type: 'deeplink', extra: { route: data.route } });
        router.push('/notifications');
      }
    };
    const removeTap = onNotificationResponse(openFromNotification);
    // A tap that launched the app from closed happened before this listener existed, so the
    // listener never sees it: open its screen (e.g. the order) from the launch response.
    getLaunchNotificationResponse().then(openFromNotification);
    return () => { removeFg(); removeTap(); };
  }, [appReady, showSplash, isAuthenticated]);

  // After splash fades and app is ready, redirect first-time users to onboarding
  useEffect(() => {
    if (!showSplash && appReady && hasSeenOnboarding === false) {
      router.replace('/onboarding/language');
    }
  }, [showSplash, appReady, hasSeenOnboarding]);

  const handleSplashFinish = useCallback(() => {
    setShowSplash(false);
  }, []);

  // Define routes where tabs should be hidden
  const hideTabsRoutes = [
    '/onboarding',
    '/AccountManagement/Accountsetting',
    '/auth',
    '/filters',
    '/UserInfo/Userinfo',
    '/Chat/chatbot',
    '/Chat/raiseQuery',
    '/UserInfo/EditForm',
    '/confirm',
    '/forgot-password',
    '/shops',
    '/shop'
  ];

  // Check if current route should hide tabs
  const shouldHideTabs =
    hideTabsRoutes.some(route => pathname?.startsWith(route)) ||
    pathname?.startsWith('/product/') ||
    pathname?.startsWith('/order/') ||
    pathname?.startsWith('/shop/');

  // The splash covers the app until the saved login and onboarding state are read and a short
  // minimum has passed. The app is mounted under it as soon as that state is read, so the home
  // feed is already loading while the logo fades out. (One splash element throughout, so the
  // logo doesn't restart its animation when the app becomes ready.)
  return (
    <View style={{ flex: 1 }}>
      {appReady && (
        <>
          {!showSplash && (
            <StatusBar
              barStyle="light-content"
              backgroundColor="#008235"
              translucent={false}
            />
          )}
          <OfflineBanner />
          <Stack
            screenOptions={{
              headerShown: false,
              animation: 'none',
              contentStyle: { backgroundColor: '#F9FAFB' }
            }}
          >
            {/* Onboarding screens — no header, no tabs */}
            <Stack.Screen name="onboarding/language" options={{ animation: 'fade' }} />
            <Stack.Screen name="onboarding/slides" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="onboarding/gate" options={{ animation: 'slide_from_right' }} />

            <Stack.Screen name="index" />
            <Stack.Screen name="wishlist" />
            <Stack.Screen name="post" />
            <Stack.Screen name="orders" />
            <Stack.Screen name="profile" />

            {/* Chat screen — deep-linkable from product detail */}
            <Stack.Screen
              name="chat"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            {/* Product detail screen */}
            <Stack.Screen
              name="product/[id]"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            {/* Order detail screen */}
            <Stack.Screen
              name="order/[orderId]"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            {/* Modal/Fullscreen screens */}
            <Stack.Screen
              name="auth"
              options={{
                presentation: 'modal',
                animation: 'slide_from_bottom'
              }}
            />

            <Stack.Screen
              name="confirm"
              options={{
                presentation: 'modal',
                animation: 'slide_from_bottom'
              }}
            />

            {/* Opened from the auth modal, so also a modal (a card would open behind it on iOS) */}
            <Stack.Screen
              name="forgot-password"
              options={{
                presentation: 'modal',
                animation: 'slide_from_bottom'
              }}
            />

            <Stack.Screen
              name="filters"
              options={{
                presentation: 'modal',
                animation: 'slide_from_bottom'
              }}
            />

            <Stack.Screen
              name="Chat/chat"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            <Stack.Screen
              name="AccountManagement/Accountsetting"
              options={{
                presentation: 'modal',
                animation: 'slide_from_bottom'
              }}
            />

            <Stack.Screen
              name="UserInfo/Userinfo"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            <Stack.Screen
              name="UserInfo/EditForm"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            {/* Dashboard screens */}
            <Stack.Screen
              name="Dashboard/Dashboard"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            {/* Categories screen */}
            <Stack.Screen
              name="categories/index"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            {/* Force update screen */}
            <Stack.Screen
              name="update-required"
              options={{ animation: 'fade', presentation: 'fullScreenModal' }}
            />

            {/* Notifications */}
            <Stack.Screen
              name="notifications"
              options={{ animation: 'slide_from_right', presentation: 'card' }}
            />

            {/* Admin screens */}
            <Stack.Screen
              name="admin/error-logs"
              options={{ animation: 'slide_from_right', presentation: 'card' }}
            />

            {/* Shop screens */}
            <Stack.Screen
              name="shops/index"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />

            <Stack.Screen
              name="shop/[id]"
              options={{
                animation: 'slide_from_right',
                presentation: 'card'
              }}
            />
          </Stack>
          {!shouldHideTabs && <BottomTabBar />}
          <Toast />
        </>
      )}
      {showSplash && (
        <SplashScreen ready={appReady} onFinish={handleSplashFinish} style={StyleSheet.absoluteFill} />
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{ persister: asyncStoragePersister }}
        >
          <Provider store={store}>
            <FilterProvider>
              <PersistGate
                loading={
                  <View style={{
                    flex: 1,
                    justifyContent: 'center',
                    alignItems: 'center',
                    backgroundColor: '#ffffff'
                  }}>
                    <SplashScreen onFinish={() => {}} />
                  </View>
                }
                persistor={persistor}
              >
                <AppContent />
              </PersistGate>
            </FilterProvider>
          </Provider>
        </PersistQueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
