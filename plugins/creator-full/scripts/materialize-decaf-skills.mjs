#!/usr/bin/env node
/**
 * Materialize the decaf-ts skill family from the vendored with-ai npm package
 * tarball into the git-ignored `skills/decaf/` directory.
 *
 * The vendored `.tgz` is an ordinary gzipped npm package (about 2300 entries),
 * not an encrypted archive: its private `dist/content/**` payload is stored as
 * `.enc` files. The script is package-local and self-contained: it verifies the
 * pinned tarball copied into `tools/`, extracts it into a git-ignored vendor
 * folder, resolves the decryption password from `ENCRYPTION_KEY` (or a
 * git-ignored `.with-ai` file), decrypts the content tree through the package's
 * own `EncryptionService`, and copies only `skills/decaf-ts` (exactly 118 skill
 * directories). Plaintext is never written anywhere that git tracks.
 *
 * Usage:
 *   ENCRYPTION_KEY=... node scripts/materialize-decaf-skills.mjs
 *   node scripts/materialize-decaf-skills.mjs   # uses a local .with-ai file
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const TOOLS_DIR = path.join(PACKAGE_ROOT, "tools");
const ARTIFACT = path.join(TOOLS_DIR, "decaf-ts-with-ai-2.11.0.tgz");
const EXTRACT_DIR = path.join(TOOLS_DIR, ".vendor", "with-ai");
const MARKER = path.join(TOOLS_DIR, ".vendor", ".artifact.sha256");
const DECRYPTED_DIR = path.join(TOOLS_DIR, ".decrypted");
const SHIM = path.join(TOOLS_DIR, "registration-shim.cjs");
const TARGET_DIR = path.join(PACKAGE_ROOT, "skills", "decaf");

/** Immutable digest of the vendored with-ai artifact. */
const PINNED_ARTIFACT_SHA256 =
  "3229c0d9d387aa37ceebff7a0f3cb7645294b2b879524fa094adbe3498181b45";

/** Only the decaf-ts family is materialized, never the whole 260-skill set. */
const DECAF_FAMILY = "decaf-ts";
const EXPECTED_DECAF_SKILL_COUNT = 118;

function fail(message) {
  console.error(`[creator-full:materialize] ${message}`);
  process.exit(1);
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function ensureExtracted() {
  if (!fs.existsSync(ARTIFACT)) {
    fail(
      `vendored artifact missing: ${ARTIFACT}. ` +
        "Restore it from the tools/ directory."
    );
  }
  const digest = sha256(ARTIFACT);
  if (digest !== PINNED_ARTIFACT_SHA256) {
    fail(
      `artifact integrity check failed for ${ARTIFACT}: expected ` +
        `${PINNED_ARTIFACT_SHA256}, got ${digest}`
    );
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

function resolvePassword() {
  const fromEnv = process.env.ENCRYPTION_KEY || process.env.CRYPTO__ENCRYPTION_KEY;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  const candidates = [
    path.join(PACKAGE_ROOT, ".with-ai"),
    path.join(TOOLS_DIR, ".with-ai"),
    path.join(PACKAGE_ROOT, "..", "..", ".with-ai"),
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    const value = fs.readFileSync(candidate, "utf8").trim();
    if (value) return value;
  }
  fail(
    "missing encryption password. Provide ENCRYPTION_KEY or a git-ignored " +
      ".with-ai file in the package, tools/, or harness root."
  );
}

function countSkillDirs(root) {
  let count = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const child = path.join(dir, entry.name);
      if (fs.existsSync(path.join(child, "SKILL.md"))) count += 1;
      walk(child);
    }
  };
  walk(root);
  return count;
}

async function main() {
  ensureExtracted();
  if (!fs.existsSync(SHIM)) {
    fail(`registration shim missing: ${SHIM}`);
  }

  process.env.ENCRYPTION_KEY = resolvePassword();
  const require = createRequire(import.meta.url);
  require(SHIM);

  const encryptionPath = path.join(
    EXTRACT_DIR,
    "lib",
    "cjs",
    "crypto",
    "EncryptionService.cjs"
  );
  if (!fs.existsSync(encryptionPath)) {
    fail(`with-ai EncryptionService not found after extraction: ${encryptionPath}`);
  }
  const { EncryptionService } = require(encryptionPath);
  const encryption = new EncryptionService();
  await encryption.boot();

  const contentRoot = path.join(EXTRACT_DIR, "dist", "content");
  if (!fs.existsSync(contentRoot)) {
    fail(`with-ai encrypted content not found: ${contentRoot}`);
  }
  fs.rmSync(DECRYPTED_DIR, { recursive: true, force: true });
  await encryption.decryptTree(contentRoot, DECRYPTED_DIR);

  const familyRoot = path.join(
    DECRYPTED_DIR,
    "skills",
    DECAF_FAMILY
  );
  if (!fs.existsSync(familyRoot)) {
    fail(`decaf-ts skill family not found after decryption: ${familyRoot}`);
  }

  fs.rmSync(TARGET_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(TARGET_DIR), { recursive: true });
  fs.cpSync(familyRoot, TARGET_DIR, { recursive: true });

  const count = countSkillDirs(TARGET_DIR);
  if (count !== EXPECTED_DECAF_SKILL_COUNT) {
    fail(
      `expected ${EXPECTED_DECAF_SKILL_COUNT} ${DECAF_FAMILY} skills, found ${count}`
    );
  }

  // Plaintext private bodies live only in the git-ignored target tree.
  fs.rmSync(DECRYPTED_DIR, { recursive: true, force: true });

  console.log(
    `[creator-full:materialize] materialized ${count} ${DECAF_FAMILY} skills into ${TARGET_DIR}`
  );
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
