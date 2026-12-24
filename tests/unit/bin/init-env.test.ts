/**
 * Exercises `bin/init-env.mjs` against isolated temp projects: the script is
 * copied into a throwaway repository root and run with a non-TTY stdin, so the
 * real `.env.local` and the real template are never touched.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_SOURCE = join(REPO_ROOT, "bin", "init-env.mjs");
const TEMPLATE_PATH = join(REPO_ROOT, ".env.template");

/** Template keys: `.env.template` carries 34 entries after `HARNESS__OPEN_BROWSER` (see REPORT.md flagged decision). */
const TEMPLATE_KEYS = 34;
/** Keys the template marks for generation; the auth token ships empty on purpose. */
const SECRET_KEYS = [
  "CREATOR__WITH_AI__KEY",
  "CRYPTO__ENCRYPTION_KEY",
];

/** Generated secrets are 32 random bytes as lowercase hex. */
const SECRET_PATTERN = /^[0-9a-f]{64}$/;

/** A caller-supplied token, used to prove the script never rewrites it. */
const PROVIDED_TOKEN = "0123456789abcdef".repeat(4);

/** Build a temp repository root with the real script and template. */
function prepareProject(): string {
  const dir = mkdtempSync(join(tmpdir(), "init-env-test-"));
  mkdirSync(join(dir, "bin"), { recursive: true });
  copyFileSync(SCRIPT_SOURCE, join(dir, "bin", "init-env.mjs"));
  copyFileSync(TEMPLATE_PATH, join(dir, ".env.template"));
  return dir;
}

/** Run the copied script from the temp root with a piped (non-TTY) stdin. */
function runScript(dir: string, args: string[] = []) {
  return spawnSync(
    process.execPath,
    [join(dir, "bin", "init-env.mjs"), ...args],
    { cwd: dir, encoding: "utf8" },
  );
}

/** Parse the generated `KEY=VALUE` file into a map. */
function parseOutput(content: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of content.split("\n")) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match) values.set(match[1], match[2]);
  }
  return values;
}

/** List the `KEY=` names defined in a template text. */
function templateKeys(content: string): string[] {
  return [...content.matchAll(/^([A-Z_][A-Z0-9_]*)=/gm)].map(
    (match) => match[1],
  );
}

/**
 * Map every `KEY=` entry to the comment lines directly above it, in order.
 * Blank lines reset nothing, mirroring the script's own block accumulation.
 */
function commentBlocks(content: string): Map<string, string[]> {
  const blocks = new Map<string, string[]>();
  let pending: string[] = [];
  for (const line of content.split("\n")) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=/);
    if (match) {
      blocks.set(
        match[1],
        pending.filter((value) => value.startsWith("#")),
      );
      pending = [];
    } else if (line.startsWith("#") || line.trim() === "") {
      pending.push(line);
    }
  }
  return blocks;
}

