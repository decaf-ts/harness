import "reflect-metadata";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { executeRun } from "../../../src/backend/cli";
import { describe, expect, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

async function suppressStdout<T>(work: () => Promise<T>): Promise<T> {
  const originalOut = process.stdout.write;
  (process.stdout as any).write = (): boolean => true;
  try {
    return await work();
  } finally {
    (process.stdout as any).write = originalOut;
  }
}

describe("integration: headless executeRun (mock provider + RAM persistence)", () => {
  void itReportsOnFailure(
    "echoes the mock text, reports a stop finish reason and durable events without opening a port",
    async () => {
      const listen = vi.spyOn(net.Server.prototype, "listen");
      try {
        const alias = `harness-cli-headless-${randomUUID()}`;
        const outcome = await suppressStdout(() =>
          executeRun({
            prompt: "hello headless",
            provider: "mock",
            model: "mock-model",
            persistence: "ram",
            alias,
            json: true,
            stream: false,
            profile: "base",
          })
        );

        expect(outcome.text).toBe("Mock response: hello headless");
        expect(outcome.finishReason).toBe("stop");
        expect(outcome.steps).toBeGreaterThanOrEqual(1);
        expect(outcome.events).toBeGreaterThan(0);
        expect(typeof outcome.sessionId).toBe("string");
        expect(outcome.sessionId.length).toBeGreaterThan(0);
        expect(typeof outcome.turnId).toBe("string");
        expect(outcome.turnId.length).toBeGreaterThan(0);

        // executeRun is one-shot: it must boot the runtime and close it without
        // ever binding a TCP listener.
        expect(listen).not.toHaveBeenCalled();
      } finally {
        listen.mockRestore();
      }
    }
  );
});
