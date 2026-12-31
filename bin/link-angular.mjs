#!/usr/bin/env node
/**
 * @module bin/link-angular
 * @description Postinstall hook (`npm run link:angular`): points `src/frontend/node_modules` at the
 * root `node_modules` so the Angular project resolves the single installed copy of the npm packages
 * when the folder is absent after a fresh install. Leaves an existing real folder untouched and
 * does nothing when `node_modules` has not been installed yet.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const harnessRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const nodeModules = path.join(harnessRoot, "node_modules");

function safeRealpath(target) {
  try {
    return fs.realpathSync(target);
  } catch {
    return null;
  }
}

function log(message) {
  process.stdout.write(`[link-angular] ${message}\n`);
}

function ensureFrontendNodeModulesLink() {
  const frontendDir = path.join(harnessRoot, "src", "frontend");
  if (!fs.existsSync(frontendDir)) return;
  const target = path.join(frontendDir, "node_modules");
  const existing = fs.lstatSync(target, { throwIfNoEntry: false });
  if (existing && !existing.isSymbolicLink()) return;
  const expected = path.relative(frontendDir, nodeModules);
  if (existing?.isSymbolicLink()) {
    if (safeRealpath(target) === safeRealpath(nodeModules)) return;
    fs.unlinkSync(target);
  }
  fs.symlinkSync(expected, target, "dir");
  log(`linked ${path.relative(harnessRoot, target)} -> ${expected}`);
}

if (fs.existsSync(nodeModules)) {
  ensureFrontendNodeModulesLink();
}
