"use strict";

const mongoose = require("mongoose");

const { Schema } = mongoose;

const addressSchema = new Schema({
  label: { type: String, trim: true, maxlength: 40, required: true },
  recipient: { type: String, trim: true, maxlength: 80, required: true },
  address: { type: String, trim: true, maxlength: 500, required: true },
  phone: { type: String, trim: true, maxlength: 24, required: true },
  city: { type: String, trim: true, maxlength: 100, required: true },
  postalCode: { type: String, trim: true, maxlength: 16, required: true },
  type: { type: String, enum: ["Home", "Work", "Other"], default: "Home" },
  isDefault: { type: Boolean, default: false }
}, { timestamps: true });

const cartItemSchema = new Schema({
  productId: { type: String, trim: true, required: true },
  quantity: { type: Number, min: 1, max: 99, required: true }
}, { _id: false });

const userSchema = new Schema({
  name: { type: String, trim: true, minlength: 2, maxlength: 80, required: true },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, required: true, unique: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  phone: { type: String, trim: true, maxlength: 24, required: true },
  role: { type: String, enum: ["customer", "admin", "employee", "delivery"], default: "customer", index: true },
  cart: { type: [cartItemSchema], default: [] },
  cartOfferCode: { type: String, default: null },
  addresses: { type: [addressSchema], default: [] }
}, { timestamps: true });

const productSchema = new Schema({
  slug: { type: String, trim: true, lowercase: true, required: true, unique: true, index: true },
  name: { type: String, trim: true, maxlength: 120, required: true },
  restaurant: { type: String, trim: true, maxlength: 120, required: true, index: true },
  category: { type: String, trim: true, maxlength: 80, required: true, index: true },
  description: { type: String, trim: true, maxlength: 400, default: "" },
  pricePaise: { type: Number, min: 1, required: true },
  image: { type: String, default: "" },
  vegetarian: { type: Boolean, default: true },
  rating: { type: Number, min: 0, max: 5, default: 4.7 },
  featured: { type: Boolean, default: false },
  available: { type: Boolean, default: true, index: true }
}, { timestamps: true });

productSchema.index({ name: "text", restaurant: "text", category: "text", description: "text" });

const orderItemSchema = new Schema({
  productId: { type: String, required: true },
  name: { type: String, required: true },
  restaurant: { type: String, required: true },
  pricePaise: { type: Number, min: 1, required: true },
  quantity: { type: Number, min: 1, max: 99, required: true },
  image: { type: String, default: "" }
}, { _id: false });

const orderSchema = new Schema({
  orderNumber: { type: String, required: true, unique: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  customerName: { type: String, required: true },
  customerEmail: { type: String, required: true },
  status: { type: String, enum: ["confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"], default: "confirmed", index: true },
  paymentMethod: { type: String, enum: ["cod"], default: "cod" },
  delivery: {
    address: { type: String, required: true },
    phone: { type: String, required: true },
    instructions: { type: String, default: "" }
  },
  items: { type: [orderItemSchema], required: true },
  offerCode: { type: String, default: null },
  totals: {
    subtotalPaise: { type: Number, required: true },
    discountPaise: { type: Number, required: true },
    deliveryFeePaise: { type: Number, required: true },
    taxPaise: { type: Number, required: true },
    totalPaise: { type: Number, required: true }
  }
}, { timestamps: true });

orderSchema.index({ userId: 1, createdAt: -1 });

const offerSchema = new Schema({
  code: { type: String, uppercase: true, trim: true, required: true, unique: true },
  name: { type: String, required: true },
  description: { type: String, required: true },
  discount_type: { type: String, enum: ["fixed", "percent", "free_delivery"], required: true },
  discount_value: { type: Number, default: 0 },
  max_discount_paise: { type: Number, default: 0 },
  minimum_subtotal_paise: { type: Number, default: 0 },
  eligible_category: { type: String, default: null },
  first_order_only: { type: Boolean, default: false },
  active: { type: Boolean, default: true }
});

module.exports = {
  User: mongoose.models.User || mongoose.model("User", userSchema),
  Product: mongoose.models.Product || mongoose.model("Product", productSchema),
  Order: mongoose.models.Order || mongoose.model("Order", orderSchema),
  Offer: mongoose.models.Offer || mongoose.model("Offer", offerSchema)
};
