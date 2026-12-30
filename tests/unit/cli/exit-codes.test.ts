import "reflect-metadata";
import { Readable } from "node:stream";
import { runCli } from "../../../src/backend/cli";
import { describe, it, expect, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

interface CapturedCli {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs `runCli` while capturing both process streams so Commander help,
 * version output, usage errors and decaf logging never leak into the Vitest
 * report and cannot race the assertions.
 */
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

function withStdin<T>(stream: any, work: () => Promise<T>): Promise<T> {
  const descriptor = Object.getOwnPropertyDescriptor(process, "stdin");
  Object.defineProperty(process, "stdin", {
    configurable: true,
    enumerable: true,
    value: stream,
  });
  return work().finally(() => {
    if (descriptor) {
      Object.defineProperty(process, "stdin", descriptor);
    }
  });
}

describe("harness CLI exit codes (unit)", () => {
  it("exits 0 for --help and prints usage", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "--help",
    ]);
    expect(code).toBe(0);
    expect(stdout).toMatch(/Usage: harness/);
  });

  it("exits 0 for --version and prints a semantic version", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "--version",
    ]);
    expect(code).toBe(0);
    expect(stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("exits non-zero for an unknown top-level command", async () => {
    const { code } = await captureCli(["node", "harness", "bogus"]);
    expect(code).toBeGreaterThan(0);
  });

  it("exits non-zero for a bad --persistence adapter on run and serve", async () => {
    const run = await captureCli([
      "node",
      "harness",
      "run",
      "hi",
      "--persistence",
      "bogus",
    ]);
    expect(run.code).toBeGreaterThan(0);

    const serve = await captureCli([
      "node",
      "harness",
      "serve",
      "--persistence",
      "bogus",
    ]);
    expect(serve.code).toBeGreaterThan(0);
  });

  it("exits non-zero for a non-numeric --port on serve", async () => {
    const { code, stderr } = await captureCli([
      "node",
      "harness",
      "serve",
      "--port",
      "not-a-port",
    ]);
    expect(code).toBeGreaterThan(0);
    expect(stderr.toLowerCase()).toContain("port");
  });

  it("exits non-zero for an unknown config get path", async () => {
    const { code, stderr } = await captureCli([
      "node",
      "harness",
      "config",
      "get",
      "harness.llm.nope",
    ]);
    expect(code).toBeGreaterThan(0);
    expect(stderr).toContain("Unknown configuration path");
  });

  it("exits non-zero when run has no prompt on non-TTY stdin", async () => {
    const stdin: any = Readable.from([]);
    stdin.isTTY = false;

    const { code, stderr } = await withStdin(stdin, () =>
      captureCli(["node", "harness", "run"])
    );
    expect(code).toBeGreaterThan(0);
    expect(stderr).toContain("prompt");
  });

  it("exits 0 for a successful mock run with --json", async () => {
    const { code, stdout } = await captureCli([
      "node",
      "harness",
      "run",
      "exit code probe",
      "--provider",
      "mock",
      "--persistence",
      "ram",
      "--json",
    ]);
    expect(code).toBe(0);
    expect(stdout).toContain("finishReason");
  });
});
