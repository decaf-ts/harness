import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SessionEvent } from "../../../../src/shared/session/models";
import {
  TURN_INTERRUPTED_EVENT,
  TurnTrackingService,
  isInterruptedTail,
  latestTurnState,
  toSessionTurnTail,
  turnBoundaryState,
  type TurnTailEvent,
} from "../../../../src/backend/core/session/turnTracking";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function event(
  type: string,
  payload?: Record<string, any> | null
): TurnTailEvent {
  return { type, ...(payload === undefined ? {} : { payload }) };
}

function durableEvent(
  sessionId: string,
  seq: number,
  type: string,
  payload: Record<string, any> = {}
): SessionEvent {
  return new SessionEvent({
    id: `${sessionId}:${seq}`,
    sessionId,
    seq,
    type,
    payload,
    ts: 1_000 + seq,
  });
}

describe("turn tail classification (pure)", () => {
  it("classifies an empty log as none and a lone turn/start as open", () => {
    expect(latestTurnState([])).toBe("none");
    expect(latestTurnState([event("turn/start")])).toBe("open");
    expect(turnBoundaryState(event("turn/start"))).toBe("open");
  });

  it("classifies a normal turn/end as ended", () => {
    expect(
      latestTurnState([
        event("turn/start"),
        event("turn/end", { status: "completed", finishReason: "stop" }),
      ])
    ).toBe("ended");
    expect(turnBoundaryState(event("turn/end", { status: "completed" }))).toBe(
      "ended"
    );
  });

  it("treats an interrupted or disposed turn/end as interrupted", () => {
    const seals: Array<Record<string, any>> = [
      { status: "interrupted" },
      { reason: "interrupted" },
      { reason: "disposed" },
      { reason: { kind: "interrupted" } },
      { reason: { kind: "disposed" } },
      { reason: { reason: { kind: "disposed" } } },
      { interrupted: true },
    ];
    for (const payload of seals) {
      expect(
        latestTurnState([event("turn/start"), event("turn/end", payload)])
      ).toBe("interrupted");
      expect(turnBoundaryState(event("turn/end", payload))).toBe(
        "interrupted"
      );
    }
  });

  it("treats an explicit turn/interrupted event as interrupted", () => {
    expect(
      latestTurnState([
        event("turn/start"),
        event(TURN_INTERRUPTED_EVENT, { reason: "server restart" }),
      ])
    ).toBe("interrupted");
    expect(turnBoundaryState(event(TURN_INTERRUPTED_EVENT))).toBe(
      "interrupted"
    );
  });

  it("maps recoverable states through isInterruptedTail", () => {
    expect(isInterruptedTail("open")).toBe(true);
    expect(isInterruptedTail("interrupted")).toBe(true);
    expect(isInterruptedTail("none")).toBe(false);
    expect(isInterruptedTail("ended")).toBe(false);
  });

  it("keeps a sealed turn ended when a later non-boundary event arrives", () => {
    const events = [
      event("turn/start"),
      event("turn/end", { status: "completed" }),
      event("session/updated", { title: "renamed" }),
    ];
    expect(latestTurnState(events)).toBe("ended");
    expect(turnBoundaryState(event("session/updated"))).toBeUndefined();
  });

  it("projects the last seq, event type, title and interrupted flag", () => {
    const sessionId = "session-a";
    const events = [
      durableEvent(sessionId, 0, "turn/start", { turnId: "turn-a" }),
      durableEvent(sessionId, 1, "assistant/message", { text: "hi" }),
      durableEvent(sessionId, 2, "session/updated", { title: "Renamed" }),
    ];
    expect(toSessionTurnTail(sessionId, events, "Renamed")).toEqual({
      sessionId,
      state: "open",
      interrupted: true,
      lastSeq: 2,
      lastEventType: "session/updated",
      title: "Renamed",
    });
    expect(toSessionTurnTail("empty", [])).toEqual({
      sessionId: "empty",
      state: "none",
      interrupted: false,
      lastSeq: -1,
    });
  });
});

