"use strict";

const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const { connectDatabase } = require("../server/mongo");
const { ensureCatalog } = require("../server/catalog");
const { Product, Offer } = require("../server/models");

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI in .env or the current environment first.");
  await connectDatabase(process.env.MONGODB_URI);
  await ensureCatalog();
  const [products, offers] = await Promise.all([Product.countDocuments(), Offer.countDocuments()]);
  console.log("Catalog ready: " + products + " products and " + offers + " offers.");
}

main().catch(error => {
  console.error("Could not seed the catalog:", error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState) await mongoose.disconnect();
});
