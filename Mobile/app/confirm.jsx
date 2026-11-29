import React, { useEffect, useState } from "react";
import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from 'react-i18next';
import { useAuthStore } from "../Store/authStore";
import { showErrorToast, showSuccessToast } from "../utils/toastify";
import { API_ENDPOINTS } from "../config/api";
import logger from "../utils/logger";
import { getPendingPassword, clearPendingSignup } from "../services/pendingSignup";

const log = logger.create('Confirm');


export default function ConfirmPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { email } = useLocalSearchParams();
  const [verified, setVerified] = useState(false);

  const { login } = useAuthStore();

  useEffect(() => {
    let interval;
    let loginTimer;

    const checkStatus = async () => {
      try {
        const res = await fetch(`${API_ENDPOINTS.CHECK_STATUS}?email=${encodeURIComponent(email || "")}`);
        const data = await res.json();

        if (data.success && data.emailVerified) {
          setVerified(true);
          clearInterval(interval);

          // auto login after short delay
          loginTimer = setTimeout(async () => {
            const password = getPendingPassword(email);
            clearPendingSignup();
            if (!password) {
              // App restarted since sign-up: the password is not kept, so log in by hand.
              showSuccessToast(t('confirm.confirmed'));
              router.replace("/auth");
              return;
            }
            try {
              const { success, message } = await login(email, password);
              if (success) {
                showSuccessToast("Logged in successfully!");
                router.replace("/"); // go to Home
              } else {
                showErrorToast(message || "Login failed");
                router.replace("/auth"); // fallback to login
              }
            } catch (err) {
              showErrorToast("Network error. Please try again");
              log.error("Auto login error:", err);
            }
          }, 1500);
        }
      } catch (err) {
        log.info("Error checking verification:", err);
      }
    };

    // poll every 5s
    interval = setInterval(checkStatus, 5000);
    checkStatus();

    return () => {
      clearInterval(interval);
      clearTimeout(loginTimer);
    };
  }, [email]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#007AFF" />
      {!verified ? (
        <Text style={styles.text}>{t('confirm.checkEmail', { email })}</Text>
      ) : (
        <Text style={styles.text}>{t('confirm.confirmed')}</Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  text: {
    marginTop: 20,
    textAlign: "center",
    fontSize: 16,
  },
});
