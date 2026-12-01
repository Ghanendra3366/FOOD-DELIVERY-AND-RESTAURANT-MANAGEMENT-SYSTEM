"use strict";

const path = require("node:path");
const readline = require("node:readline");
const bcrypt = require("bcryptjs");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const { connectDatabase } = require("../server/mongo");
const { User } = require("../server/models");
const { ACCOUNT_ROLES, validateEmail, validateRegistration } = require("../server/validation");

function ask(question) {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => prompt.question(question, answer => {
    prompt.close();
    resolve(answer.trim());
  }));
}

function askSecret(question) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    throw new Error("Run this command in an interactive terminal so the password stays hidden.");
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
        if (character === "\u007f" || character === "\b") password = password.slice(0, -1);
        else if (character >= " ") password += character;
      }
    }

    input.on("data", onData);
  });
}

async function main() {
  const role = (await ask("Account type (admin, employee): ")).toLowerCase();
  if (!ACCOUNT_ROLES.has(role) || !["admin", "employee"].includes(role)) {
    throw new Error("Choose admin or employee. Customers register from the website.");
  }
  const name = await ask("Full name: ");
  const email = validateEmail(await ask("Email: "));
  const phone = await ask("Phone: ");
  const password = await askSecret("Password (12-72 bytes, hidden): ");
  const { errors, value } = validateRegistration({ name, email, phone, password });
  if (Object.keys(errors).length) throw new Error(Object.values(errors).join(" "));
  if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI in .env or the current environment first.");

  await connectDatabase(process.env.MONGODB_URI);
  try {
    const user = await User.create({
      name: value.name,
      email: value.email,
      phone: value.phone,
      passwordHash: await bcrypt.hash(value.password, 12),
      role
    });
    console.log("Created " + user.role + " account for " + user.email + ".");
  } catch (error) {
    if (error.code === 11000) throw new Error("An account with this email already exists.");
    throw error;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(error => {
  console.error("Could not create account:", error.message);
  process.exitCode = 1;
});
