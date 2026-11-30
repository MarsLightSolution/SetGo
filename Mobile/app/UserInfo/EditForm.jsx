import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { API_ENDPOINTS, IMAGE_BASE_URL, isApiV2 } from '../../config/api';
import logger from '../../utils/logger';
import api, { getFreshAuthToken } from '../../services/api';
import { localizedText } from '../../utils/localizedText';
import { CONDITION_OPTIONS, conditionLabel, normalizeCondition } from '../../utils/conditionLabel';
import { invalidateAdCaches } from '../../services/queryClient';

const log = logger.create('EditForm');

// Same values as the post form (and the website): ads store the English category name.
const CATEGORY_OPTIONS = [
  { key: 'cars', value: 'Cars & Motorcycles' },
  { key: 'realEstate', value: 'Real Estate' },
  { key: 'jobs', value: 'Jobs' },
  { key: 'household', value: 'Household & Furniture' },
  { key: 'electronics', value: 'Electronics' },
  { key: 'leisure', value: 'Leisure, Hobby & Neighborhood' },
  { key: 'service', value: 'Service' },
  { key: 'other', value: 'Other' },
];

export default function EditForm() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { id } = useLocalSearchParams(); // ✅ catches id from ?id=123

  // Values as loaded: only fields the seller changed are sent (see handleSubmit).
  const originalRef = useRef(null);
  const [formData, setFormData] = useState({
    title: "",
    category: "",
    condition: "",
    price: "",
    description: "",
    postalCode: "",
    streetNo: "",
    name: "",
    showFullAddress: false,
    termsAccepted: false,
    subscribe: false,
    pictures: [],
  });

  const [initialImages, setInitialImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const maxDescriptionLength = 1000;

  // Fetch product
  useEffect(() => {
    const fetchAd = async () => {
      try {
        setLoading(true);
        const { data } = await api.get(API_ENDPOINTS.GET_PRODUCT(id));
        if (data?.data) {
          const product = data.data;
          // Texts in the app language (ads posted in Azerbaijani/Russian have no usable English
          // text, which left the title empty and the form impossible to save).
          const loaded = {
            title: localizedText(product.title),
            // English name (picker value); older ads may only have another language.
            category: (typeof product.category === "object" && product.category?.en) || localizedText(product.category),
            // Standard value for the picker (older spellings shown as the matching option).
            condition: normalizeCondition(product.condition) || product.condition || "",
            price: product.price?.toString() || "",
            description: localizedText(product.description),
            postalCode: product.postalCode || "",
            streetNo: product.street || "",
            name: localizedText(product.name),
          };
          originalRef.current = loaded;
          setFormData((prev) => ({ ...prev, ...loaded }));
          setInitialImages(product.pictures || []);
        } else {
          Alert.alert(t("product.errorTitle"), t("editAd.loadFailed"));
        }
      } catch (err) {
        log.error(err);
        Alert.alert(t("product.errorTitle"), t("editAd.loadFailed"));
      } finally {
        setLoading(false);
      }
    };
    if (id) fetchAd();
  }, [id]);

  // Pick new images
  const pickImages = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: true,
      mediaTypes: ["images"],
      quality: 0.7,
    });

    if (!result.canceled) {
      const selected = result.assets.map((a) => ({
        uri: a.uri,
        type: "image/jpeg",
        name: a.uri.split("/").pop(),
      }));
      // New photos replace all current ones (that is what the server does), so only they count.
      if (formData.pictures.length + selected.length > 8) {
        Alert.alert(t("editAd.limitTitle"), t("post.msg.maxPictures"));
        return;
      }
      setFormData((prev) => ({
        ...prev,
        pictures: [...prev.pictures, ...selected],
      }));
    }
  };

  // Remove image
  const removeImage = (index) => {
    setFormData((prev) => ({ ...prev, pictures: prev.pictures.filter((_, i) => i !== index) }));
  };

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async () => {
    try {
      if (!formData.title.trim() || !formData.price.trim()) {
        Alert.alert(t("product.errorTitle"), t("editAd.requiredFields"));
        return;
      }

      const original = originalRef.current || {};
      const value = (field) => String(formData[field] ?? "").trim();
      const changed = (field) => value(field) !== String(original[field] ?? "").trim();
      const TEXTS = ["title", "description", "name"];

      // Only changed fields are sent; unchanged texts keep their translations. isSell is never
      // sent: on the server it means "sold/paused", and this form used to send "true", so every
      // edit marked the ad as sold and removed it from the listings.
      const buildForm = (v2) => {
        const form = new FormData();
        if (v2) {
          // Edit endpoint (same as the website): texts as typed, in the app language; the
          // server translates them into the other languages, like a new ad.
          form.append("inputLanguage", String(i18n.language || "en").slice(0, 2));
          TEXTS.forEach((field) => {
            if (changed(field) && value(field)) form.append(field, value(field));
          });
          if (changed("category") && value("category")) form.append("category", value("category"));
        } else {
          // Older server (no edit endpoint): no translation there, so an edited text is saved
          // for every language and nobody keeps seeing the old wording.
          [...TEXTS, "category"].forEach((field) => {
            if (!changed(field) || !value(field)) return;
            ["en", "az", "ru"].forEach((lang) => form.append(`${field}[${lang}]`, value(field)));
          });
        }
        if (changed("price")) form.append("price", value("price"));
        if (changed("condition")) form.append("condition", value("condition"));
        if (changed("postalCode")) form.append("postalCode", value("postalCode"));
        if (changed("streetNo")) form.append("street", value("streetNo"));
        formData.pictures.forEach((pic) => {
          form.append("pictures", { uri: pic.uri, name: pic.name, type: pic.type });
        });
        return form;
      };

      setLoading(true);
      // Requires login (seller must own the ad). Don't set Content-Type: fetch adds the
      // multipart boundary itself; a hand-written header without one breaks the upload.
      const token = await getFreshAuthToken();
      const send = (url, v2) => fetch(url, {
        method: "PUT",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: buildForm(v2),
      });
      let res = isApiV2() ? await send(API_ENDPOINTS.EDIT_PRODUCT(id), true) : null;
      if (!res || res.status === 404) res = await send(API_ENDPOINTS.UPDATE_PRODUCT(id), false);

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Failed to update product (HTTP ${res.status})`);
      }

      invalidateAdCaches(id);
      Alert.alert(t("myAds.successTitle"), t("editAd.updated"));
      router.back();
    } catch (err) {
      log.error("Update error:", err);
      Alert.alert(t("product.errorTitle"), t("editAd.updateFailed"));
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color="#2e7d32" />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      // iOS: scroll the focused field above the keyboard (no-op on Android).
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{t("editAd.title")}</Text>

      <TextInput
        style={styles.input}
        placeholder={t("post.fields.title")}
        value={formData.title}
        onChangeText={(text) => handleChange("title", text)}
      />

      {/* A list, like the post form: typed categories never matched the category filters. */}
      <Text style={styles.label}>{t('filters.category')}</Text>
      <View style={styles.chips}>
        {CATEGORY_OPTIONS.map((opt) => {
          const active = formData.category === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => handleChange("category", opt.value)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {t(`post.categories.${opt.key}`, opt.value)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* A list with the post form's values: the server accepts only these, so a typed
          condition (e.g. "used") made the whole save fail. */}
      <Text style={styles.label}>{t('post.conditionLabel')}</Text>
      <View style={styles.chips}>
        {CONDITION_OPTIONS.map((opt) => {
          const active = formData.condition === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => handleChange("condition", opt.value)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {conditionLabel(opt.value)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <TextInput
        style={styles.input}
        placeholder={t("post.fields.price")}
        keyboardType="numeric"
        value={formData.price}
        onChangeText={(text) => handleChange("price", text)}
      />

      <TextInput
        style={[styles.input, { height: 100 }]}
        placeholder={t("post.fields.description")}
        multiline
        maxLength={maxDescriptionLength}
        value={formData.description}
        onChangeText={(text) => handleChange("description", text)}
      />

      <TextInput
        style={styles.input}
        placeholder={t("post.fields.postalCode")}
        keyboardType="numeric"
        value={formData.postalCode}
        onChangeText={(text) => handleChange("postalCode", text)}
      />

      <TextInput
        style={styles.input}
        placeholder={t("post.streetLabel")}
        value={formData.streetNo}
        onChangeText={(text) => handleChange("streetNo", text)}
      />

      <TextInput
        style={styles.input}
        placeholder={t("post.nameLabel")}
        value={formData.name}
        onChangeText={(text) => handleChange("name", text)}
      />

      {/* Image Upload Section */}
      <TouchableOpacity style={styles.uploadBox} onPress={pickImages}>
        <Text style={styles.uploadText}>{t("editAd.choosePhotos")}</Text>
        {initialImages.length > 0 && (
          <Text style={styles.uploadHint}>{t("editAd.photosReplace")}</Text>
        )}
      </TouchableOpacity>

      {/* Current photos: kept unless new ones are chosen (then they are all replaced). The
          server can't remove single photos, so there is no remove button on these. */}
      {initialImages.length > 0 && formData.pictures.length === 0 && (
        <View style={styles.imageContainer}>
          {initialImages.map((url, index) => (
            <View key={`initial-${index}`} style={styles.imageWrapper}>
              <Image
                source={{ uri: `${IMAGE_BASE_URL}/${url.replace(/\\/g, "/")}` }}
                style={styles.image}
              />
            </View>
          ))}
        </View>
      )}

      {/* Newly Selected Images */}
      {formData.pictures.length > 0 && (
        <View style={styles.imageContainer}>
          {formData.pictures.map((file, index) => (
            <View key={`new-${index}`} style={styles.imageWrapper}>
              <Image source={{ uri: file.uri }} style={styles.image} />
              <TouchableOpacity
                style={styles.removeBtn}
                onPress={() => removeImage(index)}
              >
                <Text style={styles.removeText}>×</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {/* Submit */}
      <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit}>
        <Text style={styles.submitText}>{t("editAd.update")}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: "#fff",
  },
  title: {
    fontSize: 22,
    fontWeight: "600",
    color: "#2e7d32",
    marginBottom: 15,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
    fontSize: 16,
  },
  uploadBox: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#bbb",
    padding: 25,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 10,
  },
  uploadText: {
    color: "#555",
    fontSize: 14,
  },
  label: {
    fontSize: 14,
    color: "#555",
    marginBottom: 6,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ccc",
    backgroundColor: "#fff",
  },
  chipActive: {
    borderColor: "#2e7d32",
    backgroundColor: "#e8f5e9",
  },
  chipText: {
    fontSize: 13,
    color: "#333",
  },
  chipTextActive: {
    color: "#2e7d32",
    fontWeight: "600",
  },
  uploadHint: {
    color: "#888",
    fontSize: 12,
    marginTop: 4,
  },
  imageContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 10,
    gap: 10,
  },
  imageWrapper: {
    position: "relative",
  },
  image: {
    width: 90,
    height: 90,
    borderRadius: 8,
  },
  removeBtn: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: "red",
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  removeText: {
    color: "#fff",
    fontWeight: "bold",
  },
  submitBtn: {
    backgroundColor: "#2e7d32",
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 20,
  },
  submitText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  loader: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
