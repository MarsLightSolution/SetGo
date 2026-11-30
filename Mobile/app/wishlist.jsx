import { memo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
} from "react-native";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../Store/authStore";
import { useSelector, useDispatch } from "react-redux";
import { unlike } from "../Store/wishSlice";
import { IMAGE_BASE_URL } from "../config/api";
import { useTranslation } from "react-i18next";
import ProductImage from '../Components/ProductImage';
import { localizedText } from '../utils/localizedText';
import { conditionLabel } from '../utils/conditionLabel';

const getImageUrl = (product) => {
  if (product.image) return product.image;
  if (product.pictures && product.pictures.length > 0) {
    const picturePath = product.pictures[0].replace(/\\/g, "/");
    return `${IMAGE_BASE_URL}/${picturePath}`;
  }
  return null; // ProductImage shows a placeholder
};

// Outside the screen and memoized: removing one item redraws only the list, not every card.
const WishlistCard = memo(function WishlistCard({ item, onOpen, onRemove }) {
  useTranslation(); // redraw in the new language when it changes
  return (
    <View style={styles.wishlistCard}>
      <TouchableOpacity style={styles.cardContent} onPress={() => onOpen(item)}>
        <View style={styles.imageContainer}>
          <ProductImage uri={getImageUrl(item)} style={styles.productImage} />
        </View>
        <View style={styles.productInfo}>
          <Text style={styles.productTitle} numberOfLines={1}>
            {localizedText(item.title)}
          </Text>
          <Text style={styles.productDescription} numberOfLines={2}>
            {localizedText(item.description)}
          </Text>
          <Text style={styles.productPrice}>₼ {item.price}</Text>
          {/* No condition on the ad: nothing (it said "Used"). */}
          {!!item.condition && (
            <Text style={styles.productCondition}>{conditionLabel(item.condition)}</Text>
          )}
        </View>
      </TouchableOpacity>
      <TouchableOpacity style={styles.removeButton} onPress={() => onRemove(item)}>
        <Ionicons name="trash-outline" size={20} color="#EF4444" />
      </TouchableOpacity>
    </View>
  );
});

export default function WishlistScreen() {
  // Real status-bar / notch / Dynamic Island inset on iOS and Android (edge-to-edge).
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useTranslation();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const wishlistItems = useSelector((state) => state.wishlist.wishlist);
  const dispatch = useDispatch();

  const openItem = useCallback((item) => router.push(`/product/${item._id}`), [router]);
  const removeItem = useCallback((item) => dispatch(unlike({ _id: item._id })), [dispatch]);
  const renderItem = useCallback(
    ({ item }) => <WishlistCard item={item} onOpen={openItem} onRemove={removeItem} />,
    [openItem, removeItem]
  );

  // IF NOT AUTHENTICATED
  if (!isAuthenticated) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <Text style={styles.headerTitle}>{t('wishlist.title')}</Text>
        </View>

        <View style={styles.authRequired}>
          <Ionicons name="lock-closed-outline" size={64} color="#D1D5DB" />
          <Text style={styles.authRequiredTitle}>{t('wishlist.loginRequired')}</Text>
          <Text style={styles.authRequiredText}>{t('wishlist.loginMessage')}</Text>
          <TouchableOpacity
            style={styles.loginButton}
            onPress={() => router.push("/auth")}
          >
            <Text style={styles.loginButtonText}>{t('common.goToLogin')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // MAIN WISHLIST
  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Text style={styles.headerTitle}>{t('wishlist.title')}</Text>
        <Text style={styles.headerSubtitle}>{t('wishlist.itemsCount', { count: wishlistItems.length })}</Text>
      </View>

      {/* Saved on the phone, so there is nothing to load. Only the cards on screen are drawn. */}
      <FlatList
        style={styles.content}
        contentContainerStyle={styles.listContent}
        data={wishlistItems}
        keyExtractor={(item) => item._id}
        renderItem={renderItem}
        initialNumToRender={8}
        windowSize={7}
        removeClippedSubviews
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="heart-outline" size={64} color="#D1D5DB" />
            <Text style={styles.emptyTitle}>{t('wishlist.empty')}</Text>
            <Text style={styles.emptyText}>{t('wishlist.emptySubtitle')}</Text>
            <TouchableOpacity
              style={styles.browseButton}
              onPress={() => router.replace("/")}
            >
              <Text style={styles.browseButtonText}>{t('wishlist.browse')}</Text>
            </TouchableOpacity>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9FAFB" },
  header: {
    backgroundColor: "#008235",
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    padding: 16,
    paddingTop: 50,
  },
  headerTitle: { color: "#fff", fontSize: 24, fontWeight: "bold" },
  headerSubtitle: { color: "#DCFCE7", fontSize: 14, marginTop: 4 },
  authRequired: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
  },
  authRequiredTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#1F2937",
    marginTop: 16,
    marginBottom: 8,
  },
  authRequiredText: {
    fontSize: 14,
    color: "#6B7280",
    textAlign: "center",
    marginBottom: 24,
  },
  loginButton: {
    backgroundColor: "#008235",
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
  },
  loginButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  content: { flex: 1 },
  listContent: { padding: 16 },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
  },
  emptyTitle: { fontSize: 20, fontWeight: "bold", color: "#1F2937", marginTop: 16 },
  emptyText: {
    fontSize: 14,
    color: "#6B7280",
    textAlign: "center",
    paddingHorizontal: 40,
    marginTop: 8,
  },
  browseButton: {
    backgroundColor: "#008235",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 24,
  },
  browseButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  wishlistCard: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderRadius: 16,
    marginBottom: 12,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  cardContent: { flex: 1, flexDirection: "row" },
  imageContainer: { width: 112, height: 112, backgroundColor: "#F3F4F6" },
  productImage: { width: "100%", height: "100%" },
  productInfo: { flex: 1, padding: 12 },
  productTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1F2937",
    marginBottom: 4,
  },
  productDescription: { fontSize: 12, color: "#6B7280", marginBottom: 8 },
  productPrice: { fontSize: 18, fontWeight: "bold", color: "#008235", marginBottom: 4 },
  productCondition: { fontSize: 12, color: "#6B7280" },
  removeButton: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    backgroundColor: "#FEF2F2",
  },
});
