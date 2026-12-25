import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { SessionEvent } from "../../../../src/shared/session/models";

describe("the session history cache", () => {
  let sessions: SessionLogService;
  let alias: string;

  beforeEach(async () => {
    alias = `harness-history-cache-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
  });

  afterEach(() => {
    if (alias) Adapter.unregister(alias);
  });

  it("does not duplicate an event appended while a stale history read is in flight", async () => {
    const { sessionId } = await sessions.createSession({ title: "cache", model: "mock" });
    await sessions.append(sessionId, "trace/first", { n: 1 });
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0]);

    const internals = sessions as unknown as {
      freshEvents: (...args: unknown[]) => Promise<SessionEvent[] | null>;
    };
    const original = internals.freshEvents;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let appended: SessionEvent | undefined;
    internals.freshEvents = async () => {
      entered();
      await gate;
      return appended ? [appended] : [];
    };
    try {
      const stale = sessions.history(sessionId);
      await started;
      appended = await sessions.append(sessionId, "trace/second", { n: 2 });
      release();
      expect((await stale).map((event) => event.seq)).toEqual([0, 1]);
    } finally {
      internals.freshEvents = original;
    }
    expect((await sessions.history(sessionId)).map((event) => event.seq)).toEqual([0, 1]);
  });
});
