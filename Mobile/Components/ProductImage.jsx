import { memo, useState, useEffect } from 'react';
import { t } from 'i18next';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

// React Native's resizeMode names → expo-image's contentFit.
const FIT = { cover: 'cover', contain: 'contain', stretch: 'fill', center: 'scale-down' };

/**
 * A product picture, or a grey box with an image icon when there is none or it fails to load.
 * Screens used to fall back to via.placeholder.com, which no longer serves images, so items
 * without a photo showed an empty space.
 *
 * expo-image keeps pictures in memory and on disk, so a list scrolled back, a screen opened
 * again or the next app start shows them at once instead of downloading them again.
 */
function ProductImage({ uri, style, resizeMode = 'cover', iconSize = 32 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);

  if (!uri || failed) {
    return (
      <View style={[style, styles.placeholder]} accessibilityLabel={t('myAds.noImage')}>
        <Ionicons name="image-outline" size={iconSize} color="#9CA3AF" />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={[styles.loading, style]}
      contentFit={FIT[resizeMode] || 'cover'}
      cachePolicy="memory-disk"
      recyclingKey={uri}
      transition={150}
      onError={() => setFailed(true)}
    />
  );
}

export default memo(ProductImage);

const styles = StyleSheet.create({
  placeholder: { backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center' },
  // Grey until the picture arrives (it fades in over it).
  loading: { backgroundColor: '#F3F4F6' },
});
