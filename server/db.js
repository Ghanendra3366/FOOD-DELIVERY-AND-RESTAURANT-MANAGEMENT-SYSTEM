"use strict";

const { Pool } = require("pg");

function createPool(config) {
  return new Pool({
    connectionString: config.databaseUrl,
    max: config.databasePoolSize,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    ssl: config.pgSsl ? { rejectUnauthorized: true } : false,
    application_name: "the-markets"
  });
}

module.exports = { createPool };
