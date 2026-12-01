"use strict";

const express = require("express");
const helmet = require("helmet");
const path = require("node:path");

const app = express();
const publicRoot = path.join(__dirname, "public");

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
    }
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));

app.get("/healthz", (req, res) => res.json({ status: "ok" }));
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use("/api", (req, res) => res.status(503).json({ error: "Ordering services are not enabled yet." }));
app.use(express.static(publicRoot, {
  dotfiles: "deny",
  index: "index.html",
  maxAge: "1h"
}));
app.use((req, res) => res.status(404).type("text").send("Page not found."));

module.exports = app;
