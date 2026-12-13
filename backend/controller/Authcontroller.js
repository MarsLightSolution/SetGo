// controllers/authController.js

const TempUser = require("../models/tempuser");
const User = require("../models/user");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const logger = require("../utils/logger");
const { ERRORS } = require("../config/errors");
require("dotenv").config();

const MAX_SESSIONS = 5; // max simultaneous devices per user

/********************************************************************
 * SIGN‑UP (TEMP USER + EMAIL VERIFICATION)
 *******************************************************************/
module.exports.signup = async (req, res) => {
  try {
    const { email, username, password } = req.body;

    // --- Validation ------------------------------------------------
    if (!email || !username || !password) {
      return res.status(400).json({ error: "All fields are required" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Invalid email format" });
    }
    if (!/^[a-zA-Z0-9]+$/.test(username)) {
      return res.status(400).json({ error: "Username can only contain alphanumeric characters" });
    }
    if (username.length < 3 || username.length > 16) {
      return res.status(400).json({ error: "Username must be between 3 and 16 characters long" });
    }

    // --- Existing user checks -------------------------------------
    if (await User.exists({ username })) {
      return res.status(400).json({ error: "Username is already taken" });
    }
    if (await User.exists({ email })) {
      return res.status(400).json({ error: "Email is already registered" });
    }

    // --- Create temp user -----------------------------------------
    const token = crypto.randomBytes(32).toString("hex");
    const hashedPassword = await bcrypt.hash(password, 10);

    const temp_user = await TempUser.findOne({ email });
    if (temp_user) {
      await TempUser.deleteOne({ _id: temp_user._id });
    }
    const newTempUser = await TempUser.create({ email, username, password: hashedPassword, token });
    logger.info(`[Signup] Temp user created: ${username}`);

    // --- Send mail ---------------------------------------------------
    // Isolated in its own try/catch: an SMTP failure here is an upstream
    // dependency issue, not a validation/server bug, so it gets its own
    // error code and the half-finished temp user is rolled back rather
    // than left dangling with a generic 500.
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        port: 587,
        secure: false,
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
      });

      const verificationLink = `${process.env.SERVER_BACKEND}/verifyemail?token=${token}`;

      await transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject: "Email Verification - Action Required",
        html: `
          <h2 style="color:#4CAF50;">Hi ${username},</h2>
          <p>Thank you for signing up! Please verify your email by clicking the button below. This link is valid for <strong>15 minutes</strong>.</p>
          <p style="text-align:center;margin:30px 0;">
            <a href="${verificationLink}" style="background:#4CAF50;color:#fff;padding:12px 20px;text-decoration:none;border-radius:5px;">Verify My Email</a>
          </p>
          <p>If the button does not work, copy and paste this URL into your browser:</p>
          <p><a href="${verificationLink}">${verificationLink}</a></p>
        `,
      });

      logger.info(`[Signup] Verification email sent to ${email}`);
    } catch (mailErr) {
      logger.error(`[Signup] Failed to send verification email to ${email}: ${mailErr.message}`, { stack: mailErr.stack });
      await TempUser.deleteOne({ _id: newTempUser._id }).catch(() => {});
      const e = ERRORS.AUTH.EMAIL_SEND_FAILED;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    return res.status(201).json({ message: "Signup successful. Please check your email to verify your account." });
  } catch (err) {
    logger.error(`[Signup] Error: ${err.stack}`);
    return res.status(500).json({ error: "Server error" });
  }
};

/********************************************************************
 * EMAIL‑VERIFICATION CALLBACK
 *******************************************************************/
module.exports.verifyEmail = async (req, res) => {
  try {
    const { token } = req.query;
    logger.info('[VerifyEmail] Verification link opened');
    if (!token) return res.status(400).send("Verification token is required.");

    const tempUser = await TempUser.findOne({ token });
    if (!tempUser) return res.status(400).send("Invalid or expired verification token.");

    // Ensure permanent user doesn’t already exist
    if (await User.exists({ $or: [{ email: tempUser.email }, { username: tempUser.username }] })) {
      await TempUser.deleteOne({ _id: tempUser._id });
      logger.warn('[VerifyEmail] Account already exists for this email or username', { tempUserId: tempUser._id });
      return res.status(409).send("User already exists in permanent database.");
    }

    await User.create({
      email: tempUser.email,
      username: tempUser.username,
      password: tempUser.password,
      emailVerified: true,
    });
    await TempUser.deleteOne({ _id: tempUser._id });

    logger.info(`[VerifyEmail] Email verified for: ${tempUser.email}`);
    return res.redirect(`${process.env.SERVER_FRONTEND}/confirm?verified=true&email=${encodeURIComponent(tempUser.email)}`);
  } catch (err) {
    logger.error(`[VerifyEmail] Error: ${err.stack}`);
    return res.status(500).send("An error occurred during email verification.");
  }
};

