import React, { useState, useEffect } from "react";
import { t } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  showSuccessToast,
  showErrorToast,
  ToastifyContainer,
} from "./Hooks/Tostify";
import { Upload, X, CheckCircle, AlertCircle, HelpCircle, Send } from "lucide-react";

// Backend base URL - same env var every other page uses
const BACKEND_URL = import.meta.env.VITE_SERVER;

const VALID_ISSUE_TYPES = [
  "order_issue", "payment_issue", "tracking_issue", "cancellation_issue",
  "wallet_issue", "seller_buyer_issue", "ad_report", "others",
];

export default function RaiseQuery() {
  useTranslation(); // redraw in the new language when it changes
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // SECURITY: the backend now requires a verified login for every /concern
  // request (see backend/Routes/concernRoutes.js) and derives identity from
  // that token - it no longer trusts a userId we send it. There is no
  // logged-out fallback identity any more; redirect to login instead.
  useEffect(() => {
    if (!localStorage.getItem("accessToken")) {
      showErrorToast(t('support.loginRequired'));
      navigate("/login");
    }
  }, [navigate]);

  // Deep-linked from a product page's "Report this listing" button:
  // /raise-query?issueType=ad_report&adId=<productId>
  const initialIssueType = VALID_ISSUE_TYPES.includes(searchParams.get("issueType"))
    ? searchParams.get("issueType")
    : "order_issue";

  const [formData, setFormData] = useState({
    issueType: initialIssueType,
    orderId: "",
    transactionId: "",
    walletId: "",
    sellerId: "",
    adId: searchParams.get("adId") || "",
    message: "",
  });

  // ✅ FIXED: Store actual File objects separately from previews
  const [imageFiles, setImageFiles] = useState([]); // Actual File objects for upload
  const [imagePreviews, setImagePreviews] = useState([]); // Blob URLs for preview only

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const issueTypes = [
    { value: "order_issue", label: t('support.type.order'), icon: "📦", requiresOrderId: true },
    { value: "payment_issue", label: t('support.type.payment'), icon: "💳", requiresTransactionId: true },
    { value: "tracking_issue", label: t('support.type.tracking'), icon: "📍", requiresOrderId: true },
    { value: "cancellation_issue", label: t('support.type.cancellation'), icon: "❌", requiresOrderId: true },
    { value: "wallet_issue", label: t('support.type.wallet'), icon: "💰", requiresWalletId: true },
    { value: "seller_buyer_issue", label: t('support.type.sellerBuyer'), icon: "👥", requiresSellerId: true },
    { value: "ad_report", label: t('support.type.report'), icon: "🚩", requiresAdId: true },
    { value: "others", label: t('support.type.others'), icon: "📝", requiresNothing: true },
  ];

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  // ✅ FIXED: Properly handle image upload - store File objects
  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files);
    
    // Check total count (existing + new)
    const totalCount = imageFiles.length + files.length;
    if (totalCount > 3) {
      showErrorToast(t('support.max3'));
      return;
    }

    // Validate each file
    const validFiles = [];
    const newPreviews = [];

    for (const file of files) {
      // Check file type
      if (!file.type.startsWith("image/")) {
        showErrorToast(t('support.notImage', { name: file.name }));
        continue;
      }

      // Check file size (5MB limit)
      const sizeInMB = file.size / (1024 * 1024);
      if (sizeInMB > 5) {
        showErrorToast(t('support.tooBig', { name: file.name, size: sizeInMB.toFixed(2) }));
        continue;
      }

      validFiles.push(file);
      newPreviews.push(URL.createObjectURL(file));
    }

    if (validFiles.length > 0) {
      setImageFiles(prev => [...prev, ...validFiles]);
      setImagePreviews(prev => [...prev, ...newPreviews]);
      showSuccessToast(`${validFiles.length} image(s) added`);
    }

    // Reset input so same file can be selected again
    e.target.value = "";
  };

  // ✅ FIXED: Clean up blob URLs when removing images
  const removeImage = (idx) => {
    // Revoke the blob URL to free memory
    URL.revokeObjectURL(imagePreviews[idx]);
    
    setImageFiles(prev => prev.filter((_, i) => i !== idx));
    setImagePreviews(prev => prev.filter((_, i) => i !== idx));
  };

  const validateForm = () => {
    const issue = formData.issueType;

    if (!localStorage.getItem("accessToken")) {
      showErrorToast(t('support.loginRequired'));
      return false;
    }

    if (issue === "order_issue" && !formData.orderId) {
      showErrorToast(t('support.req.order'));
      return false;
    }
    
    if (issue === "tracking_issue" && !formData.orderId) {
      showErrorToast(t('support.req.tracking'));
      return false;
    }
    
    if (issue === "cancellation_issue" && !formData.orderId) {
      showErrorToast(t('support.req.cancellation'));
      return false;
    }
    
    if (issue === "payment_issue" && !formData.transactionId) {
      showErrorToast(t('support.req.payment'));
      return false;
    }
    
    if (issue === "wallet_issue" && !formData.walletId) {
      showErrorToast(t('support.req.wallet'));
      return false;
    }
    
    if (issue === "seller_buyer_issue" && !formData.sellerId) {
      showErrorToast(t('support.req.seller'));
      return false;
    }
    
    if (issue === "ad_report" && !formData.adId) {
      showErrorToast(t('support.req.ad'));
      return false;
    }
    
    if (imageFiles.length > 3) {
      showErrorToast(t('support.max3Upload'));
      return false;
    }
    
    if (formData.message.trim().length < 10) {
      showErrorToast(t('support.descMin'));
      return false;
    }
    
    return true;
  };

  // ✅ FIXED: Use FormData instead of JSON for proper file upload
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    setLoading(true);

    try {
      // Create FormData for multipart/form-data submission
      const submitData = new FormData();

      // Append all text fields. userId is intentionally NOT sent - the backend
      // derives it from the logged-in user's token (see concernController.raiseConcern).
      submitData.append("issueType", formData.issueType);
      submitData.append("orderId", formData.orderId || "");
      submitData.append("transactionId", formData.transactionId || "");
      submitData.append("walletId", formData.walletId || "");
      submitData.append("sellerId", formData.sellerId || "");
      submitData.append("adId", formData.adId || "");
      submitData.append("message", formData.message);

      // ✅ Append actual File objects - this is the key fix!
      imageFiles.forEach((file, index) => {
        submitData.append("images", file);
        console.log(`Appending image ${index + 1}:`, file.name, file.type, `${(file.size / 1024).toFixed(2)}KB`);
      });

      console.log("Submitting form with", imageFiles.length, "images");

      // DO NOT set Content-Type - browser sets it automatically with the multipart boundary
      const response = await fetch(`${BACKEND_URL}/concern/raise`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("accessToken")}`,
        },
        body: submitData,
      });

      const data = await response.json();

      if (response.ok && data.success) {
        showSuccessToast(t('support.raisedOk'));
        setSuccess(true);
        
        // Clean up blob URLs
        imagePreviews.forEach(url => URL.revokeObjectURL(url));
        
        setTimeout(() => navigate("/my-queries"), 1500);
      } else {
        showErrorToast(data.message || t('support.submitFailed'));
      }
    } catch (error) {
      console.error("Error raising query:", error);
      const msg =
        error.response?.data?.message ||
        (error.message.includes("Network")
          ? t('support.networkError')
          : t('support.genericError'));
      showErrorToast(`❌ ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const selectedIssue = issueTypes.find((t) => t.value === formData.issueType);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 py-8 px-4 sm:py-12 flex justify-center">
      <ToastifyContainer />

      <div className="bg-white rounded-3xl shadow-xl w-full max-w-2xl p-6 sm:p-8 lg:p-10">
        <div className="flex items-center gap-4 sm:gap-6 mb-6">
          <div className="flex-shrink-0 w-12 h-12 sm:w-16 sm:h-16 bg-gradient-to-br from-green-400 via-emerald-500 to-green-600 rounded-2xl flex items-center justify-center shadow-lg transform hover:scale-105 transition-transform">
            <HelpCircle className="w-6 h-6 sm:w-8 sm:h-8 text-white" />
          </div>
          <div className="flex-1">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">
              {t('support.raiseTitle')}
            </h1>
            <p className="text-sm sm:text-base text-gray-600">
              {t('support.raiseSubtitle')}
            </p>
          </div>
        </div>

        {success ? (
          <div className="text-center max-w-md mx-auto">
            <div className="inline-flex items-center justify-center w-20 h-20 sm:w-24 sm:h-24 bg-gradient-to-br from-green-400 to-emerald-500 rounded-full mb-6 shadow-lg">
              <CheckCircle className="w-12 h-12 sm:w-14 sm:h-14 text-white" />
            </div>
            <h3 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
              {t('support.submitted')}
            </h3>
            <p className="text-gray-600 mb-2">
              {t('support.ticketCreated')}
            </p>
            <p className="text-sm text-gray-500 mb-8">
              {t('support.respondWithin')}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={() => navigate("/my-queries")}
                className="px-8 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold rounded-xl hover:from-blue-700 hover:to-indigo-700 transition-all shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
              >
                {t('support.viewMine')}
              </button>
              <button
                onClick={() => navigate("/")}
                className="px-8 py-4 bg-gray-100 text-gray-700 font-semibold rounded-xl hover:bg-gray-200 transition-all"
              >
                {t('support.backHome')}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="mb-8">
              <label className="flex items-center text-sm font-semibold text-gray-700 mb-3">
                <span className="mr-2">🎯</span>
                {t('support.helpWith')}
                <span className="text-red-500 ml-1">*</span>
              </label>
              <select
                name="issueType"
                value={formData.issueType}
                onChange={handleChange}
                required
                className="w-full px-4 py-4 bg-gradient-to-br from-gray-50 to-blue-50/30 border-2 border-gray-200 rounded-xl text-gray-900 focus:border-blue-500 focus:outline-none transition-all text-base font-medium shadow-sm hover:shadow-md cursor-pointer"
              >
                {issueTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.icon} {type.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              {selectedIssue?.requiresOrderId && (
                <InputField 
                  label={t('orderDetail.orderId')} 
                  name="orderId" 
                  value={formData.orderId} 
                  onChange={handleChange} 
                  required 
                  placeholder={t('support.orderIdPlaceholder')}
                  icon="📦"
                />
              )}
              {selectedIssue?.requiresTransactionId && (
                <InputField
                  label={t('support.transactionId')}
                  name="transactionId"
                  value={formData.transactionId}
                  onChange={handleChange}
                  required
                  placeholder={t('support.transactionIdPlaceholder')}
                  icon="💳"
                />
              )}
              {selectedIssue?.requiresWalletId && (
                <InputField 
                  label={t('support.walletId')} 
                  name="walletId" 
                  value={formData.walletId} 
                  onChange={handleChange}
                  required
                  placeholder={t('support.walletIdPlaceholder')}
                  icon="💰"
                />
              )}
              {selectedIssue?.requiresSellerId && (
                <InputField 
                  label={t('support.sellerId')} 
                  name="sellerId" 
                  value={formData.sellerId} 
                  onChange={handleChange}
                  required
                  placeholder={t('support.sellerIdPlaceholder')}
                  icon="👤"
                />
              )}
              {selectedIssue?.requiresAdId && (
                <InputField 
                  label={t('support.adId')} 
                  name="adId" 
                  value={formData.adId} 
                  onChange={handleChange}
                  required
                  placeholder={t('support.adIdPlaceholder')}
                  icon="🏷️"
                />
              )}
            </div>

            <div className="mb-8">
              <label className="flex items-center text-sm font-semibold text-gray-700 mb-3">
                <span className="mr-2">✍️</span>
                {t('support.describe')}
                <span className="text-red-500 ml-1">*</span>
              </label>
              <div className="relative">
                <textarea
                  name="message"
                  value={formData.message}
                  onChange={handleChange}
                  required
                  maxLength={500}
                  placeholder={t('support.describePlaceholder')}
                  className="w-full px-4 py-4 bg-gradient-to-br from-gray-50 to-blue-50/30 border-2 border-gray-200 rounded-xl text-gray-900 focus:border-blue-500 focus:outline-none transition-all resize-none text-base leading-relaxed shadow-sm hover:shadow-md"
                  rows={6}
                />
              </div>
              <div className="flex items-center justify-between mt-3 px-1">
                <span className={`text-sm flex items-center gap-1.5 ${formData.message.length < 10 ? 'text-red-500 font-medium' : 'text-gray-500'}`}>
                  {formData.message.length < 10 && <AlertCircle className="w-4 h-4" />}
                  Minimum 10 characters required
                </span>
                <span className={`text-sm font-medium ${formData.message.length > 450 ? 'text-orange-500' : 'text-gray-500'}`}>
                  {formData.message.length}/500
                </span>
              </div>
            </div>

            {/* ✅ FIXED: Image Upload Section */}
            <div className="mb-8">
              <label className="flex items-center text-sm font-semibold text-gray-700 mb-3">
                <span className="mr-2">📸</span>
                {t('support.uploadImages')}
                <span className="text-gray-400 text-xs font-normal ml-2">(Optional, Max 3)</span>
              </label>
              
              <label className={`flex flex-col items-center justify-center w-full h-40 border-2 border-dashed rounded-2xl transition-all group shadow-sm ${
                imageFiles.length >= 3 
                  ? 'border-gray-300 bg-gray-50 cursor-not-allowed' 
                  : 'border-gray-300 cursor-pointer bg-gradient-to-br from-gray-50 to-blue-50/30 hover:from-blue-50/50 hover:to-indigo-50/50 hover:border-blue-400 hover:shadow-md'
              }`}>
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-3 transition-colors ${
                    imageFiles.length >= 3 ? 'bg-gray-200' : 'bg-blue-100 group-hover:bg-blue-200'
                  }`}>
                    <Upload className={`w-6 h-6 transition-colors ${
                      imageFiles.length >= 3 ? 'text-gray-400' : 'text-blue-600 group-hover:text-blue-700'
                    }`} />
                  </div>
                  <p className={`text-sm font-semibold mb-1 ${
                    imageFiles.length >= 3 ? 'text-gray-400' : 'text-gray-700'
                  }`}>
                    {imageFiles.length >= 3 ? t('support.maxReached') : t('support.uploadHint')}
                  </p>
                  <p className="text-xs text-gray-500">{t('support.uploadRules')}</p>
                  {imageFiles.length > 0 && (
                    <p className="text-xs text-emerald-600 font-semibold mt-2">
                      {imageFiles.length}/3 images selected
                    </p>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  multiple
                  onChange={handleImageUpload}
                  className="hidden"
                  disabled={imageFiles.length >= 3}
                />
              </label>

              {/* ✅ Image Previews */}
              {imagePreviews.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-5">
                  {imagePreviews.map((previewUrl, idx) => (
                    <div key={idx} className="relative group">
                      <div className="relative overflow-hidden rounded-xl border-2 border-gray-200 shadow-md hover:shadow-lg transition-all">
                        <img
                          src={previewUrl}
                          alt={`preview-${idx + 1}`}
                          className="w-full h-32 object-cover"
                        />
                        {/* Image info overlay */}
                        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-2">
                          <p className="text-white text-xs font-medium truncate">
                            {imageFiles[idx]?.name || `Image ${idx + 1}`}
                          </p>
                          <p className="text-white/70 text-xs">
                            {((imageFiles[idx]?.size || 0) / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeImage(idx)}
                        className="absolute -top-2 -right-2 w-8 h-8 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-lg hover:bg-red-600 hover:scale-110 transform"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mb-8 bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-5">
              <div className="flex gap-3">
                <div className="flex-shrink-0 w-5 h-5 mt-0.5">
                  <AlertCircle className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900 text-sm mb-1">{t('support.tipsTitle')}</h4>
                  <ul className="text-sm text-gray-600 space-y-1">
                    <li>{t('support.tip1')}</li>
                    <li>{t('support.tip2')}</li>
                    <li>{t('support.tip3')}</li>
                  </ul>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`mx-auto w-48 py-3 rounded-xl font-semibold text-lg transition-all shadow-lg flex items-center justify-center gap-2 ${
                loading
                  ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  : 'bg-gradient-to-r from-green-500 to-emerald-600 text-white hover:from-green-600 hover:to-emerald-700 hover:shadow-xl transform hover:-translate-y-1 active:translate-y-0'
              }`}
            >
              {loading ? (
                <>
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  {t('orderDetail.submitting')}
                </>
              ) : (
                <>
                  <Send className="w-5 h-5" />
                  {t('support.submit')}
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function InputField({ label, name, value, onChange, required, placeholder, icon }) {
  return (
    <div>
      <label className="flex items-center text-sm font-semibold text-gray-700 mb-3">
        {icon && <span className="mr-2">{icon}</span>}
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </label>
      <input
        type="text"
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        placeholder={placeholder}
        className="w-full px-4 py-4 bg-gradient-to-br from-gray-50 to-blue-50/30 border-2 border-gray-200 rounded-xl text-gray-900 focus:border-blue-500 focus:outline-none transition-all text-base shadow-sm hover:shadow-md"
      />
    </div>
  );
}