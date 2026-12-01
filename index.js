"use strict";

const express = require("express");
const { readConfig } = require("./server/config");
const { createPool } = require("./server/db");
const { createApp } = require("./server/app");

const appOrigin = process.env.APP_ORIGIN
  || (process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : "");
const config = readConfig({
  ...process.env,
  NODE_ENV: "production",
  APP_ORIGIN: appOrigin,
  SESSION_COOKIE_SECURE: "true",
  TRUST_PROXY: "true"
});

module.exports = createApp({ pool: createPool(config), config, app: express() });
