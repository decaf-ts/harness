/**
 * @module harness-creator/tests/unit/unlock-crypto.test
 * @summary Verifies SAA-2463 Phase 0.4 crypto and in-memory payload handling:
 * envelope parsing, the key-gated decrypt of `content/decaf` (125 files ->
 * 118 rank-60 `custom` skills), the `WithAiSkillProvider` in-memory load/who
 * wipe contract, and wrong-key secret hygiene.
 */

import { describe, expect } from "vitest";
import crypto from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  createEnvelopeDecryptor,
  decryptDecafTree,
  decryptEnvelope,
  ENCRYPTED_EXTENSION,
  parseEnvelope,
} from "../../src/backend/unlock/crypto.js";
import {
  createWithAiSkillProvider,
  WITH_AI_SKILL_FILE,
  WITH_AI_VIRTUAL_PATH_PREFIX,
  WithAiSkillProvider,
} from "../../src/backend/unlock/WithAiSkillProvider.js";
import {
  DECAF_SKILL_PROVIDER_NAME,
  DECAF_SKILL_RANK,
} from "../../src/backend/skill/index.js";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const CONTENT_DIR = join(PACKAGE_ROOT, "content", "decaf");
const EXPECTED_FILE_COUNT = 125;
const EXPECTED_SKILL_COUNT = 118;

function resolveEncryptionKey(): string | undefined {
  const fromEnv =
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.CRYPTO__ENCRYPTION_KEY?.trim();
  if (fromEnv) return fromEnv;
  for (const candidate of [
    join(PACKAGE_ROOT, "..", "..", ".with-ai"),
    join(PACKAGE_ROOT, ".with-ai"),
    join(PACKAGE_ROOT, "tools", ".with-ai"),
  ]) {
    if (!existsSync(candidate)) continue;
    const value = readFileSync(candidate, "utf8").trim();
    if (value) return value;
  }
  return undefined;
}

function countEncryptedFiles(root: string): number {
  let count = 0;
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const child = join(directory, entry.name);
      if (entry.isDirectory()) visit(child);
      else if (entry.isFile() && entry.name.endsWith(ENCRYPTED_EXTENSION)) {
        count += 1;
      }
    }
  };
  visit(root);
  return count;
}

const ENCRYPTION_KEY = resolveEncryptionKey();
const itWithKey = ENCRYPTION_KEY ? it : it.skip;

describe("with-ai envelope parsing", () => {
  const validEnvelope = {
    v: 1,
    alg: "AES-256-GCM",
    kdf: "PBKDF2-SHA256",
    salt: "c2FsdA==",
    data: "ZGF0YQ==",
  };

  it("accepts a well-formed v1 AES-256-GCM / PBKDF2-SHA256 envelope", () => {
    expect(parseEnvelope(JSON.stringify(validEnvelope))).toEqual(validEnvelope);
  });

  it("rejects non-JSON, wrong version, wrong cipher, and missing fields", () => {
    for (const raw of [
      "not json",
      JSON.stringify({ ...validEnvelope, v: 2 }),
      JSON.stringify({ ...validEnvelope, alg: "AES-128-CBC" }),
      JSON.stringify({ ...validEnvelope, kdf: "scrypt" }),
      JSON.stringify({ ...validEnvelope, salt: "" }),
      JSON.stringify({ ...validEnvelope, data: "" }),
      JSON.stringify([]),
      JSON.stringify(null),
    ]) {
      expect(() => parseEnvelope(raw, "core-model-decoration/SKILL.md")).toThrow(
        /not (valid|recognized)/
      );
    }
  });

  it("never echoes the raw envelope or key when decryption fails", async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    const decryptor = {
      decrypt: async () => {
        throw new Error(`crypto exploded with ${sentinel}`);
      },
    };
    let caught: unknown;
    try {
      await decryptEnvelope(
        JSON.stringify(validEnvelope),
        sentinel,
        decryptor,
        "sample.enc"
      );
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    const record = caught as Error;
    expect(record.message).not.toContain(sentinel);
    expect(String(record.stack)).not.toContain(sentinel);
    expect(record.message).toContain("Failed to decrypt");
  });

  it("boots a @decaf-ts/crypto decryptor with a decrypt() call", async () => {
    const decryptor = await createEnvelopeDecryptor();
    expect(typeof decryptor.decrypt).toBe("function");
  });
});

