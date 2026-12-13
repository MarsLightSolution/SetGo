import React, { useState } from "react";
import {
  Heart,
  MessageSquareText,
  Pencil,
  Eye,
  EyeOff,
} from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { safeReturnPath } from "../utils/authFetch";
import {
  showSuccessToast,
  showErrorToast,
  ToastifyContainer,
} from "../Hooks/Tostify";

// i18n import
import { useTranslation } from 'react-i18next';

const Login = () => {
  const { t } = useTranslation(); // Initialize useTranslation hook
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch(`${import.meta.env.VITE_SERVER}/login`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      console.log("Login response:", data);

      if (res.status === 200 || res.status === 201) {
        localStorage.setItem("userId", data.userId);
        localStorage.setItem("accessToken", data.accessToken);
        localStorage.setItem("userName", data.userName);
        const userRes = await fetch(
          `${import.meta.env.VITE_SERVER}/userdata/${data.userId}`,
          { method: "GET", headers: { Authorization: `Bearer ${data.accessToken}` }, credentials: "include" }
        );

        const userData = await userRes.json();
        if (userRes.ok) {
          localStorage.setItem("userData", JSON.stringify(userData.data));
        } else {
          console.warn(
            t("login.fetchUserDetailsFailed"), // Translated warning
            userData.message || userData.error
          );
        }

        showSuccessToast(t("login.successMessage")); // Translated
        setTimeout(() => {
          // Back to the page that asked for a login (e.g. Advertise), else home.
          window.location.href = safeReturnPath(location.state?.from);
        }, 1000);
      } else {
        showErrorToast(data?.error || data?.message || t("login.failedMessage")); // Translated fallback
      }
    } catch (err) {
      console.error("Login error:", err);
      showErrorToast(t("login.serverError")); // Translated
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <ToastifyContainer />

      <div className="py-8 flex items-center justify-center bg-[#f5f3f0] text-black">
        <div className="bg-white rounded-md shadow-md p-8 max-w-4xl w-full grid grid-cols-1 md:grid-cols-2 gap-12">
          {/* Left Side: Login Form */}
          <div>
            <h2 className="text-lg font-semibold mb-2">{t("login.title")}</h2> {/* Translated */}
            <hr className="mb-6 border-t border-gray-300" />

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block mb-1 font-medium">{t("login.emailLabel")}</label> {/* Translated */}
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full border border-gray-300 rounded-md px-4 py-2 focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              </div>

              <div className="relative">
                <label className="block mb-1 font-medium">{t("login.passwordLabel")}</label> {/* Translated */}
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full border border-gray-300 rounded-md px-4 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-green-500"
                />
                <span
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-3/4 transform -translate-y-1/2 cursor-pointer text-gray-500"
                >
                  {showPassword ? <Eye size={20} /> : <EyeOff size={20} />}
                </span>
              </div>

              <div className="text-sm mt-2">
                <button
                  type="button"
                  onClick={() => navigate("/renewpassword")}
                  className="text-green-700 underline cursor-pointer"
                >
                  {t("login.forgotPassword")} {/* Translated */}
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className={`bg-[#B5E941] text-black font-semibold py-2 px-6 rounded-full mt-4 flex items-center justify-center cursor-pointer ${
                  loading ? "opacity-60 cursor-not-allowed" : ""
                }`}
              >
                {loading && (
                  <svg
                    className="animate-spin h-5 w-5 mr-2 text-black"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                    ></path>
                  </svg>
                )}
                {loading ? t("login.loggingIn") : t("login.loginButton")} {/* Translated */}
              </button>
            </form>
          </div>

          {/* Right Side: Register Info */}
          <div>
            <h2 className="text-lg font-semibold mb-2">{t("login.notRegisteredYet")}</h2> {/* Translated */}
            <hr className="mb-6 border-t border-gray-300" />

            <ul className="space-y-3 mb-6 text-sm">
              <li className="flex items-center">
                <Heart className="w-4 h-4 mr-2 text-black" />
                {t("login.feature1")} {/* Translated */}
              </li>
              <li className="flex items-center">
                <MessageSquareText className="w-4 h-4 mr-2 text-black" />
                {t("login.feature2")} {/* Translated */}
              </li>
              <li className="flex items-center">
                <Pencil className="w-4 h-4 mr-2 text-black" />
                {t("login.feature3")} {/* Translated */}
              </li>
            </ul>

            <button
              className="bg-[#B5E941] text-black font-semibold py-2 px-6 rounded-full w-fit cursor-pointer hover:bg-lime-500 transition-colors"
              onClick={() => navigate("/register")} // Changed window.location.href to navigate for consistency
            >
              {t("login.registerIn30Seconds")} {/* Translated */}
            </button>
          </div>
        </div>
      </div>

    </>
  );
};
export default Login;