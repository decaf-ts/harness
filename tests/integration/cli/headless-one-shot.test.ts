import "reflect-metadata";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { runCli } from "../../../src/backend/cli";
import { resolveHarnessBootConfig } from "../../../src/backend/server/bootstrap";
import { describe, expect, vi } from "vitest";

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

function listeningServers(): net.Server[] {
  const handles: unknown[] = (process as any)._getActiveHandles?.() ?? [];
  return handles.filter(
    (handle): handle is net.Server =>
      handle instanceof net.Server && handle.listening
  );
}

// `runCli` prints the outcome object last, but in-process decaf logging from
// the persistence adapter can reach stdout around it. Extract the balanced
// outcome object instead of assuming stdout is pure JSON (a real child process
// emits only the JSON; see tests/integration/cli/subprocess-smoke.test.ts).
function extractOutcomeJson(stdout: string): string {
  const start = stdout.indexOf('{\n  "sessionId"');
  if (start < 0) {
    throw new Error(
      `CLI --json output did not contain an outcome object: ${stdout.slice(0, 300)}`
    );
  }
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < stdout.length; index += 1) {
    const char = stdout[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return stdout.slice(start, index + 1);
    }
  }
  throw new Error("Unbalanced JSON object in CLI --json output");
}

function parseOutcome(stdout: string): Record<string, any> {
  return JSON.parse(extractOutcomeJson(stdout)) as Record<string, any>;
}

describe("integration: headless `run` command (one-shot, no server)", () => {
  void itReportsOnFailure(
    "defaults to the headless profile, completes against mock, exits 0 and leaves no listener",
    async () => {
      const listen = vi.spyOn(net.Server.prototype, "listen");
      try {
        const alias = `harness-cli-headless-one-shot-${randomUUID()}`;
        const captured = await captureCli([
          "node",
          "harness",
          "run",
          "hello headless",
          "--provider",
          "mock",
          "--model",
          "mock-model",
          "--persistence",
          "ram",
          "--alias",
          alias,
          "--json",
        ]);

        expect(captured.code).toBe(0);

        const outcome = parseOutcome(captured.stdout);
        expect(outcome.finishReason).toBe("stop");
        expect(typeof outcome.text).toBe("string");
        expect(outcome.text.startsWith("Mock response:")).toBe(true);
        expect(outcome.steps).toBeGreaterThanOrEqual(1);
        expect(typeof outcome.sessionId).toBe("string");
        expect(outcome.sessionId.length).toBeGreaterThan(0);
        expect(typeof outcome.turnId).toBe("string");
        expect(outcome.turnId.length).toBeGreaterThan(0);

        // The runtime closes before `runCli` resolves: nothing should still be
        // listening, even though a full agent turn was executed.
        expect(listen).not.toHaveBeenCalled();
        expect(listeningServers()).toHaveLength(0);
      } finally {
        listen.mockRestore();
      }
    }
  );

  void itReportsOnFailure(
    "accepts explicit --profile headless without falling back to web and still exits 0",
    async () => {
      // Boot config validation must treat `headless` as a first-class profile
      // and must not downgrade an explicit value to the web default.
      const config = resolveHarnessBootConfig({
        profile: "headless",
        persistence: {
          adapter: "ram",
          alias: `harness-cli-profile-${randomUUID()}`,
        },
      });
      expect(config.profile).toBe("headless");

      const alias = `harness-cli-headless-explicit-${randomUUID()}`;
      const captured = await captureCli([
        "node",
        "harness",
        "run",
        "explicit profile",
        "--provider",
        "mock",
        "--model",
        "mock-model",
        "--persistence",
        "ram",
        "--alias",
        alias,
        "--profile",
        "headless",
        "--json",
      ]);

      expect(captured.code).toBe(0);
      const outcome = parseOutcome(captured.stdout);
      expect(outcome.finishReason).toBe("stop");
      expect(outcome.text).toBe("Mock response: explicit profile");
      expect(listeningServers()).toHaveLength(0);
    }
  );
});
