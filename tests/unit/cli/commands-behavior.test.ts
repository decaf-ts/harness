import "reflect-metadata";
import { configSnapshot, runCli } from "../../../src/backend/cli";
import { describe, it, expect, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

interface CapturedCli {
  code: number;
  stdout: string;
  stderr: string;
}

async function captureCli(argv: string[]): Promise<CapturedCli> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const originalOut = process.stdout.write;
  const originalErr = process.stderr.write;

  (process.stdout as any).write = (chunk: any): boolean => {
    stdout.push(String(chunk));
    return true;
  };
  (process.stderr as any).write = (chunk: any): boolean => {
    stderr.push(String(chunk));
    return true;
  };

  try {
    const code = await runCli(argv);
    return { code, stdout: stdout.join(""), stderr: stderr.join("") };
  } finally {
    (process.stdout as any).write = originalOut;
    (process.stderr as any).write = originalErr;
  }
}

describe("harness CLI command behaviour (unit, RAM persistence)", () => {
  it("plugin list exits 0 and prints the plugin table", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "plugin",
      "list",
      "--persistence",
      "ram",
    ]);
    expect(code).toBe(0);
    expect(stdout).toContain("PLUGIN");
  });

  it("model list exits 0 and includes the mock provider", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "model",
      "list",
      "--persistence",
      "ram",
    ]);
    expect(code).toBe(0);
    expect(stdout).toContain("PROVIDER");
    expect(stdout).toContain("mock");
  });

  it("skills list exits 0 and prints a catalog result", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "skills",
      "list",
      "--persistence",
      "ram",
    ]);
    expect(code).toBe(0);
    expect(stdout.trim().length).toBeGreaterThan(0);
  });

  it("session list exits 0 and prints a result", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "session",
      "list",
      "--persistence",
      "ram",
    ]);
    expect(code).toBe(0);
    expect(stdout.trim().length).toBeGreaterThan(0);
  });

  it("config show exits 0 and prints the redacted configuration JSON", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "config",
      "show",
    ]);
    expect(code).toBe(0);
    const parsed = JSON.parse(stdout);
    expect(parsed).toHaveProperty("harness.llm.provider");
    expect(parsed).toHaveProperty("persistence.adapter");
  });

  it("config get exits 0 and resolves a dotted path", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "config",
      "get",
      "harness.llm.provider",
    ]);
    expect(code).toBe(0);
    expect(stdout.trim()).toBe(String(configSnapshot().harness.llm.provider));
  });
});
