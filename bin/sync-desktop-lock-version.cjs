#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
const lockPath = path.join(process.cwd(), "desktop", "server", "package-lock.json");
if (!fs.existsSync(lockPath)) process.exit(0);
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
if (lock.packages && lock.packages[""]) {
  lock.version = root.version;
  lock.packages[""].version = root.version;
}
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
