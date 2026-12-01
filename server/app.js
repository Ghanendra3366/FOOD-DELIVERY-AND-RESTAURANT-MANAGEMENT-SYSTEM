"use strict";

const crypto = require("node:crypto");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const connectPgSimple = require("connect-pg-simple");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const {
  validateAddress,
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
} = require("./validation");
const { calculateTotals } = require("./order-totals");

const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const PASSWORD_HASH_ROUNDS = 12;
const ROLE_PAGES = {
  customer: new Set([
    "dashboard", "cart", "checkout", "orders", "order-details", "track-order",
    "profile", "addresses", "wishlist", "reviews", "offers", "notifications", "support",
    "categories", "restaurants", "food-details"
  ]),
  admin: new Set([
    "analytics", "audit-logs", "categories", "coupons", "customers", "dashboard", "deliveries",
    "delivery-partners", "employees", "food-items", "notifications", "offers", "order-details",
    "orders", "payments", "profile", "reports", "restaurant-details", "restaurants", "reviews",
    "support", "support-details", "system-settings", "users"
  ]),
  employee: new Set([
    "add-food", "analytics", "availability", "categories", "customers", "dashboard", "edit-food",
    "food-items", "inventory", "menu", "notifications", "offers", "order-details", "orders",
    "profile", "restaurant", "reviews", "settings"
  ]),
  delivery: new Set([
    "assigned-orders", "available-deliveries", "completed", "dashboard", "delivery-progress",
    "earnings", "failed", "history", "notifications", "order-details", "pickup", "profile",
    "settings", "support"
  ])
};
const ROLE_LANDING_PATHS = {
  customer: "/pages/customer/dashboard.html",
  admin: "/pages/admin/dashboard.html",
  employee: "/pages/employee/dashboard.html",
  delivery: "/pages/delivery/dashboard.html"
};

class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