describe("turn tracking against a real RAM session log", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let tracking: TurnTrackingService;
  let alias: string;

  beforeEach(async () => {
    alias = `harness-turn-tracking-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    Adapter.setCurrent(alias);
    bus = new EventBus();
    bus.clear();
    (sessions as unknown as { bus: EventBus }).bus = bus;
    tracking = new TurnTrackingService();
    (tracking as unknown as { sessions: SessionLogService }).sessions = sessions;
  });

  afterEach(() => {
    tracking?.detach();
    bus?.clear();
    if (alias) Adapter.unregister(alias);
  });

  it("projects an unsealed turn/start tail as open and interrupted", async () => {
    const session = await sessions.createSession({
      title: "Interrupted deploy",
      model: "model-1",
    });
    await sessions.append(session.sessionId, "turn/start", {
      turnId: "turn-1",
    });

    const tail = await tracking.tail(session.sessionId);

    expect(tail.sessionId).toBe(session.sessionId);
    expect(tail.state).toBe("open");
    expect(tail.interrupted).toBe(true);
    expect(tail.lastEventType).toBe("turn/start");
    expect(tail.title).toBe("Interrupted deploy");
    expect(tail.lastSeq).toBe(0);
  });

  it("does not flip a sealed tail back to open when a later event arrives", async () => {
    const session = await sessions.createSession({ title: "Sealed" });
    await sessions.append(session.sessionId, "turn/start", {});
    await sessions.append(session.sessionId, "turn/end", {
      status: "completed",
    });

    const ended = await tracking.tail(session.sessionId);
    expect(ended.state).toBe("ended");
    expect(ended.interrupted).toBe(false);

    await sessions.append(session.sessionId, "session/updated", {
      title: "Sealed and renamed",
    });

    const stillEnded = await tracking.tail(session.sessionId);
    expect(stillEnded.state).toBe("ended");
    expect(stillEnded.interrupted).toBe(false);
    expect(stillEnded.lastEventType).toBe("session/updated");
  });

  it("projects an interrupted seal as interrupted", async () => {
    const session = await sessions.createSession({ title: "Disposed" });
    await sessions.append(session.sessionId, "turn/start", {});
    await sessions.append(session.sessionId, "turn/end", {
      reason: { kind: "disposed" },
    });

    const tail = await tracking.tail(session.sessionId);
    expect(tail.state).toBe("interrupted");
    expect(tail.interrupted).toBe(true);
  });

  it("tracks in-process turn state from live session events", async () => {
    const session = await sessions.createSession({ title: "Live" });
    const dispose = tracking.attach(bus);

    await sessions.append(session.sessionId, "turn/start", {});
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(true);

    await sessions.append(session.sessionId, "turn/end", { status: "completed" });
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(false);

    await sessions.append(session.sessionId, "turn/start", {});
    await sessions.append(session.sessionId, TURN_INTERRUPTED_EVENT, {});
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(false);

    dispose();
    await sessions.append(session.sessionId, "turn/start", {});
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(false);
  });

  it("keeps tracking for the server when a plugin that also attached is turned off", async () => {
    const session = await sessions.createSession({ title: "Shared" });
    const server = tracking.attach(bus);
    await sessions.append(session.sessionId, "turn/start", {});
    // A plugin attaches its own view of the bus, not the bus of the server.
    const plugin = tracking.attach({ register: bus.register.bind(bus) } as typeof bus);
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(true);
    plugin();
    plugin();
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(true);
    await sessions.append(session.sessionId, "turn/end", { status: "done" });
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(false);
    server();
    await sessions.append(session.sessionId, "turn/start", {});
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(false);
  });

  it("keeps a session running while another turn of the same session is still open", async () => {
    const session = await sessions.createSession({ title: "Overlapping" });
    tracking.attach(bus);

    await sessions.append(session.sessionId, "turn/start", { turnId: "turn-long" });
    await sessions.append(session.sessionId, "turn/start", { turnId: "turn-short" });
    await sessions.append(session.sessionId, "turn/end", {
      turnId: "turn-short",
      status: "done",
    });
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(true);

    await sessions.append(session.sessionId, "turn/end", {
      turnId: "turn-long",
      status: "done",
    });
    expect(tracking.isTurnInProgress(session.sessionId)).toBe(false);
  });
});
