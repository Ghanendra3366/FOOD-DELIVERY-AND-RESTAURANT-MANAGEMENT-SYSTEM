"use strict";

const mongoose = require("mongoose");

let connectionPromise = null;

async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) {
    const error = new Error("MongoDB is not configured. Set MONGODB_URI.");
    error.status = 503;
    throw error;
  }
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectionPromise) return connectionPromise;

  connectionPromise = mongoose.connect(uri, {
    maxPoolSize: 8,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 10000,
    bufferCommands: false
  }).then(() => mongoose.connection).catch(error => {
    connectionPromise = null;
    throw error;
  });
  return connectionPromise;
}

module.exports = { connectDatabase };
