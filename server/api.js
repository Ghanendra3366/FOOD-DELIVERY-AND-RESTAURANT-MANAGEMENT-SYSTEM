"use strict";

const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const { calculateTotals } = require("./order-totals");
const { ensureCatalog } = require("./catalog");
const { connectDatabase } = require("./mongo");
const { User, Product, Order, Offer } = require("./models");
const {
  validateAddress,
  validateEmail,
  validateLogin,
  validateOfferCode,
  validatePasswordChange,
  validateProfile,
  validateRegistration,
  validateSavedAddress
} = require("./validation");

const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const ORDER_STATUSES = new Set(["confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"]);
const DUMMY_PASSWORD_HASH = bcrypt.hash("unmatched-login-attempt", 12);

class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

function publicUser(user) {
  return user ? {
    id: String(user._id || user.id),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role
  } : null;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function createApiRouter({ config }) {
  const api = express.Router();
  const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false });
  const passwordLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });

  api.use(async (req, res, next) => {
    if (!config.mongoUri) return next(new HttpError(503, "MongoDB is not connected yet."));
    try {
      await connectDatabase(config.mongoUri);
      next();
    } catch (error) {
      next(error);
    }
  });

  api.get("/health", async (req, res) => {
    await mongoose.connection.db.admin().ping();
    res.json({ status: "ok", database: "connected" });
  });

  api.get("/csrf-token", (req, res, next) => {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
    req.session.save(error => error ? next(error) : res.json({ token: req.session.csrfToken }));
  });

  api.get("/auth/me", async (req, res) => {
    const user = req.session.userId ? await User.findById(req.session.userId) : null;
    if (!user) req.session.userId = null;
    res.json({ user: publicUser(user) });
  });

  api.post("/auth/register", registerLimiter, async (req, res, next) => {
    const { errors, value } = validateRegistration(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));
    try {
      const user = await User.create({
        name: value.name,
        email: value.email,
        phone: value.phone,
        passwordHash: await bcrypt.hash(value.password, 12),
        role: "customer"
      });
      await establishSession(req, user, req.body.remember === true);
      res.status(201).json({ user: publicUser(user) });
    } catch (error) {
      if (error.code === 11000) return next(new HttpError(409, "An account with this email already exists."));
      next(error);
    }
  });

  api.post("/auth/login", loginLimiter, async (req, res, next) => {
    const credentials = validateLogin(req.body || {});
    if (!credentials) return next(new HttpError(400, "Enter a valid email address and password."));
    const email = validateEmail(credentials.email);
    const user = await User.findOne({ email, role: credentials.role }).select("+passwordHash");
    const passwordMatches = await bcrypt.compare(credentials.password, user ? user.passwordHash : await DUMMY_PASSWORD_HASH);
    if (!user || !passwordMatches) return next(new HttpError(401, "Email or password is incorrect."));
    await establishSession(req, user, credentials.remember);
    res.json({ user: publicUser(user) });
  });

  api.post("/auth/logout", (req, res, next) => {
    req.session.destroy(error => {
      if (error) return next(error);
      res.clearCookie(config.cookieName, cookieOptions(config, false));
      res.status(204).end();
    });
  });

  api.get("/products", async (req, res) => {
    await ensureCatalog();
    const filter = { available: true };
    const category = typeof req.query.category === "string" ? req.query.category.trim().slice(0, 80) : "";
    const query = typeof req.query.query === "string" ? req.query.query.trim().slice(0, 100) : "";
    const restaurant = typeof req.query.restaurant === "string" ? req.query.restaurant.trim().slice(0, 120) : "";
    if (category && category !== "All") filter.category = category;
    if (restaurant) filter.restaurant = restaurant;
    if (query) {
      const expression = new RegExp(escapeRegex(query), "i");
      filter.$or = [{ name: expression }, { restaurant: expression }, { category: expression }, { description: expression }];
    }
    const products = await Product.find(filter).sort({ featured: -1, restaurant: 1, name: 1 }).limit(100).lean();
    res.json({ items: products.map(serializeProduct) });
  });

  api.get("/offers", async (req, res) => {
    await ensureCatalog();
    const offers = await Offer.find({ active: true }).sort({ code: 1 }).lean();
    res.json({ offers: offers.map(offer => ({
      code: offer.code,
      name: offer.name,
      description: offer.description,
      minimumSubtotalPaise: offer.minimum_subtotal_paise,
      eligibleCategory: offer.eligible_category,
      firstOrderOnly: offer.first_order_only,
      discountType: offer.discount_type
    })) });
  });

  api.get("/profile", requireCustomer, async (req, res) => {
    res.json({ profile: serializeProfile(req.user) });
  });

  api.patch("/profile", requireCustomer, async (req, res, next) => {
    const { errors, value } = validateProfile(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));
    try {
      req.user.name = value.name;
      req.user.email = value.email;
      req.user.phone = value.phone;
      await req.user.save();
      res.json({ profile: serializeProfile(req.user) });
    } catch (error) {
      if (error.code === 11000) return next(new HttpError(409, "An account with this email already exists."));
      next(error);
    }
  });

  api.post("/profile/password", requireCustomer, passwordLimiter, async (req, res, next) => {
    const { errors, value } = validatePasswordChange(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the password fields.", errors));
    const user = await User.findById(req.user.id).select("+passwordHash");
    if (!user || !await bcrypt.compare(value.currentPassword, user.passwordHash)) {
      return next(new HttpError(400, "Your current password is incorrect."));
    }
    user.passwordHash = await bcrypt.hash(value.newPassword, 12);
    await user.save();
    req.session.regenerate(error => {
      if (error) return next(error);
      req.session.userId = String(user._id);
      req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
      req.session.save(saveError => saveError ? next(saveError) : res.status(204).end());
    });
  });

  api.get("/addresses", requireCustomer, (req, res) => {
    const addresses = [...req.user.addresses].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.createdAt - a.createdAt);
    res.json({ addresses });
  });

  api.post("/addresses", requireCustomer, async (req, res, next) => {
    const { errors, value } = validateSavedAddress(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));
    if (req.user.addresses.length >= 10) return next(new HttpError(409, "You can save up to 10 addresses."));
    const isDefault = value.isDefault || req.user.addresses.length === 0;
    if (isDefault) req.user.addresses.forEach(address => { address.isDefault = false; });
    req.user.addresses.push({ ...value, isDefault });
    await req.user.save();
    res.status(201).json({ address: req.user.addresses.at(-1) });
  });

  api.patch("/addresses/:id", requireCustomer, async (req, res, next) => {
    const address = req.user.addresses.id(req.params.id);
    if (!address) return next(new HttpError(404, "Address not found."));
    const { errors, value } = validateSavedAddress(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));
    const isDefault = value.isDefault || address.isDefault;
    if (isDefault) req.user.addresses.forEach(item => { item.isDefault = false; });
    Object.assign(address, value, { isDefault });
    await req.user.save();
    res.json({ address });
  });

  api.post("/addresses/:id/default", requireCustomer, async (req, res, next) => {
    const address = req.user.addresses.id(req.params.id);
    if (!address) return next(new HttpError(404, "Address not found."));
    req.user.addresses.forEach(item => { item.isDefault = String(item._id) === String(address._id); });
    await req.user.save();
    res.status(204).end();
  });

  api.delete("/addresses/:id", requireCustomer, async (req, res, next) => {
    const address = req.user.addresses.id(req.params.id);
    if (!address) return next(new HttpError(404, "Address not found."));
    const wasDefault = address.isDefault;
    address.deleteOne();
    if (wasDefault && req.user.addresses.length) {
      req.user.addresses.sort((a, b) => b.createdAt - a.createdAt);
      req.user.addresses[0].isDefault = true;
    }
    await req.user.save();
    res.status(204).end();
  });

  api.get("/cart", requireCustomer, async (req, res) => {
    res.json(await readCartState(req.user));
  });

  api.post("/cart/merge", requireCustomer, async (req, res, next) => {
    const entries = req.body && req.body.items;
    if (!Array.isArray(entries) || entries.length > 30) return next(new HttpError(400, "Choose valid items to move into your bag."));
    const combined = new Map();
    for (const entry of entries) {
      const item = normalizeCartItem(entry);
      if (!item) return next(new HttpError(400, "Choose valid items to move into your bag."));
      const quantity = (combined.get(item.productId) || 0) + item.quantity;
      if (quantity > 99) return next(new HttpError(400, "An item quantity cannot exceed 99."));
      combined.set(item.productId, quantity);
    }
    if (!combined.size) return res.json(await readCartState(req.user));

    const productIds = [...combined.keys()];
    const products = await Product.find({ slug: { $in: productIds }, available: true }).lean();
    if (products.length !== productIds.length) return next(new HttpError(409, "One or more saved items are no longer available."));
    const currentItems = await getCartProducts(req.user);
    const restaurants = new Set([...currentItems.map(item => item.restaurant), ...products.map(product => product.restaurant)]);
    if (restaurants.size > 1) return next(new HttpError(409, "Your bag can include food from one kitchen at a time."));

    for (const [productId, quantity] of combined) {
      const existing = req.user.cart.find(item => item.productId === productId);
      if (existing) existing.quantity = Math.min(99, existing.quantity + quantity);
      else req.user.cart.push({ productId, quantity });
    }
    await req.user.save();
    res.json(await readCartState(req.user));
  });

  api.post("/cart/items", requireCustomer, async (req, res, next) => {
    const item = normalizeCartItem(req.body || {});
    if (!item) return next(new HttpError(400, "Choose a valid food item and quantity."));
    const product = await Product.findOne({ slug: item.productId, available: true }).lean();
    if (!product) return next(new HttpError(404, "This food item is not available."));
    const currentRestaurant = await getCartProducts(req.user);
    if (currentRestaurant.length && currentRestaurant[0].restaurant !== product.restaurant) {
      return next(new HttpError(409, "Your cart can contain items from one restaurant at a time."));
    }
    const existing = req.user.cart.find(entry => entry.productId === item.productId);
    if (existing) existing.quantity = Math.min(99, existing.quantity + item.quantity);
    else req.user.cart.push(item);
    await req.user.save();
    res.json(await readCartState(req.user));
  });

  api.patch("/cart/items/:productId", requireCustomer, async (req, res, next) => {
    const item = normalizeCartItem({ productId: req.params.productId, quantity: req.body && req.body.quantity });
    if (!item) return next(new HttpError(400, "Choose a valid item quantity."));
    const existing = req.user.cart.find(entry => entry.productId === item.productId);
    if (!existing) return next(new HttpError(404, "This item is no longer in your cart."));
    existing.quantity = item.quantity;
    await req.user.save();
    res.json(await readCartState(req.user));
  });

  api.delete("/cart/items/:productId", requireCustomer, async (req, res, next) => {
    req.user.cart = req.user.cart.filter(entry => entry.productId !== req.params.productId);
    await req.user.save();
    res.json(await readCartState(req.user));
  });

  api.post("/cart/offer", requireCustomer, async (req, res, next) => {
    const code = validateOfferCode(req.body && req.body.code);
    if (!code) return next(new HttpError(400, "Enter a valid offer code."));
    const offer = await Offer.findOne({ code, active: true }).lean();
    if (!offer) return next(new HttpError(404, "This offer code is not available."));
    const items = await getCartProducts(req.user);
    const previousOrder = await Order.exists({ userId: req.user._id });
    const eligibilityError = offerEligibilityError(offer, items, Boolean(previousOrder));
    if (eligibilityError) return next(new HttpError(400, eligibilityError));
    req.user.cartOfferCode = code;
    await req.user.save();
    res.json(await readCartState(req.user));
  });

  api.delete("/cart/offer", requireCustomer, async (req, res) => {
    req.user.cartOfferCode = null;
    await req.user.save();
    res.json(await readCartState(req.user));
  });

  api.post("/orders", requireCustomer, async (req, res, next) => {
    const delivery = validateAddress(req.body || {});
    if (!delivery) return next(new HttpError(400, "Check the delivery address and phone number."));
    const mongoSession = await mongoose.startSession();
    let createdOrder;
    try {
      await mongoSession.withTransaction(async () => {
        const user = await User.findById(req.user._id).session(mongoSession);
        if (!user || !user.cart.length) throw new HttpError(409, "Your cart is empty. Add an item before checkout.");
        const products = await Product.find({ slug: { $in: user.cart.map(entry => entry.productId) }, available: true }).session(mongoSession).lean();
        const bySlug = new Map(products.map(product => [product.slug, product]));
        const items = user.cart.flatMap(entry => {
          const product = bySlug.get(entry.productId);
          return product ? [{
            productId: product.slug,
            name: product.name,
            restaurant: product.restaurant,
            pricePaise: product.pricePaise,
            quantity: entry.quantity,
            image: product.image
          }] : [];
        });
        if (!items.length) throw new HttpError(409, "Your cart items are no longer available.");
        const offer = user.cartOfferCode ? await Offer.findOne({ code: user.cartOfferCode, active: true }).session(mongoSession).lean() : null;
        const previousOrder = await Order.exists({ userId: user._id }).session(mongoSession);
        const eligibilityError = offer ? offerEligibilityError(offer, items, Boolean(previousOrder)) : null;
        if (eligibilityError) throw new HttpError(409, eligibilityError);
        const totals = calculateTotals(items, offer);
        createdOrder = await Order.create([{
          orderNumber: createOrderNumber(),
          userId: user._id,
          customerName: user.name,
          customerEmail: user.email,
          status: "confirmed",
          paymentMethod: delivery.paymentMethod,
          delivery: { address: delivery.address, phone: delivery.phone, instructions: delivery.instructions },
          items,
          offerCode: offer ? offer.code : null,
          totals
        }], { session: mongoSession }).then(result => result[0]);
        user.cart = [];
        user.cartOfferCode = null;
        await user.save({ session: mongoSession });
      });
    } finally {
      await mongoSession.endSession();
    }
    res.status(201).json({ order: serializeOrder(createdOrder) });
  });

  api.get("/orders", requireCustomer, async (req, res) => {
    const orders = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ orders: orders.map(serializeOrder) });
  });

  api.get("/orders/:id", requireCustomer, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) return next(new HttpError(404, "Order not found."));
    const order = await Order.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!order) return next(new HttpError(404, "Order not found."));
    res.json({ order: serializeOrder(order) });
  });

  api.get("/admin/orders", requireStaff, async (req, res) => {
    const orders = await Order.find({}).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ orders: orders.map(serializeOrder) });
  });

  api.get("/admin/products", requireAdmin, async (req, res) => {
    const products = await Product.find({}).sort({ available: -1, restaurant: 1, name: 1 }).lean();
    res.json({ products: products.map(serializeProduct) });
  });

  api.patch("/admin/orders/:id/status", requireStaff, async (req, res, next) => {
    const status = req.body && req.body.status;
    if (!ORDER_STATUSES.has(status)) return next(new HttpError(400, "Choose a valid order status."));
    if (!mongoose.isValidObjectId(req.params.id)) return next(new HttpError(404, "Order not found."));
    const order = await Order.findByIdAndUpdate(req.params.id, { status }, { new: true, runValidators: true }).lean();
    if (!order) return next(new HttpError(404, "Order not found."));
    res.json({ order: serializeOrder(order) });
  });

  api.post("/admin/products", requireAdmin, async (req, res, next) => {
    const product = validateProduct(req.body || {});
    if (!product) return next(new HttpError(400, "Complete all required product fields."));
    try {
      const created = await Product.create(product);
      res.status(201).json({ product: serializeProduct(created) });
    } catch (error) {
      if (error.code === 11000) return next(new HttpError(409, "A product with this slug already exists."));
      next(error);
    }
  });

  api.patch("/admin/products/:id", requireAdmin, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) return next(new HttpError(404, "Product not found."));
    const product = validateProduct(req.body || {});
    if (!product) return next(new HttpError(400, "Complete all required product fields."));
    try {
      const updated = await Product.findByIdAndUpdate(req.params.id, product, { new: true, runValidators: true }).lean();
      if (!updated) return next(new HttpError(404, "Product not found."));
      res.json({ product: serializeProduct(updated) });
    } catch (error) {
      if (error.code === 11000) return next(new HttpError(409, "A product with this slug already exists."));
      next(error);
    }
  });

  api.delete("/admin/products/:id", requireAdmin, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) return next(new HttpError(404, "Product not found."));
    const product = await Product.findByIdAndUpdate(req.params.id, { available: false }, { new: true });
    if (!product) return next(new HttpError(404, "Product not found."));
    res.status(204).end();
  });

  return api;
}

