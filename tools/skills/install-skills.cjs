#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, process, __dirname, module */
"use strict";

/**
 * Reproducible installer for the vendored with-ai skill set.
 *
 * `npm run harness:skills` (from `harness/`) runs this script. It:
 * 1. verifies the pinned artifact `tools/vendor/decaf-ts-with-ai-2.11.0.tgz`
 *    is present and extracts it into the git-ignored `tools/vendor/with-ai`;
 * 2. resolves the decryption password from `ENCRYPTION_KEY` (or the
 *    git-ignored `harness/.with-ai`), never logging it;
 * 3. preloads `registration-shim.cjs` so the duplicate `@decaf-ts/core`
 *    registration in the with-ai dependency graph cannot throw;
 * 4. runs the with-ai `SkillInstaller` against `harness/skills`, replacing
 *    the previous links, so repeated runs are idempotent.
 *
 * The harness resolves every `@decaf-ts/*` import of the extracted package
 * from `harness/node_modules`; no separate dependency install is required.
 * See `harness/AGENTS.md` "Skills setup" for vendor, password, and recovery
 * details.
 *
 * @module harness.tools.skills.install-skills
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const HARNESS_ROOT = path.resolve(__dirname, "..", "..");
const VENDOR_DIR = path.join(HARNESS_ROOT, "tools", "vendor");
const ARTIFACT_NAME = "decaf-ts-with-ai-2.11.0.tgz";
const ARTIFACT = path.join(VENDOR_DIR, ARTIFACT_NAME);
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
const MARKER = path.join(EXTRACT_DIR, ".artifact.sha256");
const TARGET_DIR = path.join(HARNESS_ROOT, "skills");
const PASSWORD_FILE = path.join(HARNESS_ROOT, ".with-ai");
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
 * Extract, shim, and install the with-ai skills into `harness/skills`.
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
 */
module.exports = {
  PINNED_ARTIFACT_SHA256,
  sha256,
  verifyArtifactDigest,
};
