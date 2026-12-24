import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

// These must be assigned before the CLI (and therefore the immutable server
// environment) module is first evaluated, so the test proves the environment
// path mapping AND the redaction behaviour together.
const RAW_API_KEY = "supersecret";
const RAW_AUTH_TOKEN = "tok-123";
process.env.HARNESS__LLM__API_KEY = RAW_API_KEY;
process.env.HARNESS__AUTH__TOKEN = RAW_AUTH_TOKEN;

type CliModule = typeof import("../../../src/backend/cli");
let cli: CliModule;

beforeAll(async () => {
  // Dynamic import is deliberate: a top-level static import would run before
  // the environment assignments above and cache the default environment.
  cli = await import("../../../src/backend/cli");
});

afterAll(() => {
  delete process.env.HARNESS__LLM__API_KEY;
  delete process.env.HARNESS__AUTH__TOKEN;
});

async function captureStdout(work: () => Promise<number>): Promise<{
  code: number;
  stdout: string;
}> {
  const stdout: string[] = [];
  const originalOut = process.stdout.write;
  (process.stdout as any).write = (chunk: any): boolean => {
    stdout.push(String(chunk));
    return true;
  };
  try {
    const code = await work();
    return { code, stdout: stdout.join("") };
  } finally {
    (process.stdout as any).write = originalOut;
  }
}

describe("harness CLI config redaction", () => {
  it("redacts secret-shaped values and never serializes the raw secrets", () => {
    const snapshot = cli.configSnapshot();

    expect(snapshot.harness.llm.apiKey).toBe("***redacted***");
    expect(snapshot.harness.auth.token).toBe("***redacted***");

    const serialized = JSON.stringify(snapshot);
    expect(serialized).toContain("***redacted***");
    expect(serialized).not.toContain(RAW_API_KEY);
    expect(serialized).not.toContain(RAW_AUTH_TOKEN);
  });

  it("config get traverses a dotted path and prints the resolved value", async () => {
    const { code, stdout } = await captureStdout(() =>
      cli.runCli(["node", "harness", "config", "get", "harness.llm.provider"])
    );

    expect(code).toBe(0);
    expect(stdout.trim()).toBe(
      String(cli.configSnapshot().harness.llm.provider)
    );
  });

  it("config get on a secret path prints only the redaction marker", async () => {
    const { code, stdout } = await captureStdout(() =>
      cli.runCli(["node", "harness", "config", "get", "harness.llm.apiKey"])
    );

    expect(code).toBe(0);
    expect(stdout.trim()).toBe("***redacted***");
    expect(stdout).not.toContain(RAW_API_KEY);
  });
});
