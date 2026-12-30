
const crypto = require("crypto");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const { sendEmailChangeVerificationEmail } = require("../services/emailService");
const getFrontendUrl = require("../utils/frontendUrl");

const EMAIL_CHANGE_TTL_MS = 30 * 60 * 1000;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const getEmailChangeEmailFailureMessage = (error) => {
  if (error.message === "Email SMTP configuration is missing.") {
    return "SMTP configuration is incomplete. Set SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS in backend/.env, then restart the backend.";
  }

  if (error.message === "Invalid SMTP port configuration.") {
    return "SMTP_PORT must be a valid port number, usually 587 for Gmail or 465 for SSL.";
  }

  if (error.code === "EAUTH" || error.responseCode === 535) {
    return "SMTP authentication failed. For Gmail, use a Google App Password instead of your normal account password.";
  }

  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS"].includes(error.code)) {
    return "Could not connect to the SMTP server. Check SMTP_HOST, SMTP_PORT, network access, and try again.";
  }

  return "The verification email could not be sent. Check the backend terminal for details.";
};

// @desc    Get logged-in user's profile
// @route   GET /api/users/profile
// @access  Private
const getUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    res.status(200).json({
      success: true,
      user
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch profile.",
      error: error.message
    });
  }
};

// @desc    Update logged-in user's profile
// @route   PUT /api/users/profile
// @access  Private
const updateUserProfile = async (req, res) => {
  try {
    const { name, phone, whatsapp, city, bio, profileImage } = req.body;

    if (
      (name !== undefined &&
        (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 50)) ||
      (phone !== undefined &&
        (typeof phone !== "string" || phone.trim().length < 7 || phone.trim().length > 20)) ||
      (whatsapp !== undefined &&
        (typeof whatsapp !== "string" ||
          (whatsapp.trim().length > 0 && whatsapp.trim().length < 7) ||
          whatsapp.trim().length > 20)) ||
      (city !== undefined &&
        (typeof city !== "string" || city.trim().length > 100)) ||
      (bio !== undefined &&
        (typeof bio !== "string" || bio.trim().length > 500)) ||
      (profileImage !== undefined && typeof profileImage !== "string")
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid profile details."
      });
    }

    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    if (name !== undefined) user.name = name.trim();
    if (phone !== undefined) user.phone = phone.trim();
    if (whatsapp !== undefined) user.whatsapp = whatsapp.trim();
    if (city !== undefined) user.city = city.trim();
    if (bio !== undefined) user.bio = bio.trim();
    if (profileImage !== undefined) user.profileImage = profileImage;

    await user.save();

    res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to update profile.",
      error: error.message
    });
  }
};

// @desc    Change account password
// @route   PATCH /api/users/change-password
// @access  Private
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      !currentPassword.trim() ||
      newPassword.length < 8 ||
      newPassword.length > 100 ||
      !/[A-Za-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      return res.status(400).json({
        success: false,
        message: "Provide your current password and a new password of at least 8 characters containing a letter and a number."
      });
    }

    const user = await User.findById(req.user._id).select("+password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);

    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect."
      });
    }

    user.password = newPassword;
    await user.save();

    res.status(200).json({
      success: true,
      message: "Password changed successfully."
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to change password.",
      error: error.message
    });
  }
};

// @desc    Request an email address change (sends verification link)
// @route   POST /api/users/email-change/request
// @access  Private
const requestEmailChange = async (req, res) => {
  try {
    const { currentPassword, newEmail } = req.body;

    const email =
      typeof newEmail === "string" ? newEmail.toLowerCase().trim() : "";

    if (
      typeof currentPassword !== "string" ||
      !currentPassword ||
      !EMAIL_REGEX.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Provide your current password and a valid new email address."
      });
    }

    const user = await User.findById(req.user._id).select("+password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);

    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect."
      });
    }

    if (email === String(user.email || "").toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: "The new email address is the same as your current email."
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "This email address is already registered."
      });
    }

    const token = crypto.randomBytes(32).toString("hex");

    user.pendingEmail = email;
    user.emailChangeTokenHash = hashToken(token);
    user.emailChangeExpires = new Date(Date.now() + EMAIL_CHANGE_TTL_MS);
    await user.save();

    const verificationUrl = `${getFrontendUrl()}/verify-email-change/${token}`;

    try {
      await sendEmailChangeVerificationEmail(email, verificationUrl, user.name);
    } catch (emailError) {
      user.pendingEmail = "";
      user.emailChangeTokenHash = undefined;
      user.emailChangeExpires = undefined;
      await user.save();

      console.error("Email Change Verification Email Error:", emailError.message);
      return res.status(503).json({
        success: false,
        message: getEmailChangeEmailFailureMessage(emailError)
      });
    }

    return res.status(200).json({
      success: true,
      message: "Verification link sent. Check the new email address to confirm the change."
    });
  } catch (error) {
    console.error("Email Change Request Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to process the email change request."
    });
  }
};

module.exports = {
  getUserProfile,
  updateUserProfile,
  changePassword,
  requestEmailChange
};
