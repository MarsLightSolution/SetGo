import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  StyleSheet,
  Animated,
  Dimensions,
  StatusBar,
} from 'react-native';

const { width } = Dimensions.get('window');

// The logo shows for at least this long, so it doesn't just flash.
const MIN_VISIBLE_MS = 600;

/**
 * Custom Splash Screen Component
 * Displays the app logo, then fades out as soon as the app is `ready` (after a short minimum).
 * It used to always wait 2 s + 0.3 s, and the home screen only started loading after that.
 * Without `ready` (e.g. while saved data is read) it just shows the logo.
 */
const SplashScreen = ({ onFinish, ready = false, style }) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const [minTimePassed, setMinTimePassed] = useState(false);

  useEffect(() => {
    // Animate logo appearance
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 4,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();
    const timer = setTimeout(() => setMinTimePassed(true), MIN_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [fadeAnim, scaleAnim]);

  useEffect(() => {
    if (!ready || !minTimePassed) return;
    // Fade the whole splash out, showing the (already loading) app underneath.
    Animated.timing(screenOpacity, {
      toValue: 0,
      duration: 250,
      useNativeDriver: true,
    }).start(() => onFinish?.());
  }, [ready, minTimePassed, screenOpacity, onFinish]);

  return (
    <Animated.View style={[styles.container, style, { opacity: screenOpacity }]}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <Animated.View
        style={[
          styles.logoContainer,
          {
            opacity: fadeAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <Image
          source={require('../assets/images/logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: width * 0.5,
    height: width * 0.5,
    maxWidth: 200,
    maxHeight: 200,
  },
});

export default SplashScreen;
