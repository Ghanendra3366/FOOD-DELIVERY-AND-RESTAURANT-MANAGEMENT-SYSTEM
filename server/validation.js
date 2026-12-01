"use strict";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{6,19}$/;
const ACCOUNT_ROLES = new Set(["customer", "admin", "employee", "delivery"]);

function validateEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}

function validateRegistration(body) {
  const errors = {};
  const name = typeof body.name === "string" ? body.name.trim().normalize("NFC") : "";
  const email = validateEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";

  if (name.length < 2 || name.length > 80) errors.name = "Enter a name between 2 and 80 characters.";
  if (!email) errors.email = "Enter a valid email address.";
  if (Buffer.byteLength(password, "utf8") < 12 || Buffer.byteLength(password, "utf8") > 72) {
    errors.password = "Use a password between 12 and 72 bytes.";
  }
  if (!PHONE_PATTERN.test(phone)) errors.phone = "Enter a valid phone number.";

  return {
    errors,
    value: { name, email, password, phone }
  };
}

function validateLogin(body) {
  const email = validateEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const role = body.role === undefined ? "customer" : body.role;
  if (!email || password.length === 0 || Buffer.byteLength(password, "utf8") > 72 || !ACCOUNT_ROLES.has(role)) {
    return null;
  }
  return {
    email,
    password,
    role,
    remember: body.remember === true
  };
}

function validateCartItem(body) {
  if (!body || typeof body.productId !== "string" || !/^[a-z0-9-]{1,80}$/.test(body.productId)) return null;
  const quantity = body.quantity === undefined ? 1 : Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
  return { productId: body.productId, quantity };
}

function validateAddress(body) {
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const instructions = typeof body.instructions === "string" ? body.instructions.trim() : "";
  if (address.length < 8 || address.length > 500) return null;
  if (!PHONE_PATTERN.test(phone)) return null;
  if (instructions.length > 500) return null;
  if (body.paymentMethod !== undefined && body.paymentMethod !== "cod") return null;
  return { address, phone, instructions, paymentMethod: "cod" };
}

function validateProfile(body) {
  const name = typeof body.name === "string" ? body.name.trim().normalize("NFC") : "";
  const email = validateEmail(body.email);
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const errors = {};
  if (name.length < 2 || name.length > 80) errors.name = "Enter a name between 2 and 80 characters.";
  if (!email) errors.email = "Enter a valid email address.";
  if (!PHONE_PATTERN.test(phone)) errors.phone = "Enter a valid phone number.";
  return { errors, value: { name, email, phone } };
}

function validatePasswordChange(body) {
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  const errors = {};
  if (!currentPassword || Buffer.byteLength(currentPassword, "utf8") > 72) {
    errors.currentPassword = "Enter your current password.";
  }
  if (Buffer.byteLength(newPassword, "utf8") < 12 || Buffer.byteLength(newPassword, "utf8") > 72) {
    errors.newPassword = "Use a password between 12 and 72 bytes.";
  }
  return { errors, value: { currentPassword, newPassword } };
}

function validateSavedAddress(body) {
  const label = typeof body.label === "string" ? body.label.trim() : "";
  const recipient = typeof body.recipient === "string" ? body.recipient.trim().normalize("NFC") : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const city = typeof body.city === "string" ? body.city.trim().normalize("NFC") : "";
  const postalCode = typeof body.postalCode === "string" ? body.postalCode.trim() : "";
  const type = body.type;
  const errors = {};
  if (label.length < 2 || label.length > 40) errors.label = "Enter a label between 2 and 40 characters.";
  if (recipient.length < 2 || recipient.length > 80) errors.recipient = "Enter a recipient name.";
  if (address.length < 8 || address.length > 500) errors.address = "Enter an address between 8 and 500 characters.";
  if (!PHONE_PATTERN.test(phone)) errors.phone = "Enter a valid phone number.";
  if (city.length < 2 || city.length > 100) errors.city = "Enter a city.";
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{1,14}$/.test(postalCode)) errors.postalCode = "Enter a valid postal code.";
  if (!["Home", "Work", "Other"].includes(type)) errors.type = "Choose a valid address type.";
  return {
    errors,
    value: { label, recipient, address, phone, city, postalCode, type, isDefault: body.isDefault === true }
  };
}

function validateReview(body) {
  const productId = typeof body.productId === "string" ? body.productId : "";
  const rating = Number(body.rating);
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!/^[a-z0-9-]{1,80}$/.test(productId)) return null;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  if (text.length < 5 || text.length > 1000) return null;
  return { productId, rating, body: text };
}

function validateSupportTicket(body) {
  const category = body.category;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const orderId = body.orderId === undefined || body.orderId === "" ? null : body.orderId;
  if (!["Order", "Delivery", "Payment", "Account", "Food quality", "Other"].includes(category)) return null;
  if (message.length < 10 || message.length > 2000) return null;
  if (orderId !== null && (typeof orderId !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId))) {
    return null;
  }
  return { category, message, orderId };
}

function validateOfferCode(value) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9-]{2,32}$/.test(code) ? code : null;
}

module.exports = {
  validateAddress,
  ACCOUNT_ROLES,
  validateCartItem,
  validateEmail,
  validateLogin,
  validateOfferCode,
  validatePasswordChange,
  validateProfile,
  validateRegistration,
  validateReview,
  validateSavedAddress,
  validateSupportTicket
};