describe("decryptDecafTree and WithAiSkillProvider (key-gated)", () => {
  itWithKey(
    "decrypts 125 payload files into an in-memory 118-skill rank-60 provider",
    async () => {
      expect(countEncryptedFiles(CONTENT_DIR)).toBe(EXPECTED_FILE_COUNT);

      const tree = await decryptDecafTree(CONTENT_DIR, ENCRYPTION_KEY as string);
      expect(tree.size).toBe(EXPECTED_FILE_COUNT);
      for (const [relativePath, plaintext] of tree) {
        expect(relativePath.endsWith(ENCRYPTED_EXTENSION)).toBe(false);
        expect(typeof plaintext).toBe("string");
        expect(plaintext.length).toBeGreaterThan(0);
      }

      const provider = createWithAiSkillProvider({
        name: DECAF_SKILL_PROVIDER_NAME,
        rank: DECAF_SKILL_RANK,
        files: tree,
      });

      expect(provider).toBeInstanceOf(WithAiSkillProvider);
      expect(provider.name).toBe("harness-creator-decaf");
      expect(provider.layers).toEqual(["custom"]);
      expect(provider.size).toBe(EXPECTED_SKILL_COUNT);

      const candidates = await provider.discover();
      expect(candidates).toHaveLength(EXPECTED_SKILL_COUNT);
      expect(new Set(candidates.map((candidate) => candidate.name)).size).toBe(
        EXPECTED_SKILL_COUNT
      );
      for (const candidate of candidates) {
        expect(candidate.rank).toBe(60);
        expect(candidate.source).toBe("custom");
        expect(candidate.path).toBe(
          `${WITH_AI_VIRTUAL_PATH_PREFIX}${candidate.name}/${WITH_AI_SKILL_FILE}`
        );
      }

      const loaded = await provider.load(candidates[0].name);
      expect(loaded).toBeDefined();
      expect(loaded?.name).toBe(candidates[0].name);
      expect((loaded?.content ?? "").trim().length).toBeGreaterThan(0);
    }
  );

  itWithKey(
    "dispose() wipes the decrypted files and defeats discovery and load",
    async () => {
      const tree = await decryptDecafTree(CONTENT_DIR, ENCRYPTION_KEY as string);
      const provider = createWithAiSkillProvider({
        name: DECAF_SKILL_PROVIDER_NAME,
        rank: DECAF_SKILL_RANK,
        files: tree,
      });
      const [first] = await provider.discover();
      expect(provider.size).toBe(EXPECTED_SKILL_COUNT);

      provider.dispose();

      expect(provider.isDisposed).toBe(true);
      expect(provider.size).toBe(0);
      expect(await provider.discover()).toEqual([]);
      expect(await provider.load(first.name)).toBeUndefined();
    }
  );

  itWithKey(
    "a wrong key throws without echoing the sentinel key in the message or stack",
    async () => {
      const sentinel = `SENTINEL_${crypto.randomBytes(18).toString("hex")}`;
      let caught: unknown;
      try {
        await decryptDecafTree(CONTENT_DIR, sentinel);
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(Error);
      const record = caught as Error;
      expect(record.message).not.toContain(sentinel);
      expect(String(record.stack)).not.toContain(sentinel);
      expect(record.message).not.toContain(
        Buffer.from(sentinel).toString("base64")
      );
      expect(record.message).toContain("Failed to decrypt");
    }
  );
});
