import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { buildRequestHeaderPayload } from "../../../../src/backend/core/agent/requestSnapshot";
import { EventBus, SESSION_EVENT_CHANNEL } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { liveFrame } from "../../../../src/backend/server/events/frames";
import {
  PROVIDER_REPLAY_FIELD,
  withoutProviderReplay,
} from "../../../../src/shared/session/models";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const replay = { providerId: "p", format: "f", model: "m", parts: [{ secret: "SIGNED-BLOB" }] };
const assistant = { id: "a1", role: "assistant" as const, content: "hello", providerReplay: replay };
const carries = (value: unknown): boolean => JSON.stringify(value).includes("SIGNED-BLOB");

describe("signed reasoning stays inside the harness", () => {
  const alias = `provider-replay-${randomUUID()}`;
  let sessions: SessionLogService;
  const published: unknown[] = [];

  beforeAll(async () => {
    new EventBus().clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    new EventBus().register(SESSION_EVENT_CHANNEL, "serial", (event: unknown) => {
      published.push(event);
    });
  });

  afterAll(() => Adapter.unregister(alias));

  it("removes the field from a value without changing the value", () => {
    const payload = { message: assistant };
    expect(PROVIDER_REPLAY_FIELD in withoutProviderReplay(payload).message).toBe(false);
    expect(payload.message.providerReplay).toBe(replay);
    const plain = { message: { id: "x" }, list: [1] };
    expect(withoutProviderReplay(plain)).toBe(plain);
  });

  it("keeps it for the model history and a fork, and takes it out of what goes out", async () => {
    const { sessionId } = await sessions.createSession({});
    await sessions.append(sessionId, "user/message", { id: "u1", role: "user", content: "hi" });
    const appended = await sessions.append(sessionId, "assistant/message", { message: assistant });

    expect(carries(appended)).toBe(false);
    expect(carries(published)).toBe(false);
    expect(carries(await sessions.history(sessionId))).toBe(false);
    const derived = await sessions.deriveMessages(sessionId);
    expect(derived[1].providerReplay).toEqual(replay);

    const fork = await sessions.forkSession({ sourceSessionId: sessionId, boundarySeq: appended.seq });
    expect((await sessions.deriveMessages(fork.childSessionId))[1].providerReplay).toEqual(replay);
    expect(carries(await sessions.history(fork.childSessionId))).toBe(false);
  });

  it("is in neither the live frames of a request nor its stored header", () => {
    const request = { messages: [assistant] };
    expect(carries(liveFrame("agent/request", request).data)).toBe(false);
    const header = buildRequestHeaderPayload({
      turnId: "t",
      step: 0,
      stepId: "t:0",
      agentId: "g",
      sessionId: "s",
      provider: "p",
      model: "m",
      request,
    } as never);
    expect(carries(header)).toBe(false);
  });
});
