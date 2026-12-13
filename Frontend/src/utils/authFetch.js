const SERVER = import.meta.env.VITE_SERVER;

const SESSION_KEYS = ["accessToken", "userId", "userName", "userData"];
export const SESSION_ENDED_EVENT = "satgo:session-ended";

// The server rotates the refresh cookie on every refresh, so two refreshes at once would make the
// second fail. Every caller shares the one refresh in flight.
let refreshing = null;
function refreshAccessToken() {
  if (!refreshing) {
    refreshing = fetch(`${SERVER}/refreshAccessToken`, { method: "POST", credentials: "include" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.accessToken) return false;
        localStorage.setItem("accessToken", body.accessToken);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

// Access tokens last 15 minutes; the refresh cookie lasts 7 days. On a 401, renew the access token
// once from the cookie and retry, so a logged-in user isn't bounced to the login page mid-checkout.
export async function authFetch(path, options = {}, allowRefresh = true) {
  const res = await fetch(`${SERVER}${path}`, {
    ...options,
    credentials: "include",
    headers: { ...options.headers, Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
  });
  if (res.status !== 401 || !allowRefresh) return res;

  if (!(await refreshAccessToken())) return res;
  return authFetch(path, options, false);
}

// Asks the server whether this browser is still logged in (renewing the access token if needed).
// "valid" | "expired" (no usable session) | "offline" (server not reached: keep the saved session).
export async function checkSession() {
  try {
    const res = await authFetch("/protected");
    if (res.ok) return "valid";
    return res.status === 401 || res.status === 403 ? "expired" : "offline";
  } catch {
    return "offline";
  }
}

export function hasSavedSession() {
  return Boolean(localStorage.getItem("accessToken") || localStorage.getItem("userName"));
}

// Forget the saved user so the header stops showing "Hello, <name>" for a dead session.
export function clearSession() {
  SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
  window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
}

// Only same-site paths, so the login page can't be used to send users elsewhere.
export function safeReturnPath(path) {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/login")
    ? path
    : "/";
}
