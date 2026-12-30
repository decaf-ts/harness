import "reflect-metadata";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

const ROOT = resolve(__dirname, "../../..");
const LAUNCHER = resolve(ROOT, "bin/harness.cjs");
const BUILT_CLI = resolve(ROOT, "lib/cjs/backend/cli/bin.cjs");
const HAS_BUILT_CLI = existsSync(BUILT_CLI);

interface ProcessResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runProcess(
  args: string[],
  env: NodeJS.ProcessEnv
): Promise<ProcessResult> {
  return new Promise<ProcessResult>((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, env });
    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectRun(new Error("build-gated CLI smoke process timed out"));
    }, 150000);
    timer.unref?.();

    child.on("error", (error) => {
      clearTimeout(timer);
      rejectRun(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolveRun({ code, stdout, stderr });
    });
  });
}

// The smoke case is build-gated: when the compiled CLI is absent (fresh
// checkout before `npm run build`) it is reported as skipped, not failed.
const smokeTest = HAS_BUILT_CLI ? it : it.skip;

smokeTest(
  "build-gated smoke: node bin/harness.cjs run ... --json returns parseable JSON (skipped when lib/cjs/backend/cli/bin.cjs is absent)",
  async () => {
    const rawApiKey = `smoke-secret-${randomUUID()}`;
    const result = await runProcess(
      [
        LAUNCHER,
        "run",
        "hi",
        "--provider",
        "mock",
        "--persistence",
        "ram",
        "--json",
      ],
      { ...process.env, HARNESS__LLM__API_KEY: rawApiKey }
    );

    expect(result.code).toBe(0);

    const parsed = JSON.parse(result.stdout.trim());
    expect(typeof parsed.text).toBe("string");
    expect(parsed.text.startsWith("Mock response:")).toBe(true);
    expect(parsed.finishReason).toBe("stop");
    expect(parsed.steps).toBeGreaterThanOrEqual(1);

    // The raw key must never be echoed on the process output.
    expect(result.stdout).not.toContain(rawApiKey);
    expect(result.stderr).not.toContain(rawApiKey);
  }
);
