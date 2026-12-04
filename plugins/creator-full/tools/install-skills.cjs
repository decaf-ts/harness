#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, process, __dirname, module */
"use strict";

/**
 * Legacy full-set installer for the vendored with-ai npm package.
 *
 * The supported path for creator-full is
 * `scripts/materialize-decaf-skills.mjs`, which decrypts only the decaf-ts
 * family into `skills/decaf`. This script is kept package-local for the full
 * install and:
 * 1. verifies the vendored `tools/decaf-ts-with-ai-2.11.0.tgz` npm package
 *    tarball (whose private payload is `.enc`-encrypted) and extracts it into
 *    the git-ignored `tools/.vendor/with-ai`;
 * 2. resolves the decryption password from `ENCRYPTION_KEY` (or the
 *    git-ignored `plugins/creator-full/.with-ai`), never logging it;
 * 3. preloads `registration-shim.cjs` so the duplicate `@decaf-ts/core`
 *    registration in the with-ai dependency graph cannot throw;
 * 4. runs the with-ai `SkillInstaller` against `plugins/creator-full/skills`,
 *    replacing the previous links, so repeated runs are idempotent.
 *
 * The package resolves every `@decaf-ts/*` import of the extracted package
 * from the harness `node_modules`; no separate dependency install is required.
 * See `harness/AGENTS.md` "Skills setup" for vendor, password, and recovery
 * details.
 *
 * @module creator-full.tools.skills.install-skills
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const TOOLS_DIR = path.resolve(__dirname);
const PACKAGE_ROOT = path.resolve(TOOLS_DIR, "..");
const VENDOR_DIR = path.join(TOOLS_DIR, ".vendor");
const ARTIFACT_NAME = "decaf-ts-with-ai-2.11.0.tgz";
const ARTIFACT = path.join(TOOLS_DIR, ARTIFACT_NAME);
/**
 * Immutable SHA-256 digest pinned per vendored with-ai release.
 *
 * The extraction marker is compared against this constant, never against a
 * digest recomputed from whatever tarball happens to be on disk, so a tampered
 * artifact cannot re-digest itself into trust. Bump it only when the vendored
 * `decaf-ts-with-ai-*.tgz` is intentionally replaced.
 * @const {string} PINNED_ARTIFACT_SHA256
 */
const PINNED_ARTIFACT_SHA256 =
  "3229c0d9d387aa37ceebff7a0f3cb7645294b2b879524fa094adbe3498181b45";
const EXTRACT_DIR = path.join(VENDOR_DIR, "with-ai");
const MARKER = path.join(VENDOR_DIR, ".artifact.sha256");
const TARGET_DIR = path.join(PACKAGE_ROOT, "skills");
const PASSWORD_FILE = path.join(PACKAGE_ROOT, ".with-ai");
const INSTALLER = path.join(
  EXTRACT_DIR,
  "lib",
  "cjs",
  "skills",
  "SkillInstaller.cjs"
);

/**
 * Print a prefixed error and terminate the process.
 * @param {string} message human-readable failure reason
 * @return {never}
 */
function fail(message) {
  console.error(`[harness:skills] ${message}`);
  process.exit(1);
}

/**
 * Compute the SHA-256 digest of a file.
 * @param {string} file absolute path
 * @return {string} lowercase hex digest
 */
function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/**
 * Verify an artifact against an immutable pinned digest.
 * @param {string} file absolute path to the artifact
 * @param {string} [expected] expected lowercase hex digest
 * @return {string} the verified digest
 * @throws {Error} when the artifact does not match the pin
 */
function verifyArtifactDigest(file, expected = PINNED_ARTIFACT_SHA256) {
  const digest = sha256(file);
  if (digest !== expected) {
    throw new Error(
      `artifact integrity check failed for ${file}: expected ${expected}, got ${digest}`
    );
  }
  return digest;
}

/**
 * Extract the pinned tarball when it is missing or does not match the digest
 * marker. Re-extraction is idempotent.
 * @return {void}
 */
function ensureExtracted() {
  if (!fs.existsSync(ARTIFACT)) {
    fail(
      `vendored artifact missing: ${ARTIFACT}. ` +
        `Restore it from the harness repository (see harness/AGENTS.md "Skills setup").`
    );
  }
  try {
    verifyArtifactDigest(ARTIFACT);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const markerMatches =
    fs.existsSync(MARKER) &&
    fs.readFileSync(MARKER, "utf8").trim() === PINNED_ARTIFACT_SHA256;
  if (fs.existsSync(EXTRACT_DIR) && markerMatches) return;

  fs.rmSync(EXTRACT_DIR, { recursive: true, force: true });
  fs.mkdirSync(EXTRACT_DIR, { recursive: true });
  execFileSync(
    "tar",
    ["-xzf", ARTIFACT, "-C", EXTRACT_DIR, "--strip-components=1"],
    { stdio: "inherit" }
  );
  fs.writeFileSync(MARKER, `${PINNED_ARTIFACT_SHA256}\n`);
}

/**
 * Resolve the decryption password without ever printing it.
 * @return {string} the encryption key
 */
function resolvePassword() {
  const fromEnv =
    process.env.ENCRYPTION_KEY || process.env.CRYPTO__ENCRYPTION_KEY;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  if (fs.existsSync(PASSWORD_FILE)) {
    const value = fs.readFileSync(PASSWORD_FILE, "utf8").trim();
    if (value) return value;
  }
  fail(
    `missing encryption password. Provide ENCRYPTION_KEY or the git-ignored ` +
      `${PASSWORD_FILE} (see harness/AGENTS.md "Skills setup").`
  );
}

/**
 * Extract, shim, and install the with-ai skills into `<pkg>/skills`.
 * @return {Promise<void>}
 */
async function main() {
  ensureExtracted();
  if (!fs.existsSync(INSTALLER)) {
    fail(`with-ai SkillInstaller not found after extraction: ${INSTALLER}`);
  }

  process.env.ENCRYPTION_KEY = resolvePassword();
  require("./registration-shim.cjs");

  const { SkillInstaller } = require(INSTALLER);
  const installed = await new SkillInstaller().install({
    harness: "opencode",
    targetDir: TARGET_DIR,
    packageDir: EXTRACT_DIR,
  });

  console.log(
    `[harness:skills] linked ${installed.length} with-ai skill(s) into ${TARGET_DIR}`
  );
}

/**
 * Run the installer only when this file is the entrypoint, so tests can
 * require it for {@link verifyArtifactDigest} without triggering installs.
 */
if (require.main === module) {
  main().catch((error) => {
    console.error(
      `[harness:skills] ${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(1);
  });
}

/**
 * Programmatic exports for tests and tooling.
 * @property {string} PINNED_ARTIFACT_SHA256 - the immutable artifact digest.
 * @property {function(string): string} sha256 - file digest helper.
 * @property {function(string, string=): string} verifyArtifactDigest - pin check.
 * @property {string} ARTIFACT - the vendored npm package tarball path.
 * @property {string} VENDOR_DIR - the package-local extraction root.
 * @property {string} TARGET_DIR - the package-local skill target directory.
 * @property {string} PASSWORD_FILE - the package-local `.with-ai` password file.
 */
module.exports = {
  PINNED_ARTIFACT_SHA256,
  sha256,
  verifyArtifactDigest,
  ARTIFACT,
  VENDOR_DIR,
  TARGET_DIR,
  PASSWORD_FILE,
};
