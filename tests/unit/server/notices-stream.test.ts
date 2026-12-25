/**
 * @module harness/tests/unit/server/notices-stream.test
 * @summary Unit coverage for the notice vocabulary map and the bridge's notice
 * stream: one frame per mapped event, nothing for other events, and the
 * subscription released when the client leaves.
 */
import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { EventBus, SESSION_CHANGE_CHANNEL, SESSION_EVENT_CHANNEL } from "../../../src/backend/core/events/EventBus";
import { INTERACTION_LIVE_CHANNEL } from "../../../src/backend/core/events/interaction-events";
import { SESSION_TITLE_EVENT } from "../../../src/backend/core/session/titles";
import { PLUGIN_CATALOG_CHANNEL } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import {
  APPROVAL_REQUESTED_CHANNEL,
  APPROVAL_RESOLVED_CHANNEL,
} from "../../../src/backend/core/tools/ApprovalBrokerService";
import {
  approvalNotice,
  interactionNotice,
  noticeOf,
  sessionChangeNotice,
  sessionEventNotice,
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

  it("maps tool approvals from the broker to waiting and resolved", () => {
    expect(
      noticeOf(APPROVAL_REQUESTED_CHANNEL, {
        id: "approval-1",
        request: { id: "approval-1", sessionId: "s" },
      })
    ).toEqual({ type: "session-waiting", sessionId: "s", state: "waiting" });
    expect(
      noticeOf(APPROVAL_RESOLVED_CHANNEL, {
        id: "approval-1",
        request: { id: "approval-1", sessionId: "s" },
        decision: { approved: true },
      })
    ).toEqual({ type: "session-waiting", sessionId: "s", state: "resolved" });
    expect(
      approvalNotice(APPROVAL_REQUESTED_CHANNEL, { id: "approval-2", request: {} })
    ).toBeUndefined();
  });

  it("maps the turn boundaries and the title event, and nothing else", () => {
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("turn/start"))).toEqual({
      type: "session-turn",
      sessionId: "s",
      state: "running",
    });
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("turn/end", "done"))).toEqual({
      type: "session-turn",
      sessionId: "s",
      state: "ended",
    });
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("turn/end", "cancelled"))).toEqual({
      type: "session-turn",
      sessionId: "s",
      state: "cancelled",
    });
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("turn/end", "failed"))).toEqual({
      type: "session-turn",
      sessionId: "s",
      state: "failed",
    });
    expect(noticeOf(SESSION_EVENT_CHANNEL, session(SESSION_TITLE_EVENT))).toEqual({
      type: "session-title",
      sessionId: "s",
    });
    expect(noticeOf(SESSION_EVENT_CHANNEL, session("assistant/message"))).toBeUndefined();
    expect(noticeOf("other/channel", {})).toBeUndefined();
    expect(sessionEventNotice(undefined as never)).toBeUndefined();
    expect(sessionChangeNotice(undefined as never)).toBeUndefined();
  });

  it("maps pending interactions to waiting and settled ones to resolved", () => {
    expect(
      noticeOf(INTERACTION_LIVE_CHANNEL, {
        type: "interaction/question",
        sessionId: "s",
        interaction: { id: "i", kind: "question", status: "pending" },
      })
    ).toEqual({ type: "session-waiting", sessionId: "s", state: "waiting" });
    expect(interactionNotice({
      type: "interaction/approval",
      sessionId: "s",
      interaction: { id: "i", kind: "approval", status: "pending" },
    } as never)).toEqual({ type: "session-waiting", sessionId: "s", state: "waiting" });
    expect(interactionNotice({
      type: "interaction/answer",
      sessionId: "s",
      interaction: { id: "i", kind: "question", status: "answered" },
    } as never)).toEqual({ type: "session-waiting", sessionId: "s", state: "resolved" });
    expect(interactionNotice({
      type: "interaction/cancelled",
      sessionId: "s",
      interaction: { id: "i", kind: "approval", status: "cancelled" },
    } as never)).toEqual({ type: "session-waiting", sessionId: "s", state: "resolved" });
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
    (bridge as unknown as { bus: EventBus }).bus = bus;
    const dispose = bridge.enable();
    return { bus, bridge, dispose };
  }

  it("emits one notice per mapped event and ignores the others", async () => {
    const { bus, bridge, dispose } = bridgeWithBus();
    const notices: HarnessNotice[] = [];
    const subscription = bridge.noticeStream().subscribe((frame) => notices.push(frame.data as HarnessNotice));
    await bus.dispatch(PLUGIN_CATALOG_CHANNEL, { rev: 1 });
    await bus.dispatch(SESSION_EVENT_CHANNEL, session("assistant/message"));
    await bus.dispatch(SESSION_CHANGE_CHANNEL, { type: "created", sessionId: "s" });
    await bus.dispatch(SESSION_EVENT_CHANNEL, session("turn/start"));
    expect(notices).toEqual([
      { type: "plugins" },
      { type: "session-created", sessionId: "s" },
      { type: "session-turn", sessionId: "s", state: "running" },
    ]);
    subscription.unsubscribe();
    dispose();
  });

  it("emits waiting notices for approval broker requests and decisions", async () => {
    const { bus, bridge, dispose } = bridgeWithBus();
    const notices: HarnessNotice[] = [];
    const subscription = bridge.noticeStream().subscribe((frame) => notices.push(frame.data as HarnessNotice));
    await bus.dispatch(APPROVAL_REQUESTED_CHANNEL, {
      id: "approval-1",
      request: { id: "approval-1", sessionId: "s" },
    });
    await bus.dispatch(APPROVAL_RESOLVED_CHANNEL, {
      id: "approval-1",
      request: { id: "approval-1", sessionId: "s" },
    });
    expect(notices).toEqual([
      { type: "session-waiting", sessionId: "s", state: "waiting" },
      { type: "session-waiting", sessionId: "s", state: "resolved" },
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
    subscription.unsubscribe();
    expect(bus.observerCount(SESSION_CHANGE_CHANNEL)).toBe(0);
    expect(bus.observerCount(SESSION_EVENT_CHANNEL)).toBe(0);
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
