import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { cliServices, executeRun, withCliRuntime } from "../../../src/backend/cli";
import type { SessionEvent } from "../../../src/shared/session/models";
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

function userText(event: SessionEvent): string | undefined {
  const payload = event.payload as Record<string, any> | undefined;
  if (!payload) return undefined;
  if (typeof payload.content === "string") return payload.content;
  if (payload.message && typeof payload.message.content === "string") {
    return payload.message.content;
  }
  return undefined;
}

describe("integration: harness CLI session resume (RAM persistence)", () => {
  void itReportsOnFailure(
    "resumes a known session and appends the second turn to the same log",
    async () => {
      const alias = `harness-cli-resume-${randomUUID()}`;
      const base = {
        provider: "mock",
        model: "mock-model",
        persistence: "ram" as const,
        alias,
        json: true,
        stream: false,
        profile: "base",
      };

      const first = await suppressStdout(() =>
        executeRun({ ...base, prompt: "first turn" })
      );
      const second = await suppressStdout(() =>
        executeRun({
          ...base,
          prompt: "second turn",
          sessionId: first.sessionId,
          createSession: false,
        })
      );

      expect(second.sessionId).toBe(first.sessionId);
      expect(second.turnId).not.toBe(first.turnId);

      const inspected = await withCliRuntime(
        { persistence: "ram", alias, profile: "base" },
        async () => {
          const { sessions } = cliServices();
          return {
            history: await sessions.history(first.sessionId),
            sessions: await sessions.listSessions(),
          };
        }
      );

      const userMessages = inspected.history
        .filter((event) => event.type === "user/message")
        .map((event) => userText(event));

      expect(userMessages).toEqual(
        expect.arrayContaining(["first turn", "second turn"])
      );

      // Exactly one durable session exists for this issue/alias, and resuming
      // appended to it rather than creating a second record.
      const matching = inspected.sessions.filter(
        (entry) => entry.sessionId === first.sessionId
      );
      expect(matching).toHaveLength(1);
      expect(inspected.sessions).toHaveLength(1);
    }
  );
});
