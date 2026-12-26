/**
 * @module harness/tests/unit/server/notices-stream.test
 * @summary Unit coverage for the notice vocabulary map and the bridge's notice
 * stream: one frame per mapped event, nothing for other events, and the
 * subscription released when the client leaves.
 */
import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { EventBus, SESSION_CHANGE_CHANNEL, SESSION_EVENT_CHANNEL } from "../../../src/backend/core/events/EventBus";
import { SESSION_LIVE_CHANNEL, nextLiveRevision, notifySessionLive, type SessionLiveState } from "../../../src/backend/core/session/liveState";
import { SESSION_TITLE_EVENT } from "../../../src/backend/core/session/titles";
import {
  GOAL_ACTIVATION_EVENT,
  GOAL_CHANGE_EVENT,
} from "../../../src/backend/core/goal/types";
import { PLUGIN_CATALOG_CHANNEL } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { WORKSPACE_REGISTRY_CHANNEL } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import {
  noticeOf,
  sessionChangeNotice,
  sessionEventNotice,
  sessionLiveNotice,
  toNoticeMessageEvent,
} from "../../../src/backend/server/events/notices";
import { SseBridgeService } from "../../../src/backend/server/events/sse";
import { NOTICE_SSE_EVENT, type HarnessNotice } from "../../../src/shared/notices";

const session = (type: string, status?: string) => ({
  id: `s:1`,
  sessionId: "s",
  seq: 1,
  type,
  payload: status ? { status } : {},
  ts: 1,
});

describe("noticeOf: the notice vocabulary map", () => {
  it("maps the plugin catalogue channel to the plugins notice", () => {
    expect(noticeOf(PLUGIN_CATALOG_CHANNEL, { rev: 2 })).toEqual({ type: "plugins" });
  });

  it("maps the session row changes", () => {
    expect(noticeOf(SESSION_CHANGE_CHANNEL, { type: "created", sessionId: "a" })).toEqual({
      type: "session-created",
      sessionId: "a",
    });
    expect(noticeOf(SESSION_CHANGE_CHANNEL, { type: "restored", sessionId: "a" })).toEqual({
      type: "session-created",
      sessionId: "a",
    });
    expect(noticeOf(SESSION_CHANGE_CHANNEL, { type: "removed", sessionId: "a" })).toEqual({
      type: "session-removed",
      sessionId: "a",
    });
    expect(
      noticeOf(SESSION_CHANGE_CHANNEL, { type: "updated", sessionId: "a", titleChanged: true })
    ).toEqual({ type: "session-title", sessionId: "a" });
    expect(noticeOf(SESSION_CHANGE_CHANNEL, { type: "updated", sessionId: "a" })).toBeUndefined();
  });

  it("copies the row scope onto created and renamed notices", () => {
    expect(
      noticeOf(SESSION_CHANGE_CHANNEL, {
        type: "created",
        sessionId: "child",
        workspaceId: "ws-1",
        parentSessionId: "parent",
        origin: "fork",
      })
    ).toEqual({
      type: "session-created",
      sessionId: "child",
      workspaceId: "ws-1",
      parentSessionId: "parent",
      origin: "fork",
    });
    expect(
      noticeOf(SESSION_CHANGE_CHANNEL, {
        type: "updated",
        sessionId: "child",
        titleChanged: true,
        workspaceId: "ws-1",
        origin: "subagent",
      })
    ).toEqual({
      type: "session-title",
      sessionId: "child",
      workspaceId: "ws-1",
      origin: "subagent",
    });
  });

  it("maps a removed workspace, and ignores the other workspace frames", () => {
    expect(noticeOf(WORKSPACE_REGISTRY_CHANNEL, { type: "remove", workspaceId: "ws-1" })).toEqual({
      type: "workspace-removed",
      workspaceId: "ws-1",
    });
    expect(noticeOf(WORKSPACE_REGISTRY_CHANNEL, { type: "upsert", workspace: { workspaceId: "ws-1" } })).toBeUndefined();
    expect(noticeOf(WORKSPACE_REGISTRY_CHANNEL, { type: "remove" })).toBeUndefined();
  });

  it("maps the title event, and nothing else of the log: what a session does is read, not mapped", () => {
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("turn/start"))).toBeUndefined();
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("turn/end", "done"))).toBeUndefined();
    expect(noticeOf(SESSION_EVENT_CHANNEL, session(SESSION_TITLE_EVENT))).toEqual({
      type: "session-title",
      sessionId: "s",
    });
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("assistant/message"))).toBeUndefined();
    expect(noticeOf("other/channel", {})).toBeUndefined();
    expect(sessionEventNotice(undefined as never)).toBeUndefined();
    expect(sessionChangeNotice(undefined as never)).toBeUndefined();
  });

  it("maps a durable goal change and an activation change to one notice with only the session id", () => {
    expect(
      noticeOf(SESSION_EVENT_CHANNEL, {
        ...session(GOAL_CHANGE_EVENT),
        payload: { operation: "edit", objective: "private objective" },
      })
    ).toEqual({ type: "session-goal", sessionId: "s" });
    expect(
      noticeOf(GOAL_ACTIVATION_EVENT, {
        sessionId: "s",
        activation: "disarmed",
        objective: "private objective",
      })
    ).toEqual({ type: "session-goal", sessionId: "s" });
    expect(noticeOf(GOAL_ACTIVATION_EVENT, { activation: "armed" })).toBeUndefined();
    expect(noticeOf(GOAL_ACTIVATION_EVENT, undefined)).toBeUndefined();
  });

  it("carries the whole live state with its order, and only that", () => {
    const state = { sessionId: "s", running: true, waiting: false, rev: 7, title: "private" };
    expect(sessionLiveNotice(state)).toEqual({
      type: "session-live",
      sessionId: "s",
      running: true,
      waiting: false,
      rev: 7,
    });
  });

  it("numbers every reading higher than the one before, also over a restart", () => {
    const first = nextLiveRevision();
    const second = nextLiveRevision();
    expect(second).toBeGreaterThan(first);
    expect(first).toBeGreaterThan((Date.now() - 60_000) * 1_000);
    expect(Number.isSafeInteger(second)).toBe(true);
  });

  it("serializes a notice as one notice SSE message without the data behind it", () => {
    const frame = toNoticeMessageEvent({ type: "session-title", sessionId: "s" }, 3);
    expect(frame).toEqual({
      id: "session-title:s:3",
      type: NOTICE_SSE_EVENT,
      data: { type: "session-title", sessionId: "s" },
    });
  });
});