async function requireCustomer(req, res, next) {
  try {
    const user = req.session.userId ? await User.findById(req.session.userId) : null;
    if (!user || user.role !== "customer") return next(new HttpError(401, "Please log in to continue."));
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

async function requireStaff(req, res, next) {
  try {
    const user = req.session.userId ? await User.findById(req.session.userId) : null;
    if (!user || !["admin", "employee"].includes(user.role)) return next(new HttpError(403, "Staff access is required."));
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

async function requireAdmin(req, res, next) {
  try {
    const user = req.session.userId ? await User.findById(req.session.userId) : null;
    if (!user || user.role !== "admin") return next(new HttpError(403, "Administrator access is required."));
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

function establishSession(req, user, remember) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.userId = String(user._id);
      req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
      req.session.cookie.maxAge = remember ? SESSION_TTL_MS : null;
      req.session.save(saveError => saveError ? reject(saveError) : resolve());
    });
  });
}

function cookieOptions(config, maxAge) {
  return {
    httpOnly: true,
    secure: config.production,
    sameSite: "lax",
    path: "/",
    ...(maxAge ? { maxAge: SESSION_TTL_MS } : {})
  };
}

async function getCartProducts(user) {
  if (!user.cart.length) return [];
  const products = await Product.find({ slug: { $in: user.cart.map(item => item.productId) }, available: true }).lean();
  const bySlug = new Map(products.map(product => [product.slug, product]));
  return user.cart.flatMap(entry => {
    const product = bySlug.get(entry.productId);
    return product ? [{
      id: product.slug,
      name: product.name,
      restaurant: product.restaurant,
      category: product.category,
      pricePaise: product.pricePaise,
      image: product.image,
      quantity: entry.quantity
    }] : [];
  }).sort((a, b) => a.restaurant.localeCompare(b.restaurant) || a.name.localeCompare(b.name));
}

async function readCartState(user) {
  const items = await getCartProducts(user);
  let offer = user.cartOfferCode ? await Offer.findOne({ code: user.cartOfferCode, active: true }).lean() : null;
  let offerMessage = "";
  if (user.cartOfferCode && !offer) offerMessage = "The applied offer is no longer available and was removed.";
  if (offer) {
    const previousOrder = await Order.exists({ userId: user._id });
    offerMessage = offerEligibilityError(offer, items, Boolean(previousOrder)) || "";
  }
  if (offerMessage) {
    user.cartOfferCode = null;
    await user.save();
    offer = null;
  }
  return {
    items,
    offer: offer ? { code: offer.code, name: offer.name, description: offer.description, discountType: offer.discount_type } : null,
    offerMessage,
    totals: calculateTotals(items, offer)
  };
}

function offerEligibilityError(offer, items, hasPreviousOrders) {
  if (!items.length) return "Add an item to your cart before applying an offer.";
  const subtotal = items.reduce((sum, item) => sum + item.pricePaise * item.quantity, 0);
  if (subtotal < Number(offer.minimum_subtotal_paise || 0)) {
    return "This offer requires a minimum subtotal of ₹" + (Number(offer.minimum_subtotal_paise) / 100).toLocaleString("en-IN") + ".";
  }
  if (offer.first_order_only && hasPreviousOrders) return "This offer is available on your first order only.";
  if (offer.eligible_category && !items.some(item => item.category === offer.eligible_category)) {
    return "Add an item from the " + offer.eligible_category + " category to use this offer.";
  }
  return null;
}

function normalizeCartItem(body) {
  const productId = typeof body.productId === "string" ? body.productId : "";
  const quantity = body.quantity === undefined ? 1 : Number(body.quantity);
  if (!/^[a-z0-9-]{1,80}$/.test(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
  return { productId, quantity };
}

function serializeProduct(product) {
  return {
    id: product.slug,
    databaseId: String(product._id),
    slug: product.slug,
    name: product.name,
    restaurant: product.restaurant,
    category: product.category,
    description: product.description,
    pricePaise: Number(product.pricePaise),
    image: product.image,
    vegetarian: Boolean(product.vegetarian),
    rating: Number(product.rating || 0),
    featured: Boolean(product.featured),
    available: Boolean(product.available)
  };
}

function serializeProfile(user) {
  return { id: String(user._id), name: user.name, email: user.email, phone: user.phone, role: user.role, createdAt: user.createdAt };
}

function serializeOrder(order) {
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    address: order.delivery.address,
    phone: order.delivery.phone,
    instructions: order.delivery.instructions,
    offerCode: order.offerCode,
    createdAt: order.createdAt,
    items: order.items,
    totals: order.totals,
    customer: { name: order.customerName, email: order.customerEmail }
  };
}

function validateProduct(body) {
  const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const restaurant = typeof body.restaurant === "string" ? body.restaurant.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const pricePaise = Number(body.pricePaise);
  if (!/^[a-z0-9-]{2,80}$/.test(slug) || name.length < 2 || name.length > 120
    || restaurant.length < 2 || restaurant.length > 120 || category.length < 2 || category.length > 80
    || !Number.isInteger(pricePaise) || pricePaise < 1 || pricePaise > 10000000) return null;
  const image = typeof body.image === "string" && body.image.length <= 2000 ? body.image.trim() : "";
  if (image) {
    let parsedImage;
    try { parsedImage = new URL(image); } catch (_) { return null; }
    if (parsedImage.protocol !== "https:") return null;
  }
  return {
    slug, name, restaurant, category,
    description: typeof body.description === "string" ? body.description.trim().slice(0, 400) : "",
    pricePaise, image,
    vegetarian: body.vegetarian !== false,
    featured: body.featured === true,
    available: body.available !== false
  };
}

function createOrderNumber() {
  return "TM" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(4).toString("hex").toUpperCase();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = {
  HttpError,
  createApiRouter,
  safeEqual,
  publicUser,
  cookieOptions
};
