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
import { API_ENDPOINTS, IMAGE_BASE_URL } from '../../config/api';
import logger from '../../utils/logger';
import api, { getFreshAuthToken } from '../../services/api';
import { localizedText } from '../../utils/localizedText';
import { invalidateAdCaches } from '../../services/queryClient';

const log = logger.create('EditForm');

export default function EditForm() {
  const router = useRouter();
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
            category: localizedText(product.category),
            condition: product.condition || "",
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
          Alert.alert("Error", "Failed to load ad details");
        }
      } catch (err) {
        log.error(err);
        Alert.alert("Error", "Error fetching ad details");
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
        Alert.alert("Limit Reached", "You can upload up to 8 images only.");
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
        Alert.alert("Validation Error", "Please fill all required fields.");
        return;
      }

      const original = originalRef.current || {};
      const changed = (field) => String(formData[field] ?? "").trim() !== String(original[field] ?? "").trim();
      const updatedData = new FormData();
      // Texts are stored per language and the server only translates new ads. An edited text
      // is saved for every language, so nobody keeps seeing the old wording (or old details).
      // Unchanged texts are not sent, so their translations stay.
      const putText = (field) => {
        if (!changed(field)) return;
        ["en", "az", "ru"].forEach((lang) => updatedData.append(`${field}[${lang}]`, formData[field].trim()));
      };
      putText("title");
      putText("description");
      putText("name");
      putText("category");
      if (changed("price")) updatedData.append("price", formData.price.trim());
      if (changed("condition")) updatedData.append("condition", formData.condition.trim());
      if (changed("postalCode")) updatedData.append("postalCode", formData.postalCode.trim());
      if (changed("streetNo")) updatedData.append("street", formData.streetNo.trim());
      // Never send isSell: on the server it means "sold/paused". This form always sent "true",
      // so every edit marked the ad as sold and removed it from the listings.

      formData.pictures.forEach((pic) => {
        updatedData.append("pictures", {
          uri: pic.uri,
          name: pic.name,
          type: pic.type,
        });
      });

      setLoading(true);
      // Requires login (seller must own the ad). Don't set Content-Type: fetch adds the
      // multipart boundary itself; a hand-written header without one breaks the upload.
      const token = await getFreshAuthToken();
      const res = await fetch(API_ENDPOINTS.UPDATE_PRODUCT(id), {
        method: "PUT",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: updatedData,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Failed to update product (HTTP ${res.status})`);
      }

      invalidateAdCaches(id);
      Alert.alert("Success", "Ad updated successfully!");
      router.back();
    } catch (err) {
      log.error("Update error:", err);
      Alert.alert("Error", "Failed to update ad.");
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
      <Text style={styles.title}>Edit Advertisement</Text>

      <TextInput
        style={styles.input}
        placeholder="Title"
        value={formData.title}
        onChangeText={(text) => handleChange("title", text)}
      />

      <TextInput
        style={styles.input}
        placeholder="Category"
        value={formData.category}
        onChangeText={(text) => handleChange("category", text)}
      />

      <TextInput
        style={styles.input}
        placeholder="Condition"
        value={formData.condition}
        onChangeText={(text) => handleChange("condition", text)}
      />

      <TextInput
        style={styles.input}
        placeholder="Price"
        keyboardType="numeric"
        value={formData.price}
        onChangeText={(text) => handleChange("price", text)}
      />

      <TextInput
        style={[styles.input, { height: 100 }]}
        placeholder="Description"
        multiline
        maxLength={maxDescriptionLength}
        value={formData.description}
        onChangeText={(text) => handleChange("description", text)}
      />

      <TextInput
        style={styles.input}
        placeholder="Postal Code"
        keyboardType="numeric"
        value={formData.postalCode}
        onChangeText={(text) => handleChange("postalCode", text)}
      />

      <TextInput
        style={styles.input}
        placeholder="Street No"
        value={formData.streetNo}
        onChangeText={(text) => handleChange("streetNo", text)}
      />

      <TextInput
        style={styles.input}
        placeholder="Your Name"
        value={formData.name}
        onChangeText={(text) => handleChange("name", text)}
      />

      {/* Image Upload Section */}
      <TouchableOpacity style={styles.uploadBox} onPress={pickImages}>
        <Text style={styles.uploadText}>Tap to choose new photos (Max 8)</Text>
        {initialImages.length > 0 && (
          <Text style={styles.uploadHint}>New photos replace all current photos.</Text>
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
        <Text style={styles.submitText}>Update Ad</Text>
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
