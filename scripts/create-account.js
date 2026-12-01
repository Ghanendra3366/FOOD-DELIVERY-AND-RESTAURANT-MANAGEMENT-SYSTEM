"use strict";

const path = require("node:path");
const readline = require("node:readline");
const bcrypt = require("bcryptjs");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const { readConfig } = require("../server/config");
const { createPool } = require("../server/db");
const { ACCOUNT_ROLES, validateEmail, validateRegistration } = require("../server/validation");

const PASSWORD_HASH_ROUNDS = 12;

function ask(question) {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => prompt.question(question, answer => {
    prompt.close();
    resolve(answer.trim());
  }));
}

function askSecret(question) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    throw new Error("Run this command in an interactive terminal so the password can be entered without echo.");
  }
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    process.stdout.write(question);
    input.setEncoding("utf8");
    input.setRawMode(true);
    input.resume();
    let password = "";

    function finish(error) {
      input.removeListener("data", onData);
      input.setRawMode(false);
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(password);
    }

    function onData(text) {
      for (const character of text) {
        if (character === "\u0003") return finish(new Error("Account creation cancelled."));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u007f" || character === "\b") {
          password = password.slice(0, -1);
        } else if (character >= " ") {
          password += character;
        }
      }
    }

    input.on("data", onData);
  });
}

async function main() {
  const role = (await ask("Account type (admin, employee, delivery): ")).toLowerCase();
  if (!ACCOUNT_ROLES.has(role) || role === "customer") {
    throw new Error("Choose admin, employee, or delivery. Customers register from the public site.");
  }
  const name = await ask("Full name: ");
  const email = validateEmail(await ask("Email: "));
  const phone = await ask("Phone: ");
  const password = await askSecret("Password (12-72 bytes, input hidden): ");
  const { errors, value } = validateRegistration({ name, email, phone, password });
  if (Object.keys(errors).length) {
    throw new Error(Object.values(errors).join(" "));
  }

  const config = readConfig();
  const pool = createPool(config);
  try {
    const passwordHash = await bcrypt.hash(value.password, PASSWORD_HASH_ROUNDS);
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, phone, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, role`,
      [value.name, value.email, passwordHash, value.phone, role]
    );
    console.log("Created " + result.rows[0].role + " account for " + result.rows[0].email + ".");
  } catch (error) {
    if (error.code === "23505") throw new Error("An account with this email already exists.");
    throw error;
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error("Could not create account:", error.message);
  process.exitCode = 1;
});
