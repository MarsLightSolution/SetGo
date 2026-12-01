import React, { useEffect, useRef, useState, useMemo } from "react";
import {
  TextField,
  Button,
  MenuItem,
  FormControlLabel, // For Checkbox if used
  Checkbox // For Checkbox if used
} from "@mui/material";
import { useParams, useNavigate } from "react-router-dom";
import { CloudUpload as CloudUploadIcon, Close as CloseIcon } from "@mui/icons-material";
import axios from "axios";
import {
  showSuccessToast,
  showErrorToast,
  ToastifyContainer,
} from "../../Hooks/Tostify";
import imageCompression from "browser-image-compression";

import { useTranslation } from 'react-i18next';
import { CONDITION_OPTIONS } from "../../utils/conditionLabel";

const EditForm = () => {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const maxDescriptionLength = 1000;
  const fileInputRef = useRef(null);
  // Values as loaded: only the fields the seller changed are sent (see handleSubmit).
  const originalRef = useRef(null);
  const [formData, setFormData] = useState({
    title: "",
    category: "",
    condition: "",
    price: "",
    description: "",
    postalCode: "",
    streetNo: "",
    showFullAddress: false,
    name: "",
    termsAccepted: false,
    subscribe: false,
    pictures: [],
  });

  const [initialImageUrls, setInitialImageUrls] = useState([]);
  const [newlySelectedFiles, setNewlySelectedFiles] = useState([]);
  const [errors, setErrors] = useState({});

  // Fix memory leak: Memoize object URLs so they aren't recreated on every render
  const newlySelectedFileUrls = useMemo(() => {
    return newlySelectedFiles.map((file) => ({
      file,
      url: URL.createObjectURL(file),
    }));
  }, [newlySelectedFiles]);

  // --- Category Keys and Helpers (Crucial for Translation & Data Mapping) ---
  const categoryKeys = [
    "home.category.carsMotorcycles",
    "home.category.realEstate",
    "home.category.jobs",
    "home.category.householdFurniture",
    "home.category.electronics",
    "home.category.leisureHobbyNeighborhood",
    "home.category.service",
    "home.category.other",
  ];

  // Helper to get the English category value to send to backend
  const getEnglishCategoryValue = (translatedCategoryString) => {
    // Find the category key whose translation in the CURRENT LANGUAGE matches the input string
    const foundKey = categoryKeys.find(key => t(key) === translatedCategoryString);
    if (foundKey) {
      return t(foundKey, { lng: 'en' }); // Return the English translation of that found key
    }
    // Fallback: If the input string itself is already an English value (or unrecognized), return as is
    return translatedCategoryString;
  };

  // Helper to convert backend category value (could be object, key string, or English string)
  // into the translated display string for the dropdown.
  const getDisplayCategoryFromBackendValue = (backendCategoryValue) => {
    // Case 1: Backend sends category as a multilingual object (ideal scenario, as per your model)
    if (typeof backendCategoryValue === 'object' && backendCategoryValue !== null) {
      return backendCategoryValue[i18n.language] || backendCategoryValue.en || '';
    }

    // Case 2: Backend sends category as a string (either an English value OR a translation key itself)
    if (typeof backendCategoryValue === 'string') {
      // Try to find the key by matching its English translation (if backend sends English values directly)
      const foundKeyByEnglishTranslation = categoryKeys.find(key =>
        t(key, { lng: 'en' }) === backendCategoryValue
      );
      if (foundKeyByEnglishTranslation) {
        return t(foundKeyByEnglishTranslation); // Translate that key to current display language
      }

      // Try to find the key if the backend value IS the translation key string itself (e.g., "home.category.householdFurniture")
      if (categoryKeys.includes(backendCategoryValue)) {
        return t(backendCategoryValue); // Directly translate the key string
      }
    }
    return backendCategoryValue || ''; // Fallback to raw value if no match
  };
  // --- End Category Keys and Helpers ---


  useEffect(() => {
    const fetchAd = async () => {
      try {
        const response = await axios.get(`${import.meta.env.VITE_SERVER}/api/products/product/${id}?lang=${i18n.language}`, {
          withCredentials: true,
        });

        if (response.data && response.data.data) {
          const product = response.data.data;

          const initialTitle = product.title?.[i18n.language] || product.title?.en || "";
          const initialDescription = product.description?.[i18n.language] || product.description?.en || "";
          const initialName = product.name?.[i18n.language] || product.name?.en || "";

          // --- CRITICAL FIX FOR CATEGORY INITIALIZATION ---
          const initialCategoryForForm = getDisplayCategoryFromBackendValue(product.category);
          // --- END CRITICAL FIX ---

          originalRef.current = {
            title: initialTitle,
            category: initialCategoryForForm,
            description: initialDescription,
            name: initialName,
            price: product.price?.toString() || "",
            condition: product.condition || "",
            postalCode: product.postalCode || "",
            streetNo: product.street || "",
          };

          setFormData((prev) => ({
            ...prev,
            ...product,
            price: product.price?.toString() || "",
            title: initialTitle,
            category: initialCategoryForForm, // Set the category to the translated display value
            description: initialDescription,
            name: initialName,
            postalCode: product.postalCode || "",
            streetNo: product.street || "",
            pictures: [],
            showFullAddress: product.showFullAddress || false,
            termsAccepted: product.termsAccepted || false,
            subscribe: product.subscribe || false,
          }));

          setInitialImageUrls(product.pictures || []);
          setNewlySelectedFiles([]);
        } else {
          showErrorToast(t("editForm.failedToLoadAd"));
        }
      } catch (err) {
        console.error(err);
        showErrorToast(t("editForm.errorFetchingAd"));
      }
    };
    fetchAd();
  }, [id, i18n.language, t]);

  const handleChange = async (e) => {
    const { name, value, type, checked, files } = e.target;
    let updatedValue = type === "checkbox" ? checked : value;
    let newErrors = { ...errors };

    if (name === "title") {
      if (!updatedValue.trim()) newErrors.title = t("form.titleRequired");
      else if (updatedValue.length > 24) newErrors.title = t("form.titleLengthError");
      else delete newErrors.title;
    }

    if (name === "price") {
      if (!updatedValue.trim()) newErrors.price = t("form.priceRequired");
      else if (!/^\d+$/.test(updatedValue)) newErrors.price = t("form.priceNumbersOnly");
      else delete newErrors.price;
    }

    if (name === "postalCode") {
      if (!updatedValue.trim()) newErrors.postalCode = t("form.postalCodeRequired");
      else if (!/^\d{4}$/.test(updatedValue)) newErrors.postalCode = t("form.postalCodeFormatError");
      else delete newErrors.postalCode;
    }

    if (name === "name") {
      if (!updatedValue.trim()) newErrors.name = t("form.nameRequired");
      else if (!/^[A-Za-z\s]+$/.test(updatedValue)) newErrors.name = t("form.nameAlphabetOnly");
      else delete newErrors.name;
    }

    setErrors(newErrors);

    if (type === "file") {
        const selectedFiles = Array.from(files);
        // New photos replace all current ones (that is what the server does), so only they count.
        if (newlySelectedFiles.length + selectedFiles.length > 8) {
            showErrorToast(t("form.maxPicturesError"));
            if (fileInputRef.current) fileInputRef.current.value = null;
            return;
        }

        const options = {
          maxSizeMB: 1,
          maxWidthOrHeight: 1920,
          useWebWorker: true,
        };

        try {
          const compressedFiles = await Promise.all(
            selectedFiles.map(async (file) => {
              if (file.type.startsWith("image/")) {
                try {
                  return await imageCompression(file, options);
                } catch (error) {
                  console.error("Compression failed for", file.name, error);
                  return file; // Fallback to original if compression fails
                }
              }
              return file;
            })
          );
          setNewlySelectedFiles((prev) => [...prev, ...compressedFiles]);
        } catch (error) {
          console.error("Error processing files", error);
        }
    } else {
        setFormData((prev) => ({
            ...prev,
            [name]: updatedValue,
        }));
    }
  };

  // Only newly chosen photos can be removed: the server can't remove single current photos.
  // (This used to remove two photos per click, and "removing" a current photo did nothing.)
  // Their preview URLs are revoked by the cleanup effect below.
  const removeImage = (index) => {
    setNewlySelectedFiles((prev) => prev.filter((_, i) => i !== index));
    if (fileInputRef.current) {
        fileInputRef.current.value = null;
    }
  };

  useEffect(() => {
    return () => {
      // Cleanup URLs when component unmounts or files change
      newlySelectedFileUrls.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, [newlySelectedFileUrls]);


const handleSubmit = async (e) => {
  e.preventDefault();

  try {
    const original = originalRef.current || {};
    const value = (field) => String(formData[field] ?? "").trim();
    const changed = (field) => value(field) !== String(original[field] ?? "").trim();
    const updatedData = new FormData();

    // Edit endpoint (same as the app): an edited text is sent as typed, in the site language,
    // and the server translates it into the other languages, like a new ad. Before, only the
    // site language was updated and the other languages kept the old wording. Unchanged
    // texts are not sent, so their translations stay as they are.
    updatedData.append("inputLanguage", String(i18n.language || "en").slice(0, 2));
    ["title", "description", "name"].forEach((field) => {
      if (changed(field) && value(field)) updatedData.append(field, value(field));
    });
    // Category: the English name (what every ad stores), translated by the server.
    if (changed("category") && value("category")) {
      updatedData.append("category", getEnglishCategoryValue(formData.category));
    }
    if (changed("price")) updatedData.append("price", value("price"));
    if (changed("postalCode")) updatedData.append("postalCode", value("postalCode"));
    if (changed("streetNo")) updatedData.append("street", value("streetNo"));
    if (changed("condition")) updatedData.append("condition", value("condition"));
    // isSell/isBuy are never sent: on the server isSell means "sold/paused", and this form
    // sent isSell "true" on every save, so editing an ad hid it from the listings.

    // New photos (they replace all current ones). They were kept in newlySelectedFiles but
    // never sent, so photo changes were silently lost.
    newlySelectedFiles.forEach((file) => updatedData.append("pictures", file));

    // --- API call ---
    const accessToken = localStorage.getItem("accessToken");
    const response = await axios.put(`${import.meta.env.VITE_SERVER}/api/v2/products/product/${id}/edit`, updatedData, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      withCredentials: true,
    });

    console.log("✅ Product updated:", response.data);
    showSuccessToast(t("editForm.adUpdatedSuccess"));
    navigate('/userinfo');
  } catch (err) {
    console.error("❌ Update error:", err);
    showErrorToast(t("editForm.adUpdateError"));
  }
};


  return (
    <>
      <ToastifyContainer />
      <div className="min-h-screen bg-gray-50 flex justify-center py-10 px-4">
        <form
          onSubmit={handleSubmit}
          className="bg-white p-8 rounded-xl shadow-md w-full max-w-3xl space-y-6"
        >
          <h2 className="text-xl font-semibold text-green-700 border-b pb-2 mb-4">{t("editForm.editAdTitle")}</h2>

          {/* Title and Category */}
          <div className="flex flex-col gap-6">
            <TextField
              label={t("form.title")} // Use translated label
              name="title"
              value={formData.title}
              onChange={handleChange}
              fullWidth
              error={!!errors.title}
              helperText={errors.title || t("editForm.titleHelperText")}
            />

            <TextField
              select
              label={t("form.category")} // Use translated label
              name="category"
              value={formData.category} // formData.category will hold the translated string
              onChange={handleChange}
              fullWidth
            >
              {/* Map over categoryKeys and translate labels for display values */}
              {categoryKeys.map((key) => (
                <MenuItem key={key} value={t(key)}> {/* MenuItem value is the translated string */}
                  {t(key)}
                </MenuItem>
              ))}
            </TextField>
            
            <TextField
              select
              label={t("form.condition")}
              name="condition"
              value={formData.condition}
              onChange={handleChange}
              fullWidth
            >
              {/* Same values as the post form: the server only accepts these (the old
                  "Defective/Need Repair" value made the whole save fail). */}
              {CONDITION_OPTIONS.map((o) => (
                <MenuItem key={o.value} value={o.value}>{t(o.key)}</MenuItem>
              ))}
            </TextField>
          </div>

          {/* Price and Description */}
          <div className="flex flex-col gap-6">
            <TextField
              label={t("form.price")} // Use translated label
              name="price"
              value={formData.price}
              onChange={handleChange}
              fullWidth
              error={!!errors.price}
              helperText={errors.price}
              InputProps={{ endAdornment: <span className="text-gray-500">{t("form.currency")}</span> }}
            />

            <TextField
              label={t("form.description")} // Use translated label
              name="description"
              value={formData.description}
              onChange={handleChange}
              multiline
              rows={4}
              fullWidth
              helperText={`${maxDescriptionLength - formData.description.length} ${t("form.charactersLeft", { count: maxDescriptionLength - formData.description.length })}`}
            />
          </div>

          {/* Location */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <TextField
              label={t("form.postalCode")} // Use translated label
              name="postalCode"
              value={formData.postalCode}
              onChange={handleChange}
              fullWidth
              error={!!errors.postalCode}
              helperText={errors.postalCode}
            />
            <TextField
              label={t("editForm.streetNoLabel")} // Use translated label
              name="streetNo"
              value={formData.streetNo}
              onChange={handleChange}
              fullWidth
            />
          </div>

          {/* Name */}
          <TextField
            label={t("editForm.yourNameLabel")} // Use translated label
            name="name"
            value={formData.name}
            onChange={handleChange}
            fullWidth
            error={!!errors.name}
            helperText={errors.name}
          />

          {/* Upload Section */}
          <div className="mt-6">
            <label className="block font-medium mb-2 text-sm text-gray-700">
              {t("editForm.uploadNewPicturesLabel")}
            </label>

            <div className="border-2 border-dashed border-gray-400 rounded-lg p-6 text-center cursor-pointer hover:border-green-600 transition-all">
              <input
                type="file"
                name="pictures"
                id="editFileUpload"
                multiple
                accept="image/*"
                onChange={handleChange}
                className="hidden"
                ref={fileInputRef}
              />
              <label htmlFor="editFileUpload" className="cursor-pointer flex flex-col items-center">
                <CloudUploadIcon style={{ fontSize: 40, color: "gray" }} />
                <span className="text-gray-600 text-sm mt-2">{t("form.uploadTip")}</span>
                <span className="text-xs text-gray-500">{t("form.maxImagesTip")}</span>
                {initialImageUrls.length > 0 && (
                  <span className="text-xs text-gray-500 mt-1">{t("editForm.photosReplaceHint")}</span>
                )}
              </label>
            </div>

            {/* Current photos: kept unless new ones are chosen (then they are all replaced). The
                server can't remove single photos, so there is no remove button on these. */}
            {initialImageUrls.length > 0 && newlySelectedFiles.length === 0 && (
                <div className="mt-4">
                  <p className="text-sm text-gray-600 mb-2">{t("editForm.currentPhotosLabel")}</p>
                  <div className="flex flex-wrap gap-3">
                    {initialImageUrls.map((url, index) => (
                        <img
                            key={`initial-${index}`}
                            src={`${import.meta.env.VITE_SERVER}/${url.replace(/\\/g, "/")}`}
                            alt={`${t("editForm.existingImageAlt")} ${index + 1}`}
                            className="w-24 h-24 object-cover rounded-md border"
                        />
                    ))}
                  </div>
                </div>
            )}

            {/* Preview Newly Selected Images */}
            {newlySelectedFiles.length > 0 && (
              <div className="flex flex-wrap gap-3 mt-4">
                {newlySelectedFileUrls.map((item, index) => (
                  <div key={`new-${index}`} className="relative">
                    <img
                      src={item.url}
                      alt={`${t("editForm.previewImageAlt")} ${index + 1}`}
                      className="w-24 h-24 object-cover rounded-md border"
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Submit Button */}
          <div className="pt-4 flex justify-end">
            <Button
              type="submit"
              variant="contained"
              color="success"
              size="medium"
            >
              {t("editForm.updateAdButton")}
            </Button>
          </div>
        </form>
      </div>
    </>
  );
};

export default EditForm;