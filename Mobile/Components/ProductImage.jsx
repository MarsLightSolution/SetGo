import { useState, useEffect } from 'react';
import { Image, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/**
 * A product picture, or a grey box with an image icon when there is none or it fails to load.
 * Screens used to fall back to via.placeholder.com, which no longer serves images, so items
 * without a photo showed an empty space.
 */
export default function ProductImage({ uri, style, resizeMode = 'cover', iconSize = 32 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);

  if (!uri || failed) {
    return (
      <View style={[style, styles.placeholder]} accessibilityLabel="No image">
        <Ionicons name="image-outline" size={iconSize} color="#9CA3AF" />
      </View>
    );
  }
  return <Image source={{ uri }} style={style} resizeMode={resizeMode} onError={() => setFailed(true)} />;
}

const styles = StyleSheet.create({
  placeholder: { backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center' },
});