/********************************************************************
 * ACCESS / REFRESH TOKEN HELPERS
 *******************************************************************/
const generateAccessToken = (user) =>
  jwt.sign({ id: user._id, fullName: user.username }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: "15m" });

const generateRefreshToken = (user) =>
  jwt.sign({ id: user._id, fullName: user.username }, process.env.REFRESH_TOKEN_SECRET, { expiresIn: "7d" });

/********************************************************************
 * LOGIN WITH REDIS‑ASSISTED LOOKUP
 *******************************************************************/
module.exports.login = async (req, res) => {
  const { email, password } = req.body;

  try {
    // 1. Fetch user
    const user = await User.findOne({ email });
    if (!user) {
      const e = ERRORS.AUTH.EMAIL_NOT_FOUND;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    // 2. Verify password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      logger.warn(`[Login] Incorrect password for ${email}`);
      const e = ERRORS.AUTH.WRONG_PASSWORD;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    // 3. Generate tokens
    const accessToken  = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // 4. Add refresh token — cap at MAX_SESSIONS to prevent token accumulation
    const tokens = user.refreshTokens || [];
    const updated = tokens.length >= MAX_SESSIONS
      ? [...tokens.slice(-(MAX_SESSIONS - 1)), refreshToken]
      : [...tokens, refreshToken];
    user.refreshTokens = updated;
    await user.save({ validateBeforeSave: false });

    // 5. Set HttpOnly cookie (web) — mobile reads token from response body
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "None" : "Lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    logger.info(`[Login] User logged in: ${email}`);

    return res.json({
      success: true,
      accessToken: "Bearer " + accessToken,
      refreshToken,
      userId: user._id,
      userName: user.username,
      role: user.role,
    });

  } catch (err) {
    logger.error(`[Login] Error: ${err.stack}`);
    const e = ERRORS.SERVER.INTERNAL;
    return res.status(e.status).json({ success: false, code: e.code, message: e.message });
  }
};


/********************************************************************
 * REFRESH‑ACCESS‑TOKEN ENDPOINT
 *******************************************************************/
module.exports.refreshAccessToken = async (req, res) => {
  // Accept from cookie (web) or body (React Native — can't read HttpOnly cookies)
  const token = req.cookies.refreshToken || req.body?.refreshToken;
  if (!token) {
    const e = ERRORS.AUTH.REFRESH_TOKEN_MISSING;
    return res.status(e.status).json({ success: false, code: e.code, message: e.message });
  }

  try {
    const decoded = jwt.verify(token, process.env.REFRESH_TOKEN_SECRET);

    const user = await User.findById(decoded.id);
    if (!user || !user.refreshTokens?.includes(token)) {
      logger.warn(`[RefreshToken] Invalid refresh token for user id ${decoded.id}`);
      const e = ERRORS.AUTH.REFRESH_TOKEN_INVALID;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    // Rotate: remove old token, issue new one for this device
    user.refreshTokens = user.refreshTokens.filter(t => t !== token);
    const newAccessToken  = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);
    user.refreshTokens.push(newRefreshToken);
    await user.save({ validateBeforeSave: false });

    res.cookie("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "None" : "Lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    logger.info(`[RefreshToken] Access token refreshed for user id ${decoded.id}`);

    return res.json({ success: true, accessToken: "Bearer " + newAccessToken, refreshToken: newRefreshToken });
  } catch (err) {
    logger.error(`[RefreshToken] Error: ${err.stack}`);
    const e = ERRORS.AUTH.REFRESH_TOKEN_INVALID;
    return res.status(e.status).json({ success: false, code: e.code, message: e.message });
  }
};

/********************************************************************
 * LOGOUT (invalidate refresh token + clear cache)
 *******************************************************************/
module.exports.logout = async (req, res) => {
  try {
    // Accept token from cookie (web) or body (mobile — can't use HttpOnly cookies)
    const token = req.cookies.refreshToken || req.body?.refreshToken;
    if (!token) return res.status(200).json({ message: "Logged out successfully" });

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.REFRESH_TOKEN_SECRET);
    } catch {
      res.clearCookie("refreshToken");
      return res.status(200).json({ message: "Logged out successfully" });
    }

    const user = await User.findById(decoded.id);
    if (user) {
      // Only revoke this device's token, leave other devices active
      user.refreshTokens = (user.refreshTokens || []).filter(t => t !== token);
      await user.save({ validateBeforeSave: false });
    }

    res.clearCookie("refreshToken");
    return res.status(200).json({ message: "Logged out successfully" });
  } catch (err) {
    logger.error(`[Logout] Error: ${err.stack}`);
    return res.status(500).json({ message: "Failed to logout" });
  }
};