describe("SseBridgeService.noticeStream", () => {
  function bridgeWithBus() {
    const bus = new EventBus();
    const bridge = new SseBridgeService();
    const states = new Map<string, SessionLiveState>();
    const liveState = async (sessionId: string): Promise<SessionLiveState> => {
      const state = states.get(sessionId);
      if (!state) throw new Error("unknown session");
      return state;
    };
    Object.assign(bridge, { bus, workspaces: { liveState } });
    const dispose = bridge.enable();
    return { bus, bridge, dispose, states };
  }

  it("emits one notice per mapped event and ignores the others", async () => {
    const { bus, bridge, dispose } = bridgeWithBus();
    const notices: HarnessNotice[] = [];
    const subscription = bridge.noticeStream().subscribe((frame) => notices.push(frame.data as HarnessNotice));
    await bus.dispatch(PLUGIN_CATALOG_CHANNEL, { rev: 1 });
    await bus.dispatch(SESSION_EVENT_CHANNEL, session("assistant/message"));
    await bus.dispatch(SESSION_CHANGE_CHANNEL, { type: "created", sessionId: "s" });
    await bus.dispatch(SESSION_EVENT_CHANNEL, session(SESSION_TITLE_EVENT));
    await bus.dispatch(SESSION_EVENT_CHANNEL, session(GOAL_CHANGE_EVENT));
    await bus.dispatch(GOAL_ACTIVATION_EVENT, { sessionId: "s", activation: "disarmed" });
    await bus.dispatch(WORKSPACE_REGISTRY_CHANNEL, { type: "remove", workspaceId: "ws-1" });
    expect(notices).toEqual([
      { type: "plugins" },
      { type: "session-created", sessionId: "s" },
      { type: "session-title", sessionId: "s" },
      { type: "session-goal", sessionId: "s" },
      { type: "session-goal", sessionId: "s" },
      { type: "workspace-removed", workspaceId: "ws-1" },
    ]);
    subscription.unsubscribe();
    dispose();
  });

  it("reads the state of a session after each change, and goes on after a reading that failed", async () => {
    const { bus, bridge, dispose, states } = bridgeWithBus();
    const notices: HarnessNotice[] = [];
    const subscription = bridge.noticeStream().subscribe((frame) => notices.push(frame.data as HarnessNotice));
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
    notifySessionLive(bus, "missing");
    await settle();
    states.set("s", { sessionId: "s", running: true, waiting: true, rev: 1 });
    notifySessionLive(bus, "s");
    await settle();
    states.set("s", { sessionId: "s", running: false, waiting: false, rev: 2 });
    notifySessionLive(bus, "s");
    await settle();
    expect(notices).toEqual([
      { type: "session-live", sessionId: "s", running: true, waiting: true, rev: 1 },
      { type: "session-live", sessionId: "s", running: false, waiting: false, rev: 2 },
    ]);
    subscription.unsubscribe();
    dispose();
  });

  it("releases the subscription when the client leaves", async () => {
    const { bus, bridge, dispose } = bridgeWithBus();
    const notices: HarnessNotice[] = [];
    const subscription = bridge.noticeStream().subscribe((frame) => notices.push(frame.data as HarnessNotice));
    expect(bus.observerCount(SESSION_CHANGE_CHANNEL)).toBeGreaterThan(0);
    expect(bus.observerCount(SESSION_EVENT_CHANNEL)).toBeGreaterThan(0);
    expect(bus.observerCount(SESSION_LIVE_CHANNEL)).toBeGreaterThan(0);
    expect(bus.observerCount(GOAL_ACTIVATION_EVENT)).toBeGreaterThan(0);
    expect(bus.observerCount(WORKSPACE_REGISTRY_CHANNEL)).toBeGreaterThan(0);
    subscription.unsubscribe();
    expect(bus.observerCount(SESSION_LIVE_CHANNEL)).toBe(0);
    expect(bus.observerCount(SESSION_CHANGE_CHANNEL)).toBe(0);
    expect(bus.observerCount(SESSION_EVENT_CHANNEL)).toBe(0);
    expect(bus.observerCount(GOAL_ACTIVATION_EVENT)).toBe(0);
    expect(bus.observerCount(WORKSPACE_REGISTRY_CHANNEL)).toBe(0);
    await bus.dispatch(SESSION_CHANGE_CHANNEL, { type: "created", sessionId: "s" });
    expect(notices).toEqual([]);
    dispose();
  });

  it("refuses when the bridge is disabled", () => {
    const bridge = new SseBridgeService();
    (bridge as unknown as { bus: EventBus }).bus = new EventBus();
    expect(() => bridge.noticeStream()).toThrow(/disabled/);
  });
});
