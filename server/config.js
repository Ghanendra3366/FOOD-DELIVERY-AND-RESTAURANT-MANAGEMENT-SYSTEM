"use strict";

function readConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  const port = Number(env.PORT || 3000);
  const cookieSecure = env.SESSION_COOKIE_SECURE === undefined
    ? production
    : env.SESSION_COOKIE_SECURE === "true";
  let appOrigin = env.APP_ORIGIN || null;

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port.");
  }
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required.");
  }
  if (!env.SESSION_SECRET || Buffer.byteLength(env.SESSION_SECRET) < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes.");
  }
  if (production && !cookieSecure) {
    throw new Error("SESSION_COOKIE_SECURE must be true in production.");
  }
  if (production && !env.APP_ORIGIN) {
    throw new Error("APP_ORIGIN is required in production.");
  }
  if (appOrigin) {
    let parsedOrigin;
    try {
      parsedOrigin = new URL(appOrigin);
    } catch (_) {
      throw new Error("APP_ORIGIN must be an absolute origin URL.");
    }
    if (parsedOrigin.origin !== appOrigin.replace(/\/$/, "") || parsedOrigin.pathname !== "/") {
      throw new Error("APP_ORIGIN must contain only the scheme, host, and optional port.");
    }
    appOrigin = parsedOrigin.origin;
  }
  if (production && appOrigin && new URL(appOrigin).protocol !== "https:") {
    throw new Error("APP_ORIGIN must use HTTPS in production.");
  }
  if (!Number.isInteger(Number(env.DATABASE_POOL_SIZE || 10)) || Number(env.DATABASE_POOL_SIZE || 10) < 1) {
    throw new Error("DATABASE_POOL_SIZE must be a positive integer.");
  }

  return {
    production,
    host: env.HOST || (production ? "0.0.0.0" : "127.0.0.1"),
    port,
    databaseUrl: env.DATABASE_URL,
    databasePoolSize: Number(env.DATABASE_POOL_SIZE || 10),
    appOrigin,
    sessionSecret: env.SESSION_SECRET,
    cookieSecure,
    trustProxy: env.TRUST_PROXY === "true",
    pgSsl: env.PGSSL === "true"
  };
}

module.exports = { readConfig };
