"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const { readConfig } = require("../server/config");
const { createPool } = require("../server/db");

async function main() {
  const config = readConfig();
  const pool = createPool(config);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(573841029)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version varchar(120) PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const versions = [
      "001_customer_ordering",
      "002_food_categories_and_menu",
      "003_customer_features",
      "004_account_roles"
    ];
    let applied = 0;
    for (const version of versions) {
      const existing = await client.query("SELECT version FROM schema_migrations WHERE version = $1", [version]);
      if (existing.rowCount) continue;
      const migration = await fs.readFile(
        path.join(__dirname, "..", "database", "migrations", version + ".sql"),
        "utf8"
      );
      await client.query(migration);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
      console.log("Applied database migration:", version);
      applied += 1;
    }
    if (!applied) console.log("Database schema is up to date.");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error("Database migration failed:", error.message);
  process.exitCode = 1;
});