function createApp({ pool, config, app: application = express() }) {
  const app = application;
  const sessionCookieName = config.cookieSecure ? "__Host-themarkets.sid" : "themarkets.sid";
  const PgSession = connectPgSimple(session);
  const sessionStore = new PgSession({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: false,
    pruneSessionInterval: 900,
    errorLog: error => console.error("Session store error:", error.message)
  });
  const rateLimitCleanup = setInterval(() => {
    pool.query("DELETE FROM rate_limits WHERE window_started_at < now() - interval '24 hours'")
      .catch(error => console.error("Rate limit cleanup failed:", error.message));
  }, 60 * 60 * 1000);
  rateLimitCleanup.unref();

  if (config.trustProxy) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", "data:"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", "data:", "https://images.unsplash.com"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"]
      },
      upgradeInsecureRequests: config.production ? [] : null
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" }
  }));
  app.use(express.json({ limit: "16kb", strict: true }));
  app.use(session({
    name: sessionCookieName,
    secret: config.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: "lax",
      path: "/",
      maxAge: null
    }
  }));

  app.get("/healthz", async (req, res, next) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok" });
    } catch (error) {
      next(error);
    }
  });

  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/csrf-token", (req, res, next) => {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
    req.session.save(error => {
      if (error) return next(error);
      res.json({ token: req.session.csrfToken });
    });
  });

  app.use("/api", (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("origin");
    const allowedOrigin = config.appOrigin || req.protocol + "://" + req.get("host");
    if (origin && origin !== allowedOrigin) return next(new HttpError(403, "Request origin is not allowed."));

    const supplied = req.get("x-csrf-token") || "";
    const expected = req.session.csrfToken || "";
    const suppliedBytes = Buffer.from(supplied);
    const expectedBytes = Buffer.from(expected);
    if (!expected || suppliedBytes.length !== expectedBytes.length || !crypto.timingSafeEqual(suppliedBytes, expectedBytes)) {
      return next(new HttpError(403, "Your session has expired. Refresh the page and try again."));
    }
    next();
  });

  const api = express.Router();
  api.get("/session", (req, res) => {
    res.json({ user: publicUser(req.session.user) });
  });

  api.get("/food-items", async (req, res) => {
    const result = await pool.query(
      `SELECT id, name, restaurant, category, price_rupees * 100 AS price_paise, image_url AS image
       FROM food_items WHERE available = true ORDER BY restaurant, name`
    );
    res.json({
      items: result.rows.map(item => ({
        id: item.id,
        name: item.name,
        restaurant: item.restaurant,
        category: item.category,
        pricePaise: Number(item.price_paise),
        image: item.image
      }))
    });
  });

  api.post("/auth/register", rateLimit(pool, config, "register", 8, 60 * 60, req => req.ip), async (req, res, next) => {
    const { errors, value } = validateRegistration(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));

    const passwordHash = await bcrypt.hash(value.password, PASSWORD_HASH_ROUNDS);
    try {
      const result = await pool.query(
        "INSERT INTO users (name, email, password_hash, phone) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role",
        [value.name, value.email, passwordHash, value.phone]
      );
      await establishSession(req, result.rows[0], req.body.remember === true);
      res.status(201).json({ user: publicUser(req.session.user) });
    } catch (error) {
      if (error.code === "23505") return next(new HttpError(409, "An account with this email already exists."));
      next(error);
    }
  });

  api.post("/auth/login", rateLimit(pool, config, "login-ip", 12, 15 * 60, req => req.ip), async (req, res, next) => {
    const credentials = validateLogin(req.body || {});
    if (!credentials) return next(new HttpError(400, "Enter a valid email address and password."));
    const normalizedEmail = validateEmail(credentials.email);
    if (!normalizedEmail) return next(new HttpError(400, "Enter a valid email address and password."));

    const emailLimit = await consumeLimit(pool, config, "login-email", normalizedEmail, 10, 15 * 60);
    if (!emailLimit.allowed) return sendRateLimit(res, emailLimit.retryAfter);
    const result = await pool.query(
      "SELECT id, name, email, role, password_hash FROM users WHERE email = $1 AND role = $2",
      [normalizedEmail, credentials.role]
    );
    const user = result.rows[0];
    const matched = user
      ? await bcrypt.compare(credentials.password, user.password_hash)
      : await bcrypt.compare(credentials.password, await dummyPasswordHash);
    if (!user || !matched) return next(new HttpError(401, "Email or password is incorrect."));

    await establishSession(req, user, credentials.remember);
    res.json({ user: publicUser(req.session.user) });
  });

  api.post("/auth/logout", requireAuthenticated, (req, res, next) => {
    req.session.destroy(error => {
      if (error) return next(error);
      res.clearCookie(sessionCookieName, {
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: "lax",
        path: "/"
      });
      res.status(204).end();
    });
  });

  api.get("/profile", requireCustomer, async (req, res) => {
    const result = await pool.query(
      "SELECT id, name, email, phone, created_at FROM users WHERE id = $1 AND role = 'customer'",
      [req.session.user.id]
    );
    if (!result.rowCount) throw new HttpError(401, "Please log in to continue.");
    const profile = result.rows[0];
    res.json({
      profile: {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
        createdAt: profile.created_at
      }
    });
  });

  api.patch("/profile", requireCustomer, async (req, res, next) => {
    const { errors, value } = validateProfile(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));
    try {
      const result = await pool.query(
        `UPDATE users SET name = $2, email = $3, phone = $4, updated_at = now()
         WHERE id = $1 AND role = 'customer'
         RETURNING id, name, email, role`,
        [req.session.user.id, value.name, value.email, value.phone]
      );
      if (!result.rowCount) return next(new HttpError(401, "Please log in to continue."));
      req.session.user = publicUser(result.rows[0]);
      await saveSession(req);
      res.json({ profile: result.rows[0] });
    } catch (error) {
      if (error.code === "23505") return next(new HttpError(409, "An account with this email already exists."));
      next(error);
    }
  });

  api.post(
    "/profile/password",
    requireCustomer,
    rateLimit(pool, config, "password-change", 8, 15 * 60, req => req.session.user.id),
    async (req, res, next) => {
      const { errors, value } = validatePasswordChange(req.body || {});
      if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the password fields.", errors));
      const result = await pool.query(
        "SELECT password_hash FROM users WHERE id = $1 AND role = 'customer'",
        [req.session.user.id]
      );
      if (!result.rowCount || !await bcrypt.compare(value.currentPassword, result.rows[0].password_hash)) {
        return next(new HttpError(400, "Your current password is incorrect."));
      }
      const passwordHash = await bcrypt.hash(value.newPassword, PASSWORD_HASH_ROUNDS);
      await pool.query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1", [
        req.session.user.id,
        passwordHash
      ]);
      await pool.query(
        "DELETE FROM user_sessions WHERE sess->'user'->>'id' = $1 AND sid <> $2",
        [req.session.user.id, req.sessionID]
      );
      res.status(204).end();
    }
  );

  api.get("/addresses", requireCustomer, async (req, res) => {
    const result = await pool.query(
      `SELECT id, label, recipient, address, phone, city, postal_code AS "postalCode",
              address_type AS type, is_default AS "isDefault", created_at AS "createdAt"
       FROM customer_addresses WHERE user_id = $1
       ORDER BY is_default DESC, created_at DESC`,
      [req.session.user.id]
    );
    res.json({ addresses: result.rows });
  });

  api.post("/addresses", requireCustomer, async (req, res, next) => {
    const { errors, value } = validateSavedAddress(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const count = await client.query("SELECT count(*)::integer AS count FROM customer_addresses WHERE user_id = $1", [
        req.session.user.id
      ]);
      if (count.rows[0].count >= 10) throw new HttpError(409, "You can save up to 10 addresses.");
      const isDefault = value.isDefault || count.rows[0].count === 0;
      if (isDefault) await client.query("UPDATE customer_addresses SET is_default = false WHERE user_id = $1", [
        req.session.user.id
      ]);
      const result = await client.query(
        `INSERT INTO customer_addresses
           (user_id, label, recipient, address, phone, city, postal_code, address_type, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, label, recipient, address, phone, city, postal_code AS "postalCode",
                   address_type AS type, is_default AS "isDefault", created_at AS "createdAt"`,
        [
          req.session.user.id, value.label, value.recipient, value.address, value.phone,
          value.city, value.postalCode, value.type, isDefault
        ]
      );
      await client.query("COMMIT");
      res.status(201).json({ address: result.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.patch("/addresses/:id", requireCustomer, async (req, res, next) => {
    if (!isUuid(req.params.id)) return next(new HttpError(404, "Address not found."));
    const { errors, value } = validateSavedAddress(req.body || {});
    if (Object.keys(errors).length) return next(new HttpError(400, "Please correct the highlighted fields.", errors));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const current = await client.query(
        "SELECT is_default FROM customer_addresses WHERE id = $1 AND user_id = $2 FOR UPDATE",
        [req.params.id, req.session.user.id]
      );
      if (!current.rowCount) throw new HttpError(404, "Address not found.");
      const isDefault = value.isDefault || current.rows[0].is_default;
      if (isDefault) await client.query("UPDATE customer_addresses SET is_default = false WHERE user_id = $1", [
        req.session.user.id
      ]);
      const result = await client.query(
        `UPDATE customer_addresses
         SET label = $3, recipient = $4, address = $5, phone = $6, city = $7,
             postal_code = $8, address_type = $9, is_default = $10, updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING id, label, recipient, address, phone, city, postal_code AS "postalCode",
                   address_type AS type, is_default AS "isDefault", created_at AS "createdAt"`,
        [
          req.params.id, req.session.user.id, value.label, value.recipient, value.address, value.phone,
          value.city, value.postalCode, value.type, isDefault
        ]
      );
      await client.query("COMMIT");
      res.json({ address: result.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.post("/addresses/:id/default", requireCustomer, async (req, res, next) => {
    if (!isUuid(req.params.id)) return next(new HttpError(404, "Address not found."));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const address = await client.query(
        "SELECT id FROM customer_addresses WHERE id = $1 AND user_id = $2",
        [req.params.id, req.session.user.id]
      );
      if (!address.rowCount) throw new HttpError(404, "Address not found.");
      await client.query("UPDATE customer_addresses SET is_default = false WHERE user_id = $1", [req.session.user.id]);
      await client.query(
        "UPDATE customer_addresses SET is_default = true, updated_at = now() WHERE id = $1 AND user_id = $2",
        [req.params.id, req.session.user.id]
      );
      await client.query("COMMIT");
      res.status(204).end();
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.delete("/addresses/:id", requireCustomer, async (req, res, next) => {
    if (!isUuid(req.params.id)) return next(new HttpError(404, "Address not found."));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const address = await client.query(
        "SELECT is_default FROM customer_addresses WHERE id = $1 AND user_id = $2 FOR UPDATE",
        [req.params.id, req.session.user.id]
      );
      if (!address.rowCount) throw new HttpError(404, "Address not found.");
      await client.query("DELETE FROM customer_addresses WHERE id = $1 AND user_id = $2", [
        req.params.id, req.session.user.id
      ]);
      if (address.rows[0].is_default) {
        const nextAddress = await client.query(
          `SELECT id FROM customer_addresses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
          [req.session.user.id]
        );
        if (nextAddress.rowCount) await client.query(
          "UPDATE customer_addresses SET is_default = true, updated_at = now() WHERE id = $1",
          [nextAddress.rows[0].id]
        );
      }
      await client.query("COMMIT");
      res.status(204).end();
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.get("/wishlist", requireCustomer, async (req, res) => {
    const result = await pool.query(
      `SELECT fi.id, fi.name, fi.restaurant, fi.category, fi.price_rupees * 100 AS "pricePaise",
              fi.image_url AS image, wi.created_at AS "createdAt"
       FROM wishlist_items wi JOIN food_items fi ON fi.id = wi.food_item_id
       WHERE wi.user_id = $1 AND fi.available = true
       ORDER BY wi.created_at DESC`,
      [req.session.user.id]
    );
    res.json({ items: result.rows.map(item => ({ ...item, pricePaise: Number(item.pricePaise) })) });
  });

  api.post("/wishlist", requireCustomer, async (req, res, next) => {
    const productId = req.body && req.body.productId;
    if (typeof productId !== "string" || !/^[a-z0-9-]{1,80}$/.test(productId)) {
      return next(new HttpError(400, "Choose a valid food item."));
    }
    const result = await pool.query("SELECT id FROM food_items WHERE id = $1 AND available = true", [productId]);
    if (!result.rowCount) return next(new HttpError(404, "This food item is not available."));
    await pool.query(
      "INSERT INTO wishlist_items (user_id, food_item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [req.session.user.id, productId]
    );
    res.status(201).json({ success: true });
  });

  api.delete("/wishlist/:productId", requireCustomer, async (req, res, next) => {
    if (!/^[a-z0-9-]{1,80}$/.test(req.params.productId)) return next(new HttpError(400, "Choose a valid food item."));
    const result = await pool.query(
      "DELETE FROM wishlist_items WHERE user_id = $1 AND food_item_id = $2",
      [req.session.user.id, req.params.productId]
    );
    if (!result.rowCount) return next(new HttpError(404, "This item is not in your wishlist."));
    res.status(204).end();
  });

  api.get("/reviews", requireCustomer, async (req, res) => {
    const [reviews, eligibleItems] = await Promise.all([
      pool.query(
        `SELECT r.food_item_id AS "productId", fi.name, fi.restaurant, r.rating, r.body,
                r.created_at AS "createdAt", r.updated_at AS "updatedAt"
         FROM customer_reviews r JOIN food_items fi ON fi.id = r.food_item_id
         WHERE r.user_id = $1 ORDER BY r.updated_at DESC`,
        [req.session.user.id]
      ),
      pool.query(
        `SELECT DISTINCT oi.product_id AS id, oi.product_name AS name, oi.restaurant_name AS restaurant
         FROM orders o JOIN order_items oi ON oi.order_id = o.id
         LEFT JOIN customer_reviews r ON r.user_id = o.user_id AND r.food_item_id = oi.product_id
         WHERE o.user_id = $1 AND r.id IS NULL
         ORDER BY oi.product_name`,
        [req.session.user.id]
      )
    ]);
    res.json({ reviews: reviews.rows, eligibleItems: eligibleItems.rows });
  });

  api.post("/reviews", requireCustomer, async (req, res, next) => {
    const review = validateReview(req.body || {});
    if (!review) return next(new HttpError(400, "Choose a purchased item, a 1–5 star rating, and a review of 5–1000 characters."));
    const purchased = await pool.query(
      `SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = $1 AND oi.product_id = $2 LIMIT 1`,
      [req.session.user.id, review.productId]
    );
    if (!purchased.rowCount) return next(new HttpError(403, "You can review food only after ordering it."));
    try {
      await pool.query(
        `INSERT INTO customer_reviews (user_id, food_item_id, rating, body)
         VALUES ($1, $2, $3, $4)`,
        [req.session.user.id, review.productId, review.rating, review.body]
      );
      res.status(201).json({ success: true });
    } catch (error) {
      if (error.code === "23505") return next(new HttpError(409, "You have already reviewed this item."));
      next(error);
    }
  });

  api.patch("/reviews/:productId", requireCustomer, async (req, res, next) => {
    const review = validateReview({ ...(req.body || {}), productId: req.params.productId });
    if (!review) return next(new HttpError(400, "Choose a valid 1–5 star rating and a review of 5–1000 characters."));
    const result = await pool.query(
      `UPDATE customer_reviews SET rating = $3, body = $4, updated_at = now()
       WHERE user_id = $1 AND food_item_id = $2`,
      [req.session.user.id, review.productId, review.rating, review.body]
    );
    if (!result.rowCount) return next(new HttpError(404, "Review not found."));
    res.status(204).end();
  });

  api.delete("/reviews/:productId", requireCustomer, async (req, res, next) => {
    if (!/^[a-z0-9-]{1,80}$/.test(req.params.productId)) return next(new HttpError(404, "Review not found."));
    const result = await pool.query(
      "DELETE FROM customer_reviews WHERE user_id = $1 AND food_item_id = $2",
      [req.session.user.id, req.params.productId]
    );
    if (!result.rowCount) return next(new HttpError(404, "Review not found."));
    res.status(204).end();
  });

  api.get("/offers", requireCustomer, async (req, res) => {
    const result = await pool.query(
      `SELECT code, name, description, minimum_subtotal_paise AS "minimumSubtotalPaise",
              eligible_category AS "eligibleCategory", first_order_only AS "firstOrderOnly",
              discount_type AS "discountType"
       FROM offers WHERE active = true ORDER BY code`
    );
    res.json({ offers: result.rows.map(offer => ({ ...offer, minimumSubtotalPaise: Number(offer.minimumSubtotalPaise) })) });
  });

  api.post("/cart/offer", requireCustomer, async (req, res, next) => {
    const code = validateOfferCode(req.body && req.body.code);
    if (!code) return next(new HttpError(400, "Enter a valid offer code."));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const offerResult = await client.query("SELECT * FROM offers WHERE code = $1 AND active = true", [code]);
      if (!offerResult.rowCount) throw new HttpError(404, "This offer code is not available.");
      const items = await readCart(client, req.session.user.id);
      const orderCount = await countCustomerOrders(client, req.session.user.id);
      const eligibilityError = offerEligibilityError(offerResult.rows[0], items, orderCount > 0);
      if (eligibilityError) throw new HttpError(400, eligibilityError);
      await client.query(
        `INSERT INTO cart_offers (user_id, offer_code) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET offer_code = EXCLUDED.offer_code, applied_at = now()`,
        [req.session.user.id, code]
      );
      const cart = await readCartState(client, req.session.user.id);
      await client.query("COMMIT");
      res.json(cart);
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.delete("/cart/offer", requireCustomer, async (req, res, next) => {
    try {
      await pool.query("DELETE FROM cart_offers WHERE user_id = $1", [req.session.user.id]);
      res.json(await readCartState(pool, req.session.user.id));
    } catch (error) {
      next(error);
    }
  });

  api.get("/cart", requireCustomer, async (req, res) => {
    res.json(await readCartState(pool, req.session.user.id));
  });

  api.post("/cart/items", requireCustomer, async (req, res, next) => {
    const item = validateCartItem(req.body);
    if (!item) return next(new HttpError(400, "Choose a valid food item and quantity."));

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const product = await client.query(
        "SELECT id, restaurant FROM food_items WHERE id = $1 AND available = true",
        [item.productId]
      );
      if (!product.rowCount) throw new HttpError(404, "This food item is not available.");
      const currentRestaurant = await client.query(
        `SELECT fi.restaurant FROM cart_items ci
         JOIN food_items fi ON fi.id = ci.food_item_id
         WHERE ci.user_id = $1 LIMIT 1`,
        [req.session.user.id]
      );
      if (currentRestaurant.rowCount && currentRestaurant.rows[0].restaurant !== product.rows[0].restaurant) {
        throw new HttpError(409, "Your cart can contain items from one restaurant at a time. Remove the other restaurant's items first.");
      }
      await client.query(
        `INSERT INTO cart_items (user_id, food_item_id, quantity)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, food_item_id)
         DO UPDATE SET quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, 99), updated_at = now()`,
        [req.session.user.id, item.productId, item.quantity]
      );
      const cart = await readCartState(client, req.session.user.id);
      await client.query("COMMIT");
      res.status(200).json(cart);
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.patch("/cart/items/:productId", requireCustomer, async (req, res, next) => {
    const item = validateCartItem({ productId: req.params.productId, quantity: req.body && req.body.quantity });
    if (!item) return next(new HttpError(400, "Choose a valid item quantity."));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const updated = await client.query(
        "UPDATE cart_items SET quantity = $3, updated_at = now() WHERE user_id = $1 AND food_item_id = $2",
        [req.session.user.id, item.productId, item.quantity]
      );
      if (!updated.rowCount) throw new HttpError(404, "This item is no longer in your cart.");
      const cart = await readCartState(client, req.session.user.id);
      await client.query("COMMIT");
      res.json(cart);
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.delete("/cart/items/:productId", requireCustomer, async (req, res, next) => {
    if (!/^[a-z0-9-]{1,80}$/.test(req.params.productId)) {
      return next(new HttpError(400, "Choose a valid cart item."));
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      await client.query(
        "DELETE FROM cart_items WHERE user_id = $1 AND food_item_id = $2",
        [req.session.user.id, req.params.productId]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      return next(error);
    } finally {
      client.release();
    }
    res.json(await readCartState(pool, req.session.user.id));
  });

  api.get("/notifications", requireCustomer, async (req, res) => {
    const result = await pool.query(
      `SELECT id, kind, title, message, order_id AS "orderId",
              created_at AS "createdAt", read_at AS "readAt"
       FROM customer_notifications WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 100`,
      [req.session.user.id]
    );
    res.json({ notifications: result.rows });
  });

  api.post("/notifications/read-all", requireCustomer, async (req, res) => {
    await pool.query(
      "UPDATE customer_notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL",
      [req.session.user.id]
    );
    res.status(204).end();
  });

  api.post("/notifications/:id/read", requireCustomer, async (req, res, next) => {
    if (!/^[0-9]{1,18}$/.test(req.params.id)) return next(new HttpError(404, "Notification not found."));
    const result = await pool.query(
      `UPDATE customer_notifications SET read_at = now()
       WHERE id = $1 AND user_id = $2 AND read_at IS NULL`,
      [req.params.id, req.session.user.id]
    );
    if (!result.rowCount) return next(new HttpError(404, "Notification not found."));
    res.status(204).end();
  });

  api.get("/support/tickets", requireCustomer, async (req, res) => {
    const result = await pool.query(
      `SELECT id, category, message, status, order_id AS "orderId",
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM support_tickets WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 100`,
      [req.session.user.id]
    );
    res.json({ tickets: result.rows });
  });

  api.post("/support/tickets", requireCustomer, async (req, res, next) => {
    const ticket = validateSupportTicket(req.body || {});
    if (!ticket) return next(new HttpError(400, "Choose a support topic and enter a message of 10–2000 characters."));
    if (ticket.orderId) {
      const order = await pool.query("SELECT id FROM orders WHERE id = $1 AND user_id = $2", [
        ticket.orderId, req.session.user.id
      ]);
      if (!order.rowCount) return next(new HttpError(404, "The selected order was not found."));
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `INSERT INTO support_tickets (user_id, order_id, category, message)
         VALUES ($1, $2, $3, $4)
         RETURNING id, category, message, status, order_id AS "orderId", created_at AS "createdAt"`,
        [req.session.user.id, ticket.orderId, ticket.category, ticket.message]
      );
      await client.query(
        `INSERT INTO customer_notifications (user_id, kind, title, message)
         VALUES ($1, 'support', 'Support request received', 'Your ' || $2 || ' support request is open.')`,
        [req.session.user.id, ticket.category]
      );
      await client.query("COMMIT");
      res.status(201).json({ ticket: result.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.post("/orders", requireCustomer, async (req, res, next) => {
    const delivery = validateAddress(req.body || {});
    if (!delivery) return next(new HttpError(400, "Check the delivery address and phone number."));

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await lockCustomer(client, req.session.user.id);
      const result = await client.query(
        `SELECT ci.food_item_id AS id, fi.name, fi.restaurant, fi.category, fi.price_rupees, fi.image_url, ci.quantity
         FROM cart_items ci
         JOIN food_items fi ON fi.id = ci.food_item_id
         WHERE ci.user_id = $1 AND fi.available = true
         ORDER BY fi.restaurant, fi.name
         FOR UPDATE OF ci`,
        [req.session.user.id]
      );
      const items = result.rows.map(row => ({
        id: row.id,
        name: row.name,
        restaurant: row.restaurant,
        category: row.category,
        unitPricePaise: Number(row.price_rupees) * 100,
        image: row.image_url,
        quantity: Number(row.quantity)
      }));
      if (!items.length) throw new HttpError(409, "Your cart is empty. Add an item before checkout.");

      const appliedOffer = await client.query(
        "SELECT o.* FROM cart_offers co JOIN offers o ON o.code = co.offer_code WHERE co.user_id = $1 AND o.active = true",
        [req.session.user.id]
      );
      const orderCount = await countCustomerOrders(client, req.session.user.id);
      const offer = appliedOffer.rows[0] || null;
      if (offer) {
        const eligibilityError = offerEligibilityError(offer, items, orderCount > 0);
        if (eligibilityError) throw new HttpError(409, eligibilityError);
      }
      const totals = calculateTotals(items, offer);
      const sequence = await client.query("SELECT nextval('order_number_seq') AS value");
      const orderNumber = "TM" + String(sequence.rows[0].value).padStart(8, "0");
      const orderResult = await client.query(
        `INSERT INTO orders (
           order_number, user_id, payment_method, delivery_address, delivery_phone, delivery_instructions,
           subtotal_paise, discount_paise, delivery_fee_paise, tax_paise, total_paise, offer_code
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id, order_number, status, payment_method, delivery_address, delivery_phone,
                   delivery_instructions, subtotal_paise, discount_paise, delivery_fee_paise, tax_paise,
                   total_paise, offer_code, created_at`,
        [
          orderNumber, req.session.user.id, delivery.paymentMethod, delivery.address, delivery.phone,
          delivery.instructions, totals.subtotalPaise, totals.discountPaise, totals.deliveryFeePaise,
          totals.taxPaise, totals.totalPaise, offer ? offer.code : null
        ]
      );
      const order = orderResult.rows[0];
      for (const item of items) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, product_name, restaurant_name, unit_price_paise, quantity, image_url)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [order.id, item.id, item.name, item.restaurant, item.unitPricePaise, item.quantity, item.image]
        );
      }
      await client.query(
        `INSERT INTO customer_notifications (user_id, kind, title, message, order_id)
         VALUES ($1, 'order', 'Order confirmed', 'Your order ' || $2 || ' has been placed.', $3)`,
        [req.session.user.id, order.order_number, order.id]
      );
      await client.query("DELETE FROM cart_items WHERE user_id = $1", [req.session.user.id]);
      await client.query("DELETE FROM cart_offers WHERE user_id = $1", [req.session.user.id]);
      await client.query("COMMIT");
      res.status(201).json({ order: serializeOrder(order, items) });
    } catch (error) {
      await client.query("ROLLBACK");
      next(error);
    } finally {
      client.release();
    }
  });

  api.get("/orders", requireCustomer, async (req, res) => {
    const result = await pool.query(
      `SELECT o.id, o.order_number, o.status, o.payment_method, o.delivery_address, o.delivery_phone,
              o.delivery_instructions, o.subtotal_paise, o.discount_paise, o.delivery_fee_paise,
              o.tax_paise, o.total_paise, o.offer_code, o.created_at,
              COALESCE(json_agg(json_build_object(
                'id', oi.product_id, 'name', oi.product_name, 'restaurant', oi.restaurant_name,
                'unitPricePaise', oi.unit_price_paise, 'quantity', oi.quantity, 'image', oi.image_url
              ) ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '[]'::json) AS items
       FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = $1
       GROUP BY o.id ORDER BY o.created_at DESC LIMIT 100`,
      [req.session.user.id]
    );
    res.json({ orders: result.rows.map(row => serializeOrder(row, row.items)) });
  });

  api.get("/orders/:id", requireCustomer, async (req, res, next) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) {
      return next(new HttpError(404, "Order not found."));
    }
    const result = await pool.query(
      `SELECT o.id, o.order_number, o.status, o.payment_method, o.delivery_address, o.delivery_phone,
              o.delivery_instructions, o.subtotal_paise, o.discount_paise, o.delivery_fee_paise,
              o.tax_paise, o.total_paise, o.offer_code, o.created_at,
              COALESCE(json_agg(json_build_object(
                'id', oi.product_id, 'name', oi.product_name, 'restaurant', oi.restaurant_name,
                'unitPricePaise', oi.unit_price_paise, 'quantity', oi.quantity, 'image', oi.image_url
              ) ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '[]'::json) AS items
       FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.id = $1 AND o.user_id = $2
       GROUP BY o.id`,
      [req.params.id, req.session.user.id]
    );
    if (!result.rowCount) return next(new HttpError(404, "Order not found."));
    res.json({ order: serializeOrder(result.rows[0], result.rows[0].items) });
  });

  app.use("/api", api);
  app.get("/pages/customer/search.html", (req, res) => {
    const query = new URLSearchParams();
    for (const key of ["query", "category", "restaurant", "type", "price"]) {
      const value = req.query[key];
      if (typeof value === "string" && value.length <= 120) query.set(key, value);
    }
    const search = query.toString();
    res.redirect(302, "/pages/public/search.html" + (search ? "?" + search : ""));
  });
  app.use("/pages/admin", rolePageGuard("admin"));
  app.use("/pages/employee", rolePageGuard("employee"));
  app.use("/pages/delivery", rolePageGuard("delivery"));
  app.use("/pages/customer", rolePageGuard("customer"));
  app.use((req, res, next) => {
    const allowedPath = req.path === "/" || req.path === "/index.html"
      || /^\/(css|js|pages|assets)(\/|$)/.test(req.path);
    if (!allowedPath) return res.status(404).type("text").send("Page not found.");
    next();
  });
  app.use(express.static(path.resolve(__dirname, ".."), {
    dotfiles: "deny",
    index: "index.html",
    setHeaders(res, filePath) {
      if (filePath.includes(path.join("pages", "customer"))) {
        res.setHeader("Cache-Control", "private, no-store");
      }
    }
  }));

  app.use("/api", (req, res) => res.status(404).json({ error: "API endpoint not found." }));
  app.use((req, res) => res.status(404).type("text").send("Page not found."));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
      return res.status(400).json({ error: "Request body must be valid JSON." });
    }
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error("Request failed:", error.message);
    res.status(status).json({
      error: status === 500 ? "The request could not be completed. Please try again." : error.message,
      ...(error.fields ? { fields: error.fields } : {})
    });
  });

  return app;
}

function publicUser(user) {
  if (!user) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save(error => error ? reject(error) : resolve());
  });
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function requireCustomer(req, res, next) {
  if (req.session.user && req.session.user.role === "customer") return next();
  next(new HttpError(401, "Please log in to continue."));
}

function requireAuthenticated(req, res, next) {
  if (req.session.user && ROLE_LANDING_PATHS[req.session.user.role]) return next();
  next(new HttpError(401, "Please log in to continue."));
}

function rolePageGuard(requiredRole) {
  return (req, res, next) => {
    const user = req.session.user;
    if (user && user.role === requiredRole) return next();
    if (user && ROLE_LANDING_PATHS[user.role]) return res.redirect(302, ROLE_LANDING_PATHS[user.role]);

    const requestedPage = path.basename(req.path).replace(/\.html$/, "");
    const nextPage = ROLE_PAGES[requiredRole].has(requestedPage) ? requestedPage : "dashboard";
    const query = new URLSearchParams({ requiredRole, next: nextPage });
    const orderId = req.query.id;
    if (requiredRole === "customer" && nextPage === "order-details"
      && typeof orderId === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
      query.set("orderId", orderId);
    }
    res.redirect(302, "/pages/public/login.html?" + query.toString());
  };
}

function establishSession(req, user, remember) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.user = publicUser(user);
      req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
      req.session.cookie.maxAge = remember ? SESSION_TTL_MS : null;
      req.session.save(saveError => saveError ? reject(saveError) : resolve());
    });
  });
}

function rateLimit(pool, config, kind, maximum, windowSeconds, keyForRequest) {
  return async (req, res, next) => {
    try {
      const result = await consumeLimit(pool, config, kind, keyForRequest(req), maximum, windowSeconds);
      if (!result.allowed) return sendRateLimit(res, result.retryAfter);
      next();
    } catch (error) {
      next(error);
    }
  };
}

async function consumeLimit(pool, config, kind, key, maximum, windowSeconds) {
  const hash = crypto.createHmac("sha256", config.sessionSecret).update(kind + ":" + key).digest("hex");
  const result = await pool.query(
    `INSERT INTO rate_limits (key_hash, window_started_at, request_count)
     VALUES ($1, now(), 1)
     ON CONFLICT (key_hash) DO UPDATE SET
       request_count = CASE
         WHEN rate_limits.window_started_at <= now() - ($2 * interval '1 second') THEN 1
         ELSE rate_limits.request_count + 1
       END,
       window_started_at = CASE
         WHEN rate_limits.window_started_at <= now() - ($2 * interval '1 second') THEN now()
         ELSE rate_limits.window_started_at
       END
     RETURNING request_count, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (window_started_at + ($2 * interval '1 second') - now())))::integer) AS retry_after`,
    [hash, windowSeconds]
  );
  const count = Number(result.rows[0].request_count);
  return { allowed: count <= maximum, retryAfter: Number(result.rows[0].retry_after) };
}

function sendRateLimit(res, retryAfter) {
  res.set("Retry-After", String(retryAfter));
  res.status(429).json({ error: "Too many attempts. Wait a little and try again." });
}

async function lockCustomer(client, userId) {
  const result = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'customer' FOR UPDATE", [userId]);
  if (!result.rowCount) throw new HttpError(401, "Please log in to continue.");
}

async function readCart(queryable, userId) {
  const result = await queryable.query(
    `SELECT fi.id, fi.name, fi.restaurant, fi.category, fi.price_rupees, fi.image_url AS image, ci.quantity
     FROM cart_items ci JOIN food_items fi ON fi.id = ci.food_item_id
     WHERE ci.user_id = $1 AND fi.available = true
     ORDER BY fi.restaurant, fi.name`,
    [userId]
  );
  return result.rows.map(row => ({
    id: row.id,
    name: row.name,
    restaurant: row.restaurant,
    category: row.category,
    pricePaise: Number(row.price_rupees) * 100,
    image: row.image,
    quantity: Number(row.quantity)
  }));
}

async function countCustomerOrders(queryable, userId) {
  const result = await queryable.query("SELECT count(*)::integer AS count FROM orders WHERE user_id = $1", [userId]);
  return Number(result.rows[0].count);
}

function offerEligibilityError(offer, items, hasPreviousOrders) {
  if (!items.length) return "Add an item to your cart before applying an offer.";
  const subtotalPaise = items.reduce((sum, item) => {
    return sum + (item.pricePaise || item.unitPricePaise) * item.quantity;
  }, 0);
  if (subtotalPaise < Number(offer.minimum_subtotal_paise)) {
    const minimum = (Number(offer.minimum_subtotal_paise) / 100).toLocaleString("en-IN");
    return "This offer requires a minimum subtotal of ₹" + minimum + ".";
  }
  if (offer.first_order_only && hasPreviousOrders) return "This offer is available on your first order only.";
  if (offer.eligible_category && !items.some(item => item.category === offer.eligible_category)) {
    return "Add an item from the " + offer.eligible_category + " category to use this offer.";
  }
  return null;
}

async function readCartState(queryable, userId) {
  const items = await readCart(queryable, userId);
  const offerResult = await queryable.query(
    `SELECT o.* FROM cart_offers co JOIN offers o ON o.code = co.offer_code
     WHERE co.user_id = $1`,
    [userId]
  );
  let offer = offerResult.rows[0] || null;
  let offerMessage = "";
  if (offer && !offer.active) {
    offerMessage = "The applied offer is no longer available and was removed.";
  } else if (offer) {
    const orderCount = await countCustomerOrders(queryable, userId);
    offerMessage = offerEligibilityError(offer, items, orderCount > 0) || "";
  }
  if (offerMessage) {
    await queryable.query("DELETE FROM cart_offers WHERE user_id = $1", [userId]);
    offer = null;
  }
  return {
    items,
    offer: offer ? {
      code: offer.code,
      name: offer.name,
      description: offer.description,
      discountType: offer.discount_type
    } : null,
    offerMessage,
    totals: calculateTotals(items, offer)
  };
}

function serializeOrder(order, items) {
  return {
    id: order.id,
    orderNumber: order.order_number,
    offerCode: order.offer_code || null,
    status: order.status,
    paymentMethod: order.payment_method,
    address: order.delivery_address,
    phone: order.delivery_phone,
    instructions: order.delivery_instructions,
    createdAt: order.created_at,
    items: items.map(item => ({
      id: item.id,
      name: item.name,
      restaurant: item.restaurant,
      pricePaise: Number(item.unitPricePaise),
      quantity: Number(item.quantity),
      image: item.image
    })),
    totals: {
      subtotalPaise: Number(order.subtotal_paise),
      discountPaise: Number(order.discount_paise),
      deliveryFeePaise: Number(order.delivery_fee_paise),
      taxPaise: Number(order.tax_paise),
      totalPaise: Number(order.total_paise)
    }
  };
}

const dummyPasswordHash = bcrypt.hash("unmatched-login-attempt", PASSWORD_HASH_ROUNDS);

module.exports = { createApp };
