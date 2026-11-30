import { useEffect } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

/**
 * Grey placeholder shapes shown while a screen's data loads, laid out like the real content
 * so the screen doesn't jump when it arrives (instead of a full-screen spinner).
 *
 * All boxes share one pulse animation (native driver), started while any box is on screen.
 */
const pulse = new Animated.Value(0);
const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] });
let mounted = 0;
let loop = null;

function usePulse() {
  useEffect(() => {
    mounted += 1;
    if (mounted === 1) {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ])
      );
      loop.start();
    }
    return () => {
      mounted -= 1;
      if (mounted === 0 && loop) {
        loop.stop();
        loop = null;
      }
    };
  }, []);
}

/** One grey shape. Pass width/height/radius or a style. */
export function SkeletonBox({ width = '100%', height = 14, radius = 6, style }) {
  usePulse();
  return (
    <Animated.View
      style={[styles.box, { width, height, borderRadius: radius, opacity }, style]}
    />
  );
}

/** Ad cards in a two-column grid (home feed, shop products). */
export function AdGridSkeleton({ count = 6, imageHeight = 150, cardStyle }) {
  return (
    <View style={styles.grid} accessibilityRole="progressbar">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.card, cardStyle]}>
          <SkeletonBox height={imageHeight} radius={0} />
          <View style={styles.cardBody}>
            <SkeletonBox width="85%" height={14} />
            <SkeletonBox width="60%" height={12} />
            <SkeletonBox width="40%" height={16} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Shop cards in a horizontal strip (home "Featured Shops"). */
export function ShopStripSkeleton({ count = 3 }) {
  return (
    <View style={styles.strip} accessibilityRole="progressbar">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.stripCard}>
          <SkeletonBox height={60} radius={0} />
          <View style={styles.cardBody}>
            <SkeletonBox width={40} height={40} radius={20} style={styles.stripLogo} />
            <SkeletonBox width="80%" height={12} />
            <SkeletonBox width="50%" height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Rows with an optional square/round thumbnail (orders, notifications, my ads). */
export function ListSkeleton({ rows = 5, thumb = 56, round = false, style }) {
  return (
    <View style={style} accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          {thumb > 0 && <SkeletonBox width={thumb} height={thumb} radius={round ? thumb / 2 : 8} />}
          <View style={styles.rowText}>
            <SkeletonBox width="70%" height={14} />
            <SkeletonBox width="90%" height={12} />
            <SkeletonBox width="35%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** A profile/shop header: banner, round picture, name and three stats. */
export function ProfileSkeleton({ banner = true }) {
  return (
    <View accessibilityRole="progressbar">
      {banner && <SkeletonBox height={160} radius={0} />}
      <View style={[styles.profile, banner && styles.profileUnderBanner]}>
        <SkeletonBox width={88} height={88} radius={44} />
        <SkeletonBox width="55%" height={20} />
        <SkeletonBox width="35%" height={12} />
        <View style={styles.stats}>
          <SkeletonBox width={64} height={36} />
          <SkeletonBox width={64} height={36} />
          <SkeletonBox width={64} height={36} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#E5E7EB' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
  },
  cardBody: { padding: 12, gap: 8 },
  strip: { flexDirection: 'row', gap: 12 },
  stripCard: { width: 160, backgroundColor: '#FFFFFF', borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#F3F4F6' },
  stripLogo: { marginTop: -28, borderWidth: 2, borderColor: '#FFFFFF' },
  row: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  rowText: { flex: 1, gap: 8, justifyContent: 'center' },
  profile: { alignItems: 'center', gap: 10, padding: 16 },
  profileUnderBanner: { marginTop: -60 },
  stats: { flexDirection: 'row', gap: 24, marginTop: 8 },
});
