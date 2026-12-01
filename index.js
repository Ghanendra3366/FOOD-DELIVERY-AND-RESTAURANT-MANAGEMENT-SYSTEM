"use strict";

const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const helmet = require("helmet");
const { createApiRouter, HttpError, safeEqual, cookieOptions } = require("./server/api");

const production = process.env.NODE_ENV === "production";
const mongoUri = process.env.MONGODB_URI || (production ? "" : "mongodb://127.0.0.1:27017/themarkets");
const hasSessionSecret = Boolean(process.env.SESSION_SECRET && Buffer.byteLength(process.env.SESSION_SECRET) >= 32);
const config = {
  production,
  mongoUri,
  hasSessionSecret,
  sessionSecret: process.env.SESSION_SECRET || (production ? crypto.randomBytes(48).toString("base64url") : "the-markets-local-session-secret-change-this"),
  appOrigin: process.env.APP_ORIGIN || "",
  cookieName: production ? "__Host-themarkets.sid" : "themarkets.sid"
};

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", "data:"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:", "https:"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"]
    },
    upgradeInsecureRequests: production ? [] : null
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));
app.use(express.json({ limit: "32kb", strict: true }));

const sessionStore = mongoUri ? MongoStore.create({
  mongoUrl: mongoUri,
  collectionName: "sessions",
  ttl: 14 * 24 * 60 * 60,
  autoRemove: "native",
  touchAfter: 24 * 60 * 60
}) : undefined;

app.use(session({
  name: config.cookieName,
  secret: config.sessionSecret,
  ...(sessionStore ? { store: sessionStore } : {}),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: production,
    sameSite: "lax",
    path: "/",
    maxAge: null
  }
}));

app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  const allowedOrigin = config.appOrigin || req.protocol + "://" + req.get("host");
  if (origin && origin !== allowedOrigin) return next(new HttpError(403, "Request origin is not allowed."));
  if (!config.hasSessionSecret) return next(new HttpError(503, "Set SESSION_SECRET before enabling account changes."));
  if (!safeEqual(req.get("x-csrf-token"), req.session.csrfToken)) {
    return next(new HttpError(403, "Your session has expired. Refresh the page and try again."));
  }
  next();
});

app.use("/api", createApiRouter({ config }));
app.use("/api", (req, res) => res.status(404).json({ error: "API endpoint not found." }));

// Vercel serves public/** from its CDN. This Express static fallback supports local runs.
const publicRoot = path.join(__dirname, "public");
if (!production) app.use(express.static(publicRoot, { dotfiles: "deny", index: "index.html" }));
app.use((req, res) => {
  if (req.accepts("html")) return res.sendFile(path.join(publicRoot, "index.html"));
  res.status(404).type("text").send("Page not found.");
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ error: "Request body must be valid JSON." });
  }
  if (error.code === 11000) {
    return res.status(409).json({ error: "That record already exists." });
  }
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error("Request failed:", error.message);
  res.status(status).json({
    error: status === 500 ? "The request could not be completed. Please try again." : error.message,
    ...(error.fields ? { fields: error.fields } : {})
  });
});

module.exports = app;
