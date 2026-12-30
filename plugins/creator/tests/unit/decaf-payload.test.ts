/**
 * @module harness-creator/tests/unit/decaf-payload.test
 * @summary Verifies the shipped decaf-only encrypted creator payload: envelope
 * structure, deterministic name manifests, npm pack contents, key-gated
 * decrypt round-trip, artifact integrity pin, and encryption-key hygiene.
 */

import { describe, expect } from "vitest";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const SCRIPT_PATH = join(PACKAGE_ROOT, "scripts", "materialize-decaf-skills.mjs");
const CONTENT_DIR = join(PACKAGE_ROOT, "content", "decaf");
const ARTIFACT_PATH = join(PACKAGE_ROOT, "tools", "decaf-ts-with-ai-2.11.0.tgz");

const EXPECTED_SKILL_COUNT = 118;
const EXPECTED_ENC_FILE_COUNT = 125;
const EXPECTED_PAYLOAD_BYTES = 779389;
const PINNED_ARTIFACT_SHA256 =
  "3229c0d9d387aa37ceebff7a0f3cb7645294b2b879524fa094adbe3498181b45";
const EXPECTED_MANIFEST_SHA256 =
  "d1733ee923e5d85cc58f98d96868076e1952282ba4e834064dae5ac7ba217a51";
const ENVELOPE_KEYS = ["alg", "data", "kdf", "salt", "v"];
const EVIDENCE_PREFIX = "EVIDENCE:";

interface ChildResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

interface BuildEvidence {
  skillCount: number;
  encryptedFiles: number;
  outputFiles: number;
  bytes: number;
  manifestSha256: string;
  payloadSha256: string;
}

interface VerifyEvidence {
  skillCount: number;
  names: string[];
}

interface IntegrityEvidence {
  pinned: string;
  accepted: string;
  defaultAccepted: string;
  threw: boolean;
  message: string;
  skillCount: number;
  family: string;
}

function walkRelativeFiles(root: string): string[] {
  const files: string[] = [];
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = join(dir, entry.name);
      if (entry.isDirectory()) visit(child);
      else if (entry.isFile()) files.push(relative(root, child).split(sep).join("/"));
    }
  };
  visit(root);
  return files.sort();
}

function sha256Manifest(names: string[]): string {
  return crypto.createHash("sha256").update(names.join("\n")).digest("hex");
}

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

const ENCRYPTION_KEY = resolveEncryptionKey();
const itWithKey = ENCRYPTION_KEY ? it : it.skip;

function childEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  return { ...process.env, ...extra };
}