/********************************************************************
 * FORGOT‑PASSWORD (send reset link)
 *******************************************************************/
module.exports.forgetpassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      const e = ERRORS.AUTH.RESET_EMAIL_REQUIRED;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    const user = await User.findOne({ email });
    if (!user) {
      const e = ERRORS.AUTH.RESET_USER_NOT_FOUND;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    user.resetToken = crypto.randomBytes(32).toString("hex");
    user.resetTokenExpiration = Date.now() + 3600000; // 1 h
    await user.save({ validateBeforeSave: false });
    logger.info(`[ForgetPassword] Reset token created for: ${email}`);

    const transporter = nodemailer.createTransport({
      service: "gmail",
      port: 587,
      secure: false,
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
    });

    const resetLink = `${process.env.SERVER_BACKEND}/verifytoken?token=${user.resetToken}`;

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: email,
      subject: "Password Reset Request",
      html: `
        <h2>Password Reset Request</h2>
        <p>Hi ${user.username},</p>
        <p>Click the button below to reset your password (valid for 1 hour):</p>
        <p style="text-align:center;margin:30px 0;">
          <a href="${resetLink}" style="background:#4CAF50;color:#fff;padding:12px 20px;text-decoration:none;border-radius:5px;">Reset Password</a>
        </p>
        <p>If that doesn't work, copy and paste this URL into your browser:</p>
        <p><a href="${resetLink}">${resetLink}</a></p>
      `,
    });

    logger.info(`[ForgetPassword] Reset email sent to: ${email}`);
    return res.status(200).json({ success: true, message: "Password reset link sent to your email." });
  } catch (err) {
    logger.error(`[ForgetPassword] Error: ${err.stack}`);
    const e = ERRORS.SERVER.INTERNAL;
    return res.status(e.status).json({ success: false, code: e.code, message: e.message });
  }
};

/********************************************************************
 * VERIFY RESET TOKEN (redirect to front‑end form)
 *******************************************************************/
module.exports.verifyResetToken = async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) {
      const e = ERRORS.AUTH.RESET_TOKEN_MISSING;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    const user = await User.findOne({
      resetToken: token,
      resetTokenExpiration: { $gt: Date.now() },
    });
    if (!user) {
      const e = ERRORS.AUTH.RESET_TOKEN_INVALID;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    logger.info(`[VerifyResetToken] Valid reset token for: ${user.email}`);
    return res.redirect(`${process.env.SERVER_FRONTEND}/newpassword?token=${token}`);
  } catch (err) {
    logger.error(`[VerifyResetToken] Error: ${err.stack}`);
    const e = ERRORS.SERVER.INTERNAL;
    return res.status(e.status).json({ success: false, code: e.code, message: e.message });
  }
};

/********************************************************************
 * RESET PASSWORD
 *******************************************************************/
module.exports.resetPassword = async (req, res) => {
  try {
    const { token } = req.query;
    const { newPassword } = req.body;

    if (!token || !newPassword) {
      const e = ERRORS.AUTH.RESET_MISSING_FIELDS;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    const user = await User.findOne({
      resetToken: token,
      resetTokenExpiration: { $gt: Date.now() },
    });
    if (!user) {
      const e = ERRORS.AUTH.RESET_TOKEN_INVALID;
      return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.resetToken = undefined;
    user.resetTokenExpiration = undefined;
    await user.save();

    logger.info(`[ResetPassword] Password reset for: ${user.email}`);
    return res.status(200).json({ success: true, message: "Password has been reset successfully" });
  } catch (err) {
    logger.error(`[ResetPassword] Error: ${err.stack}`);
    const e = ERRORS.SERVER.INTERNAL;
    return res.status(e.status).json({ success: false, code: e.code, message: e.message });
  }
};
module.exports.checkVerificationStatus = async (req, res) => {
  try {
    const { email } = req.query;
    if (!email || typeof email !== "string") {
      return res.status(400).json({ success: false, message: "Email is required" });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() }, "emailVerified");
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    // Only the verification flag (no profile data) — this endpoint is public.
    return res.json({ success: true, emailVerified: user.emailVerified });
  } catch (err) {
    logger.error(`[CheckVerification] Error: ${err.stack}`);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};
