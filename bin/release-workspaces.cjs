#!/usr/bin/env node
/**
 * Sequenced release of the harness npm workspaces (SDK + plugins).
 *
 * Same spirit as `npm run release` (tag-release) for a single package, but for
 * a monorepo:
 *  - builds every workspace (`npm run build:plugins`)
 *  - bumps all workspace versions first, when `--bump` is used
 *  - publishes in dependency order (SDK before plugins)
 *  - each workspace is published to the registry declared in its own
 *    `publishConfig.registry` (npmjs when unset)
 *  - skips any name@version already present on its target registry, so a
 *    re-run (local after CI, or CI after a local publish) is safe
 *
 * Usage:
 *   node bin/release-workspaces.cjs
 *   node bin/release-workspaces.cjs --dry-run
 *   node bin/release-workspaces.cjs --bump patch --otp 123456
 *   node bin/release-workspaces.cjs --skip-build --provenance
 *
 * Env:
 *   NPM_OTP        optional one-time password (or pass --otp)
 *   NODE_AUTH_TOKEN / NPM_TOKEN  ambient auth for the target registry
 *   GITHUB_ACTIONS=true          enables --provenance by default when asked
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = process.cwd();
const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const valueOf = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const dryRun = has("--dry-run");
const skipBuild = has("--skip-build");
const provenance = has("--provenance");
const bump = valueOf("--bump");
const otp = valueOf("--otp") || process.env.NPM_OTP;

// Publish order: the plugin SDK first (plugin authors consume it), then the
// individual plugins. The merged creator package publishes once, alongside the
// capability plugins.
const ORDER = [
  "@decaf-ts/harness-plugin-sdk",
  "@decaf-ts/harness-creator",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-memory",
  "@decaf-ts/harness-modlens",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-workflow",
  "@decaf-ts/harness-rewind",
  "@decaf-ts/harness-session-auto-resume",
  "@decaf-ts/harness-sandbox-bwrap",
];

function run(command, argv, cwd = root, extraEnv = {}) {
  const result = spawnSync(command, argv, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) process.exit(result.status || 1);
}

function capture(command, argv, cwd = root, extraEnv = {}) {
  return spawnSync(command, argv, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
  });
}

function workspaceDirs() {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const dirs = [];
  for (const ws of manifest.workspaces || []) {
    if (ws.endsWith("/*")) {
      const base = ws.slice(0, -2);
      for (const entry of fs.readdirSync(path.join(root, base))) {
        const dir = path.join(base, entry);
        if (fs.existsSync(path.join(root, dir, "package.json"))) dirs.push(dir);
      }
    } else if (fs.existsSync(path.join(root, ws, "package.json"))) {
      dirs.push(ws);
    }
  }
  if (!dirs.length) {
    // Zero-symlink start shape: npm `workspaces` is intentionally removed so
    // the start path installs published registry packages. The plugin packages
    // still live in the repo for development and release; scan them directly.
    const candidates = ["harness-plugin-sdk"];
    const pluginsRoot = path.join(root, "plugins");
    if (fs.existsSync(pluginsRoot)) {
      for (const entry of fs.readdirSync(pluginsRoot)) {
        candidates.push(path.join("plugins", entry));
      }
    }
    for (const dir of candidates) {
      if (fs.existsSync(path.join(root, dir, "package.json"))) dirs.push(dir);
    }
  }
  return dirs;
}

function readPackage(dir) {
  return JSON.parse(fs.readFileSync(path.join(root, dir, "package.json"), "utf8"));
}

function orderedPackages() {
  const found = new Map();
  for (const dir of workspaceDirs()) {
    const pkg = readPackage(dir);
    if (!pkg.name || !pkg.version || pkg.private) continue;
    found.set(pkg.name, { dir, pkg });
  }
  const ordered = ORDER.filter((name) => found.has(name)).map((name) => found.get(name));
  for (const [name, entry] of found) {
    if (!ORDER.includes(name)) ordered.push(entry);
  }
  return ordered;
}

if (bump && !["patch", "minor", "major", "prerelease"].includes(bump)) {
  console.error(`Invalid --bump value '${bump}' (expected patch|minor|major|prerelease)`);
  process.exit(1);
}

if (!skipBuild) {
  console.log("building plugin workspaces...");
  run("npm", ["run", "build:plugins"]);
}

if (bump) {
  console.log(`bumping all workspace versions (${bump})...`);
  for (const { pkg } of orderedPackages()) {
    run("npm", ["version", bump, "--no-git-tag-version", "--workspace", pkg.name]);
  }
}

const packages = orderedPackages();
if (!packages.length) {
  console.log("no publishable workspaces found");
  process.exit(0);
}

for (const { dir, pkg } of packages) {
  const config = pkg.publishConfig || {};
  const registry = config.registry || "https://registry.npmjs.org/";
  const isGitHub = registry.includes("npm.pkg.github.com");
  const access = config.access || (isGitHub ? "restricted" : "public");

  // A scope mapping (`@decaf-ts:registry=...`) in .npmrc wins over
  // `publishConfig.registry` and even over `--registry`. Packages that ship to
  // GitHub Packages therefore carry their own package-local `.npmrc`, and we
  // publish from inside the package directory so npm picks it up. Everything
  // else gets the npmjs registry passed explicitly.
  const pkgDir = path.join(root, dir);
  // npm ignores a .npmrc that lives inside a workspace package, so for the
  // GitHub Packages packages point npm's *user* config at the package-local
  // file instead. Everything else gets the npmjs registry passed explicitly.
  const env = isGitHub
    ? { npm_config_userconfig: path.join(pkgDir, ".npmrc") }
    : {};
  const registryArgs = isGitHub
    ? []
    : ["--registry", registry, `--@decaf-ts:registry=${registry}`];

  const existing = capture(
    "npm",
    ["view", `${pkg.name}@${pkg.version}`, "version", ...registryArgs],
    pkgDir,
    env
  );
  if (existing.status === 0) {
    console.log(`skip ${pkg.name}@${pkg.version} (already on ${registry})`);
    continue;
  }

  const argv = ["publish", ...registryArgs, "--access", access];
  if (provenance && !isGitHub) argv.push("--provenance");
  if (otp) argv.push("--otp", otp);
  if (dryRun) argv.push("--dry-run");

  console.log(`publishing ${pkg.name}@${pkg.version} -> ${registry}${dryRun ? " (dry-run)" : ""}`);
  run("npm", argv, pkgDir, env);
}

console.log("workspace release complete");