describe("init-env.mjs", () => {
  it("writes every template key with its comments, no placeholders, and mode 600", () => {
    const dir = prepareProject();
    const template = readFileSync(join(dir, ".env.template"), "utf8");

    const result = runScript(dir);

    expect(result.status).toBe(0);
    const outputPath = join(dir, ".env.local");
    const content = readFileSync(outputPath, "utf8");
    const values = parseOutput(content);
    const expectedKeys = templateKeys(template);

    expect(values.size).toBe(TEMPLATE_KEYS);
    expect(values.size).toBe(expectedKeys.length);
    expect(expectedKeys.every((key) => values.has(key))).toBe(true);
    const templateComments = commentBlocks(template);
    const outputComments = commentBlocks(content);
    expect([...outputComments.keys()]).toEqual(expectedKeys);
    for (const key of expectedKeys) {
      expect(outputComments.get(key)).toEqual(templateComments.get(key));
    }
    expect(content).not.toContain("${");
    expect(statSync(outputPath).mode & 0o777).toBe(0o600);
  });

  it("asks nothing on a non-TTY stdin, generates the secret keys and leaves the auth token empty", () => {
    const dir = prepareProject();
    const template = readFileSync(join(dir, ".env.template"), "utf8");
    writeFileSync(
      join(dir, ".env.template"),
      template.replace(
        /^HARNESS__LLM__API_KEY=.*$/m,
        "HARNESS__LLM__API_KEY=provided-key",
      ),
      "utf8",
    );

    const result = runScript(dir, ["--defaults"]);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toMatch(/\[[^\]]*\]:/);
    expect(result.stdout).not.toContain("Do you want");
    const values = parseOutput(readFileSync(join(dir, ".env.local"), "utf8"));
    for (const key of SECRET_KEYS) {
      expect(values.get(key)).toMatch(SECRET_PATTERN);
    }
    // The token key is written (never dropped) and keeps the template default:
    // empty, which the server reads as "trust the loopback bind".
    expect(values.has("HARNESS__AUTH__TOKEN")).toBe(true);
    expect(values.get("HARNESS__AUTH__TOKEN")).toBe("");
    expect(values.get("HARNESS__LLM__API_KEY")).toBe("provided-key");
  });

  it("keeps a supplied bearer token byte-for-byte and never generates one", () => {
    const dir = prepareProject();
    const template = readFileSync(join(dir, ".env.template"), "utf8");
    writeFileSync(
      join(dir, ".env.template"),
      template.replace(
        /^HARNESS__AUTH__TOKEN=.*$/m,
        `HARNESS__AUTH__TOKEN=${PROVIDED_TOKEN}`,
      ),
      "utf8",
    );

    const result = runScript(dir, ["--defaults"]);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("Generated HARNESS__AUTH__TOKEN");
    const values = parseOutput(readFileSync(join(dir, ".env.local"), "utf8"));
    expect(values.get("HARNESS__AUTH__TOKEN")).toBe(PROVIDED_TOKEN);
    expect(values.get("HARNESS__AUTH__TOKEN")).toMatch(SECRET_PATTERN);
    for (const key of SECRET_KEYS) {
      expect(values.get(key)).toMatch(SECRET_PATTERN);
      expect(values.get(key)).not.toBe(PROVIDED_TOKEN);
    }
  });

  it("writes the defaults without --defaults when stdin is not a TTY", () => {
    const dir = prepareProject();

    const result = runScript(dir);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toMatch(/\[[^\]]*\]:/);
    const values = parseOutput(readFileSync(join(dir, ".env.local"), "utf8"));
    expect(values.get("APP_NAME")).toBe("Decaf Harness");
    expect(values.get("HARNESS__PORT")).toBe("3080");
  });

  it("refuses to overwrite an existing target on a non-TTY and leaves it byte-identical", () => {
    const dir = prepareProject();
    const outputPath = join(dir, ".env.local");
    const sentinel = Buffer.from("sentinel: do not touch\n", "utf8");
    writeFileSync(outputPath, sentinel);

    const result = runScript(dir);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("already exists");
    expect(result.stderr).toContain("--force");
    expect(readFileSync(outputPath).equals(sentinel)).toBe(true);
  });

  it("overwrites an existing target with --force", () => {
    const dir = prepareProject();
    const outputPath = join(dir, ".env.local");
    writeFileSync(outputPath, "sentinel\n", "utf8");

    const result = runScript(dir, ["--force"]);

    expect(result.status).toBe(0);
    const content = readFileSync(outputPath, "utf8");
    expect(content).not.toContain("sentinel");
    expect(parseOutput(content).size).toBe(TEMPLATE_KEYS);
  });

  it("creates a missing target on a non-TTY stdin", () => {
    const dir = prepareProject();
    const outputPath = join(dir, ".env.local");

    const result = runScript(dir);

    expect(result.status).toBe(0);
    expect(readFileSync(outputPath, "utf8")).toContain("HARNESS__PORT=3080");
  });
});
