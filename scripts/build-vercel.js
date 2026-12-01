"use strict";

const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const publicRoot = path.join(projectRoot, "public");
const publicEntries = [
  ["index.html", "index.html"],
  ["css", "css"],
  ["js", "js"],
  ["assets", "assets"],
  ["pages/public", "pages/public"]
];

for (const [source, destination] of publicEntries) {
  fs.cpSync(
    path.join(projectRoot, source),
    path.join(publicRoot, destination),
    { recursive: true }
  );
}
