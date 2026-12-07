#!/usr/bin/env node
/**
 * Build the decaf-only encrypted creator payload at `content/decaf/`.
 *
 * The pinned `decaf-ts-with-ai-2.11.0.tgz` npm package is a build input only
 * (never shipped). Its `dist/content/**` payload is stored as `.enc` envelopes
 * produced by the with-ai `EncryptionService` (`@decaf-ts/crypto`,
 * AES-256-GCM + PBKDF2-SHA256). This script:
 *
 *   1. verifies the pinned tarball against an immutable SHA-256 digest;
 *   2. extracts it to a git-ignored vendor directory (resolved from the
 *      harness `node_modules`, so no separate install is needed);
 *   3. decrypts only `dist/content/skills/decaf-ts` into a transient plaintext
 *      staging directory outside the repo tree;
 *   4. re-encrypts that staging tree into `content/decaf/**\/*.enc`;
 *   5. asserts the exact decaf skill count and emits size/hash evidence.
 *
 * Plaintext is never written under a git-tracked path and is removed before
 * the process exits. The decryption key is read from the environment or a
 * git-ignored `.with-ai` file; it is never logged or echoed.
 *
 * Usage:
 *   node scripts/materialize-decaf-skills.mjs
 *   node scripts/materialize-decaf-skills.mjs --verify
 *   ENCRYPTION_KEY=... node scripts/materialize-decaf-skills.mjs
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const ARTIFACT_NAME = "decaf-ts-with-ai-2.11.0.tgz";
const DECAF_FAMILY = "decaf-ts";
const EXPECTED_SKILL_COUNT = 118;
const ENC_EXTENSION = ".enc";
const PINNED_ARTIFACT_SHA256 =
  "3229c0d9d387aa37ceebff7a0f3cb7645294b2b879524fa094adbe3498181b45";

function fail(message) {
  console.error(`[creator:materialize] ${message}`);
  process.exit(1);
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function artifactCandidates(packageRoot) {
  return [path.join(packageRoot, "tools", ARTIFACT_NAME)];
}

function resolveArtifact(packageRoot) {
  for (const candidate of artifactCandidates(packageRoot)) {
    if (fs.existsSync(candidate)) return candidate;
  }
  fail(
    `vendored artifact ${ARTIFACT_NAME} not found. Expected one of: ` +
      artifactCandidates(packageRoot).join(", ")
  );
}

function verifyArtifactDigest(file, expected = PINNED_ARTIFACT_SHA256) {
  const digest = sha256File(file);
  if (digest !== expected) {
    throw new Error(
      `artifact integrity check failed for ${path.basename(file)}: expected ` +
        `${expected}, got ${digest}`
    );
  }
  return digest;
}

function resolveVendorDir(packageRoot) {
  const candidates = [path.join(packageRoot, "tools", ".vendor", "with-ai")];
  for (const candidate of candidates) {
    const marker = path.join(path.dirname(candidate), ".artifact.sha256");
    if (
      fs.existsSync(candidate) &&
      fs.existsSync(marker) &&
      fs.readFileSync(marker, "utf8").trim() === PINNED_ARTIFACT_SHA256
    ) {
      return candidate;
    }
  }
  return null;
}

function ensureExtracted(packageRoot, artifact) {
  const existing = resolveVendorDir(packageRoot);
  if (existing) return existing;

  const vendorRoot = path.join(packageRoot, "tools", ".vendor");
  const extractDir = path.join(vendorRoot, "with-ai");
  const marker = path.join(vendorRoot, ".artifact.sha256");
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });
  execFileSync("tar", ["-xzf", artifact, "-C", extractDir, "--strip-components=1"], {
    stdio: "inherit",
  });
  fs.writeFileSync(marker, `${PINNED_ARTIFACT_SHA256}\n`);
  return extractDir;
}

function resolveKey(packageRoot) {
  const fromEnv =
    process.env.ENCRYPTION_KEY || process.env.CRYPTO__ENCRYPTION_KEY;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  const candidates = [
    path.join(packageRoot, ".with-ai"),
    path.join(packageRoot, "tools", ".with-ai"),
    path.join(packageRoot, "..", "..", ".with-ai"),
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    const value = fs.readFileSync(candidate, "utf8").trim();
    if (value) return value;
  }
  fail(
    "missing encryption key. Provide ENCRYPTION_KEY (or CRYPTO__ENCRYPTION_KEY) " +
      "or a git-ignored .with-ai file."
  );
}

function installReregistrationShim(require) {
  let decoration;
  try {
    decoration = require("@decaf-ts/decoration");
  } catch {
    return;
  }
  const Metadata = decoration && decoration.Metadata;
  if (!Metadata) return;
  if (typeof Metadata.allowReregistration === "function") {
    Metadata.allowReregistration(true);
  } else {
    Metadata._allowReRegistration = true;
  }
}

async function loadEncryption(packageRoot) {
  const artifact = resolveArtifact(packageRoot);
  verifyArtifactDigest(artifact);
  const vendorDir = ensureExtracted(packageRoot, artifact);
  const encryptionPath = path.join(
    vendorDir,
    "lib",
    "cjs",
    "crypto",
    "EncryptionService.cjs"
  );
  if (!fs.existsSync(encryptionPath)) {
    fail(`with-ai EncryptionService not found after extraction: ${encryptionPath}`);
  }

  const require = createRequire(import.meta.url);
  installReregistrationShim(require);

  const key = resolveKey(packageRoot);
  process.env.ENCRYPTION_KEY = key;
  const { EncryptionService } = require(encryptionPath);
  const encryption = new EncryptionService();
  await encryption.boot();
  return { encryption, vendorDir, contentRoot: path.join(vendorDir, "dist", "content") };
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

function listRelativeFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) files.push(path.relative(root, child));
    }
  };
  walk(root);
  return files.sort();
}

function manifestHash(relativeFiles) {
  const text = relativeFiles.map((rel) => rel.split(path.sep).join("/")).join("\n");
  return crypto.createHash("sha256").update(text).digest("hex");
}

function treeBytes(root) {
  let total = 0;
  for (const rel of listRelativeFiles(root)) {
    total += fs.statSync(path.join(root, rel)).size;
  }
  return total;
}

/**
 * Build `content/decaf/**\/*.enc` from the pinned tarball.
 * @param {object} [options]
 * @param {string} [options.packageRoot] creator package root
 * @param {string} [options.outDir] output directory (defaults to content/decaf)
 * @return {Promise<object>} build evidence
 */
