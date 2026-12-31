/**
 * @module harness/tests/unit/bin/patch-env-token.test
 * @summary C26: the page build never carries the server token.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_PATH = join(REPO_ROOT, "bin", "patch-env.mjs");
const TEMPLATE_PATH = join(REPO_ROOT, ".env.template");

describe("patch-env token [C26]", () => {
  it("[C26] patch-env writes an empty apiToken with HARNESS__AUTH__TOKEN and HARNESS_API_TOKEN set in the env file", () => {
    const dir = mkdtempSync(join(tmpdir(), "patch-env-token-"));
    mkdirSync(join(dir, "src", "frontend", "src", "environments"), { recursive: true });
    writeFileSync(join(dir, ".env.template"), readFileSync(TEMPLATE_PATH, "utf8"), "utf8");
    writeFileSync(
      join(dir, ".env.local"),
      "HARNESS__AUTH__TOKEN=server-token-9b1\nHARNESS_API_TOKEN=client-token-4d7\n",
      "utf8"
    );

    execFileSync(process.execPath, [SCRIPT_PATH], { cwd: dir, stdio: "pipe" });
    const output = readFileSync(
      join(dir, "src", "frontend", "src", "environments", "environment.ts"),
      "utf8"
    );

    expect(output).toContain("apiToken: ''");
    expect(output).not.toContain("server-token-9b1");
    expect(output).not.toContain("client-token-4d7");
    expect(output).not.toMatch(/apiToken: *'[^']+'/);
  });
});
