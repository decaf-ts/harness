import "reflect-metadata";
import { Readable } from "node:stream";
import { runCli } from "../../../src/backend/cli";
import { describe, it, expect } from "vitest";

interface CapturedRun<T> {
  result: T;
  stdout: string;
  stderr: string;
}

/**
 * Runs `runCli` while capturing the process output streams so Commander help
 * and usage text neither leaks into the Vitest report nor races the assertion.
 */
async function capture<T>(work: () => Promise<T>): Promise<CapturedRun<T>> {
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
    const result = await work();
    return { result, stdout: stdout.join(""), stderr: stderr.join("") };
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

describe("harness CLI runCli exit codes", () => {
  it("resolves 0 for --help", async () => {
    const { result, stdout } = await capture(() =>
      runCli(["node", "harness", "--help"])
    );

    expect(result).toBe(0);
    expect(stdout).toMatch(/Usage: harness/);
  });

  it("resolves a non-zero exit code for an unknown command", async () => {
    const { result } = await capture(() =>
      runCli(["node", "harness", "bogus"])
    );

    expect(result).not.toBe(0);
    expect(result).toBeGreaterThan(0);
  });

  it("resolves a non-zero exit code when `run` has no prompt on non-TTY stdin", async () => {
    const stdin: any = Readable.from([]);
    stdin.isTTY = false;

    const { result, stderr } = await withStdin(stdin, () =>
      capture(() => runCli(["node", "harness", "run"]))
    );

    expect(result).not.toBe(0);
    expect(result).toBeGreaterThan(0);
    expect(stderr).toContain("prompt");
  });
});