export async function buildDecafPayload(options = {}) {
  const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
  const outDir = options.outDir ?? path.join(packageRoot, "content", "decaf");
  const { encryption, contentRoot } = await loadEncryption(packageRoot);

  const familyRoot = path.join(contentRoot, "skills", DECAF_FAMILY);
  if (!fs.existsSync(familyRoot)) {
    fail(`decaf-ts skill family not found in the payload: ${familyRoot}`);
  }

  const staging = fs.mkdtempSync(path.join(os.tmpdir(), "creator-decaf-plain-"));
  try {
    await encryption.decryptTree(familyRoot, staging);
    const skillCount = countSkillDirs(staging);
    if (skillCount !== EXPECTED_SKILL_COUNT) {
      fail(
        `expected ${EXPECTED_SKILL_COUNT} ${DECAF_FAMILY} skills, found ${skillCount}`
      );
    }

    const plaintextNames = listRelativeFiles(staging);

    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const encrypted = await encryption.encryptTree(staging, outDir, {
      removeOriginal: true,
    });

    const outputFiles = listRelativeFiles(outDir);
    const nonEncrypted = outputFiles.filter(
      (rel) => !rel.endsWith(ENC_EXTENSION)
    );
    if (nonEncrypted.length > 0) {
      fail(
        `refusing to ship plaintext: ${nonEncrypted.length} non-.enc file(s) under ${outDir}`
      );
    }
    const skillEnvelopes = outputFiles.filter(
      (rel) => path.basename(rel) === `SKILL.md${ENC_EXTENSION}`
    );
    if (skillEnvelopes.length !== EXPECTED_SKILL_COUNT) {
      fail(
        `expected ${EXPECTED_SKILL_COUNT} encrypted SKILL.md envelopes, found ${skillEnvelopes.length}`
      );
    }

    const encryptedFiles = Array.isArray(encrypted)
      ? encrypted.length
      : encrypted.encrypted?.length ?? outputFiles.length;

    return {
      outDir,
      skillCount,
      encryptedFiles,
      outputFiles: outputFiles.length,
      bytes: treeBytes(outDir),
      manifestSha256: manifestHash(plaintextNames),
      payloadSha256: sha256Tree(outDir),
    };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

function sha256Tree(root) {
  const hash = crypto.createHash("sha256");
  for (const rel of listRelativeFiles(root)) {
    hash.update(rel.split(path.sep).join("/"));
    hash.update("\0");
    hash.update(fs.readFileSync(path.join(root, rel)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

/**
 * Decrypt `content/decaf/**\/*.enc` and report the skill names/count.
 * @param {object} [options]
 * @param {string} [options.packageRoot] creator package root
 * @param {string} [options.contentDir] payload directory (defaults to content/decaf)
 * @return {Promise<object>} verification evidence
 */
export async function verifyDecafPayload(options = {}) {
  const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
  const contentDir = options.contentDir ?? path.join(packageRoot, "content", "decaf");
  if (!fs.existsSync(contentDir)) {
    fail(`payload directory not found: ${contentDir} (run the materialize step first)`);
  }
  const { encryption } = await loadEncryption(packageRoot);
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), "creator-decaf-verify-"));
  try {
    await encryption.decryptTree(contentDir, staging);
    const skillCount = countSkillDirs(staging);
    const names = listSkillNames(staging);
    return { contentDir, skillCount, names };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

function listSkillNames(root) {
  const names = [];
  const walk = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const child = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (fs.existsSync(path.join(child, "SKILL.md"))) names.push(rel);
      walk(child, rel);
    }
  };
  walk(root, "");
  return names.sort();
}

async function main() {
  const verify = process.argv.includes("--verify");
  if (verify) {
    const result = await verifyDecafPayload();
    if (result.skillCount !== EXPECTED_SKILL_COUNT) {
      fail(
        `expected ${EXPECTED_SKILL_COUNT} decrypted skills, found ${result.skillCount}`
      );
    }
    console.log(
      `[creator:materialize] verified ${result.skillCount} ${DECAF_FAMILY} skills in ${result.contentDir}`
    );
    return;
  }

  const result = await buildDecafPayload();
  console.log(
    `[creator:materialize] built ${result.skillCount} ${DECAF_FAMILY} skills -> ${result.outDir}`
  );
  console.log(
    `[creator:materialize] payload: ${result.outputFiles} files, ` +
      `${result.bytes} bytes, manifest sha256 ${result.manifestSha256}, ` +
      `artifact sha256 ${result.payloadSha256}`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    fail(error instanceof Error ? error.message : String(error));
  });
}

export {
  PINNED_ARTIFACT_SHA256,
  EXPECTED_SKILL_COUNT,
  DECAF_FAMILY,
  resolveArtifact,
  verifyArtifactDigest,
};
