"use strict";

const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const { readConfig } = require("./config");
const { createPool } = require("./db");
const { createApp } = require("./app");

async function main() {
  const config = readConfig();
  const pool = createPool(config);
  await pool.query("SELECT 1");
  const app = createApp({ pool, config });
  const server = app.listen(config.port, config.host, () => {
    console.log("THE MARKETS listening at http://" + config.host + ":" + config.port);
  });

  const shutdown = signal => {
    console.log("Received " + signal + "; shutting down.");
    server.close(async error => {
      if (error) console.error("HTTP server shutdown failed:", error.message);
      try {
        await pool.end();
        process.exitCode = error ? 1 : 0;
      } catch (poolError) {
        console.error("Database shutdown failed:", poolError.message);
        process.exitCode = 1;
      }
    });
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch(error => {
  console.error("THE MARKETS could not start:", error.message);
  process.exitCode = 1;
});
