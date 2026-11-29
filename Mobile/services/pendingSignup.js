// Login details of an account that was just created, kept only in memory while the confirmation
// screen waits for the email to be confirmed (it then logs in automatically).
// They used to be passed as route params, which puts the password in the navigation state
// (and in logs / error reports that record it). Nothing here is ever written to storage.

let pending = null;

export function setPendingSignup(email, password) {
  pending = { email: String(email || ''), password: String(password || '') };
}

/** The password for this email, or null (e.g. the app was restarted in between). */
export function getPendingPassword(email) {
  return pending && pending.email === String(email || '') ? pending.password : null;
}

export function clearPendingSignup() {
  pending = null;
}