function spawnNodeModule(code: string, env: Record<string, string> = {}): ChildResult {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    cwd: PACKAGE_ROOT,
    env: childEnv({
      SCRIPT_URL: pathToFileURL(SCRIPT_PATH).href,
      PACKAGE_ROOT,
      ...env,
    }),
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function spawnCli(args: string[], env: Record<string, string> = {}): ChildResult {
  const result = spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    cwd: PACKAGE_ROOT,
    env: childEnv(env),
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function extractEvidence<T>(result: ChildResult, label: string): T {
  if (result.status !== 0) {
    throw new Error(
      `${label} failed (status ${result.status}): ${result.stderr || result.stdout}`
    );
  }
  const line = result.stdout
    .split("\n")
    .filter((entry) => entry.startsWith(EVIDENCE_PREFIX))
    .pop();
  if (!line) {
    throw new Error(
      `${label} emitted no evidence line. stdout=${result.stdout} stderr=${result.stderr}`
    );
  }
  return JSON.parse(line.slice(EVIDENCE_PREFIX.length)) as T;
}

function tempOutDir(prefix: string): string {
  return join(mkdtempSync(join(tmpdir(), prefix)), "out");
}

const SHIPPED_FILES = existsSync(CONTENT_DIR)
  ? walkRelativeFiles(CONTENT_DIR)
  : [];
const ENC_FILES = SHIPPED_FILES.filter((file) => file.endsWith(".enc"));
const NON_ENC_FILES = SHIPPED_FILES.filter((file) => !file.endsWith(".enc"));
const SKILL_DIRS = ENC_FILES.filter(
  (file) => basename(file) === "SKILL.md.enc"
).map((file) => dirname(file).split(sep).join("/"));

describe("encrypted decaf payload structure", () => {
  it("ships exactly 118 SKILL.md.enc envelopes and 125 .enc files with no plaintext", () => {
    expect(existsSync(CONTENT_DIR)).toBe(true);
    expect(ENC_FILES).toHaveLength(EXPECTED_ENC_FILE_COUNT);
    expect(NON_ENC_FILES).toEqual([]);
    expect(SKILL_DIRS).toHaveLength(EXPECTED_SKILL_COUNT);
    expect(new Set(SKILL_DIRS).size).toBe(EXPECTED_SKILL_COUNT);
    for (const skillDir of SKILL_DIRS) {
      expect(skillDir).not.toContain("/");
    }
  });

  it("wraps every shipped file in a with-ai AES-256-GCM / PBKDF2 envelope", () => {
    for (const file of ENC_FILES) {
      const raw = readFileSync(join(CONTENT_DIR, file), "utf8");
      const envelope = JSON.parse(raw) as Record<string, unknown>;
      expect(Object.keys(envelope).sort()).toEqual(ENVELOPE_KEYS);
      expect(envelope.v).toBe(1);
      expect(envelope.alg).toBe("AES-256-GCM");
      expect(envelope.kdf).toBe("PBKDF2-SHA256");
      expect(typeof envelope.salt).toBe("string");
      expect((envelope.salt as string).length).toBeGreaterThan(0);
      expect(typeof envelope.data).toBe("string");
      expect((envelope.data as string).length).toBeGreaterThan(0);
      expect(raw).not.toContain("\nname:");
    }
  });
});

describe("decaf payload manifest", () => {
  it("derives the pinned manifest from the shipped .enc file names", () => {
    const derivedNames = ENC_FILES.map((file) =>
      file.slice(0, -".enc".length)
    ).sort();
    expect(derivedNames).toHaveLength(EXPECTED_ENC_FILE_COUNT);
    expect(sha256Manifest(derivedNames)).toBe(EXPECTED_MANIFEST_SHA256);
  });
});

describe("decaf payload build determinism (key-gated)", () => {
  itWithKey(
    "produces identical name manifests and byte sizes across two temp builds",
    () => {
      const outA = tempOutDir("creator-decaf-build-a-");
      const outB = tempOutDir("creator-decaf-build-b-");
      try {
        const result = spawnNodeModule(
          [
            "const mod = await import(process.env.SCRIPT_URL);",
            "const a = await mod.buildDecafPayload({ outDir: process.env.OUT_A });",
            "const b = await mod.buildDecafPayload({ outDir: process.env.OUT_B });",
            "const pick = (r) => ({ skillCount: r.skillCount, encryptedFiles: r.encryptedFiles, outputFiles: r.outputFiles, bytes: r.bytes, manifestSha256: r.manifestSha256, payloadSha256: r.payloadSha256 });",
            `console.log(${JSON.stringify(EVIDENCE_PREFIX)} + JSON.stringify({ a: pick(a), b: pick(b) }));`,
          ].join("\n"),
          { OUT_A: outA, OUT_B: outB, ENCRYPTION_KEY: ENCRYPTION_KEY as string }
        );
        const evidence = extractEvidence<{ a: BuildEvidence; b: BuildEvidence }>(
          result,
          "buildDecafPayload"
        );

        expect(evidence.a.skillCount).toBe(EXPECTED_SKILL_COUNT);
        expect(evidence.b.skillCount).toBe(EXPECTED_SKILL_COUNT);
        expect(evidence.a.outputFiles).toBe(EXPECTED_ENC_FILE_COUNT);
        expect(evidence.b.outputFiles).toBe(EXPECTED_ENC_FILE_COUNT);
        expect(typeof evidence.a.encryptedFiles).toBe("number");
        expect(typeof evidence.b.encryptedFiles).toBe("number");
        expect(evidence.a.encryptedFiles).toBe(EXPECTED_ENC_FILE_COUNT);
        expect(evidence.b.encryptedFiles).toBe(EXPECTED_ENC_FILE_COUNT);
        expect(evidence.a.encryptedFiles).toBe(evidence.a.outputFiles);
        expect(evidence.b.encryptedFiles).toBe(evidence.b.outputFiles);
        expect(evidence.a.manifestSha256).toBe(EXPECTED_MANIFEST_SHA256);
        expect(evidence.b.manifestSha256).toBe(EXPECTED_MANIFEST_SHA256);
        expect(evidence.a.bytes).toBe(EXPECTED_PAYLOAD_BYTES);
        expect(evidence.b.bytes).toBe(EXPECTED_PAYLOAD_BYTES);
        expect(evidence.a.bytes).toBe(evidence.b.bytes);
        expect(evidence.a.payloadSha256).not.toBe(evidence.b.payloadSha256);
        expect(result.stdout + result.stderr).not.toContain(
          ENCRYPTION_KEY as string
        );
      } finally {
        rmSync(dirname(outA), { recursive: true, force: true });
        rmSync(dirname(outB), { recursive: true, force: true });
      }
    }
  );
});

describe("decaf payload decrypt round-trip (key-gated)", () => {
  itWithKey(
    "decrypts 118 skills whose names match the shipped .enc directories",
    () => {
      const result = spawnNodeModule(
        [
          "const mod = await import(process.env.SCRIPT_URL);",
          "const r = await mod.verifyDecafPayload();",
          `console.log(${JSON.stringify(EVIDENCE_PREFIX)} + JSON.stringify({ skillCount: r.skillCount, names: r.names }));`,
        ].join("\n"),
        { ENCRYPTION_KEY: ENCRYPTION_KEY as string }
      );
      const evidence = extractEvidence<VerifyEvidence>(
        result,
        "verifyDecafPayload"
      );

      expect(evidence.skillCount).toBe(EXPECTED_SKILL_COUNT);
      expect(evidence.names).toHaveLength(EXPECTED_SKILL_COUNT);
      expect(new Set(evidence.names).size).toBe(EXPECTED_SKILL_COUNT);
      expect(evidence.names.slice().sort()).toEqual(SKILL_DIRS.slice().sort());
      expect(result.stdout + result.stderr).not.toContain(
        ENCRYPTION_KEY as string
      );
    }
  );
});

describe("decaf payload shipped package artifact", () => {
  it("npm pack includes content/decaf/** and excludes build inputs and plaintext", () => {
    const result = spawnSync("npm", ["pack", "--dry-run", "--json"], {
      cwd: PACKAGE_ROOT,
      env: process.env,
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    expect(result.status).toBe(0);

    const packs = JSON.parse(result.stdout) as Array<{
      files: Array<{ path: string }>;
    }>;
    expect(Array.isArray(packs)).toBe(true);
    expect(packs).toHaveLength(1);
    const paths = packs[0].files.map((entry) => entry.path);

    const shippedContent = paths.filter((path) => path.startsWith("content/"));
    expect(shippedContent).toHaveLength(EXPECTED_ENC_FILE_COUNT);
    expect(
      shippedContent.filter((path) => path.startsWith("content/decaf/"))
    ).toHaveLength(EXPECTED_ENC_FILE_COUNT);
    for (const path of shippedContent) {
      expect(path.endsWith(".enc")).toBe(true);
      expect(basename(path)).not.toBe("SKILL.md");
    }

    expect(paths.some((path) => path.startsWith("tools/"))).toBe(false);
    expect(paths.some((path) => path.endsWith(".tgz"))).toBe(false);
    expect(
      paths.some((path) => path.startsWith("skills/decaf") || path === "skills/decaf")
    ).toBe(false);
    expect(
      paths.some((path) => path.includes("decaf-ts-with-ai-2.11.0.tgz"))
    ).toBe(false);
  });
});

describe("decaf build artifact integrity pin", () => {
  it("accepts the pinned SHA-256 and rejects a tampered digest", () => {
    const result = spawnNodeModule(
      [
        "const mod = await import(process.env.SCRIPT_URL);",
        "const artifact = mod.resolveArtifact(process.env.PACKAGE_ROOT);",
        "const pinned = mod.PINNED_ARTIFACT_SHA256;",
        "const accepted = mod.verifyArtifactDigest(artifact, pinned);",
        "const defaultAccepted = mod.verifyArtifactDigest(artifact);",
        "let threw = false; let message = '';",
        "try { mod.verifyArtifactDigest(artifact, '0'.repeat(64)); } catch (error) { threw = true; message = error instanceof Error ? error.message : String(error); }",
        `console.log(${JSON.stringify(EVIDENCE_PREFIX)} + JSON.stringify({ pinned, accepted, defaultAccepted, threw, message, skillCount: mod.EXPECTED_SKILL_COUNT, family: mod.DECAF_FAMILY }));`,
      ].join("\n")
    );
    const evidence = extractEvidence<IntegrityEvidence>(
      result,
      "verifyArtifactDigest"
    );

    expect(existsSync(ARTIFACT_PATH)).toBe(true);
    expect(evidence.pinned).toBe(PINNED_ARTIFACT_SHA256);
    expect(evidence.accepted).toBe(PINNED_ARTIFACT_SHA256);
    expect(evidence.defaultAccepted).toBe(PINNED_ARTIFACT_SHA256);
    expect(evidence.threw).toBe(true);
    expect(evidence.message).toContain("integrity check failed");
    expect(evidence.skillCount).toBe(EXPECTED_SKILL_COUNT);
    expect(evidence.family).toBe("decaf-ts");
  });
});

describe("decaf payload secret hygiene", () => {
  it("never echoes an invalid encryption key from the CLI", () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(18).toString("hex")}`;
    const result = spawnCli(["--verify"], {
      ENCRYPTION_KEY: sentinel,
      CRYPTO__ENCRYPTION_KEY: sentinel,
    });

    expect(result.status).not.toBeNull();
    expect(result.stdout + result.stderr).not.toContain(sentinel);
  });

  itWithKey(
    "never includes the real encryption key in evidence or logs",
    () => {
      const result = spawnNodeModule(
        [
          "const mod = await import(process.env.SCRIPT_URL);",
          "const r = await mod.verifyDecafPayload();",
          `console.log(${JSON.stringify(EVIDENCE_PREFIX)} + JSON.stringify({ skillCount: r.skillCount, names: r.names }));`,
        ].join("\n"),
        { ENCRYPTION_KEY: ENCRYPTION_KEY as string }
      );
      extractEvidence<VerifyEvidence>(result, "verifyDecafPayload");
      const haystack = `${result.stdout}\n${result.stderr}`;
      expect(haystack).not.toContain(ENCRYPTION_KEY as string);
      expect(haystack).not.toContain(
        Buffer.from(ENCRYPTION_KEY as string).toString("base64")
      );
    }
  );
});
