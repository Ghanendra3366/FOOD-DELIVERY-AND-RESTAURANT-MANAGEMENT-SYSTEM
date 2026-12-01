"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readConfig } = require("./config");
const { calculateTotals } = require("./order-totals");
const {
  validateAddress,
  validateCartItem,
  validateLogin,
  validateOfferCode,
  validatePasswordChange,
  validateProfile,
  validateRegistration,
  validateReview,
  validateSavedAddress,
  validateSupportTicket
} = require("./validation");

const baseEnvironment = {
  NODE_ENV: "development",
  PORT: "3000",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  SESSION_SECRET: "a-session-secret-with-at-least-thirty-two-bytes"
};

test("configuration requires a strong session secret and HTTPS in production", () => {
  assert.throws(() => readConfig({ ...baseEnvironment, SESSION_SECRET: "short" }), /at least 32 bytes/);
  assert.throws(() => readConfig({
    ...baseEnvironment,
    NODE_ENV: "production",
    SESSION_COOKIE_SECURE: "true",
    APP_ORIGIN: "http://example.test"
  }), /HTTPS in production/);
  const config = readConfig({
    ...baseEnvironment,
    NODE_ENV: "production",
    SESSION_COOKIE_SECURE: "true",
    APP_ORIGIN: "https://example.test"
  });
  assert.equal(config.cookieSecure, true);
  assert.equal(config.appOrigin, "https://example.test");
});

test("registration normalizes identity and rejects weak passwords and invalid phone numbers", () => {
  const valid = validateRegistration({
    name: "  Customer Name  ",
    email: "  CUSTOMER@example.test ",
    password: "a-long-password",
    phone: "+91 90000 00000"
  });
  assert.deepEqual(valid.errors, {});
  assert.equal(valid.value.name, "Customer Name");
  assert.equal(valid.value.email, "customer@example.test");
  assert.ok(validateRegistration({
    name: "A",
    email: "not-an-email",
    password: "short",
    phone: "x"
  }).errors.password);
});

test("login rejects missing or oversized credentials and never accepts a client role", () => {
  assert.equal(validateLogin({ email: "invalid", password: "secret" }), null);
  assert.equal(validateLogin({ email: "user@example.test", password: "x".repeat(73) }), null);
  assert.deepEqual(validateLogin({
    email: " USER@example.test ",
    password: "password",
    role: "admin",
    remember: true
  }), { email: "user@example.test", password: "password", role: "admin", remember: true });
  assert.equal(validateLogin({
    email: "user@example.test",
    password: "password",
    role: "root"
  }), null);
});

test("cart and checkout accept only validated identifiers, quantities, address, and cash payment", () => {
  assert.deepEqual(validateCartItem({ productId: "butter-chicken" }), { productId: "butter-chicken", quantity: 1 });
  assert.equal(validateCartItem({ productId: "../users", quantity: 1 }), null);
  assert.equal(validateCartItem({ productId: "butter-chicken", quantity: 100 }), null);
  assert.deepEqual(validateAddress({
    address: "12 Market Road, Demo City",
    phone: "+91 90000 00000",
    paymentMethod: "cod"
  }), {
    address: "12 Market Road, Demo City",
    phone: "+91 90000 00000",
    instructions: "",
    paymentMethod: "cod"
  });
  assert.equal(validateAddress({
    address: "12 Market Road, Demo City",
    phone: "+91 90000 00000",
    paymentMethod: "card"
  }), null);
});

test("server-side totals apply discounts at the threshold and use integer paise", () => {
  assert.deepEqual(calculateTotals([
    { pricePaise: 34900, quantity: 1 },
    { pricePaise: 27900, quantity: 1 }
  ]), {
    subtotalPaise: 62800,
    discountPaise: 5000,
    deliveryFeePaise: 2900,
    taxPaise: 2890,
    totalPaise: 63590
  });
  assert.deepEqual(calculateTotals([]), {
    subtotalPaise: 0,
    discountPaise: 0,
    deliveryFeePaise: 0,
    taxPaise: 0,
    totalPaise: 0
  });
});

test("customer feature forms reject malformed identity and ownership-related inputs", () => {
  assert.deepEqual(validateProfile({
    name: " Customer ",
    email: "CUSTOMER@example.test",
    phone: "+91 90000 00000"
  }).value, {
    name: "Customer",
    email: "customer@example.test",
    phone: "+91 90000 00000"
  });
  assert.ok(validateProfile({ name: "x", email: "invalid", phone: "x" }).errors.email);
  assert.ok(validatePasswordChange({ currentPassword: "old", newPassword: "short" }).errors.newPassword);
  assert.equal(validateSavedAddress({
    label: "Home",
    recipient: "Customer",
    address: "12 Market Road, Demo City",
    phone: "+91 90000 00000",
    city: "Demo City",
    postalCode: "560001",
    type: "Home",
    isDefault: true
  }).errors.postalCode, undefined);
  assert.equal(validateSavedAddress({ postalCode: "../../x" }).errors.postalCode, "Enter a valid postal code.");
  assert.equal(validateReview({ productId: "item", rating: 5, body: "Very good food" }).rating, 5);
  assert.equal(validateReview({ productId: "item", rating: 6, body: "Very good food" }), null);
  assert.equal(validateSupportTicket({ category: "Other", message: "Please contact me about an order." }).orderId, null);
  assert.equal(validateSupportTicket({ category: "Other", message: "help", orderId: "../orders" }), null);
  assert.equal(validateOfferCode(" spice20 "), "SPICE20");
  assert.equal(validateOfferCode("../invalid"), null);
});

test("promotional totals apply only the eligible item discount and free delivery", () => {
  const items = [
    { pricePaise: 34900, quantity: 1, category: "Indian" },
    { pricePaise: 27900, quantity: 1, category: "Burgers" }
  ];
  assert.equal(calculateTotals(items, {
    discount_type: "percent",
    discount_value: 20,
    max_discount_paise: 15000,
    eligible_category: "Indian"
  }).discountPaise, 11980);
  assert.equal(calculateTotals(items, {
    discount_type: "free_delivery",
    eligible_category: null
  }).deliveryFeePaise, 0);
});
