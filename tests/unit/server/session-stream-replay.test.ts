import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { MessageEvent } from "@nestjs/common";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SseBridgeService } from "../../../src/backend/server/events/sse";
import {
  installReporter,
  newReport,
  sleep,
  submitReport,
  waitFor,
} from "../core/tools/support";
import { describe, beforeEach, afterEach, vi } from "vitest";

vi.setConfig({ testTimeout: 20000, hookTimeout: 20000 });

describe("SAA-2649 unit: session event stream replay and dedupe", () => {
  const reporter = installReporter("unit-server-saa-2649-stream-replay");
  let bus: EventBus;
  let sessions: SessionLogService;
  let bridge: SseBridgeService;
  let disable: () => void;
  let alias: string;

  beforeEach(async () => {
    alias = `saa-2649-replay-${randomUUID()}`;
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    (sessions as any).bus = bus;
    await sessions.initialize({ adapter: "ram", alias });
    bridge = new SseBridgeService();
    (bridge as any).bus = bus;
    (bridge as any).sessions = sessions;
    (bridge as any).frames$ = undefined;
    disable = bridge.enable();
  });

  afterEach(() => {
    disable?.();
    bus?.clear();
    try {
      Adapter.unregister(alias);
    } catch {
      return;
    }
  });

  function durableIds(frames: MessageEvent[], sessionId: string): string[] {
    return frames
      .filter(
        (frame) =>
          frame.type === SESSION_EVENT_CHANNEL &&
          typeof frame.id === "string" &&
          frame.id.startsWith(`${sessionId}:`)
      )
      .map((frame) => frame.id as string);
  }

  void itReportsOnFailure(
    "STEP-1 - a reconnect after a cursor replays only later durable events once and drops live frames at or below the tail",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "reconnect" });
      const sessionId = session.sessionId;
      const e0 = await sessions.append(sessionId, "user/message", { content: "0" });
      const e1 = await sessions.append(sessionId, "assistant/message", {
        content: "1",
      });
      const e2 = await sessions.append(sessionId, "user/message", { content: "2" });

      const frames: MessageEvent[] = [];
      const subscription = bridge
        .sessionStream(sessionId, e1.seq)
        .subscribe({ next: (frame) => frames.push(frame) });

      try {
        await waitFor(
          async () => durableIds(frames, sessionId),
          (ids) => ids.includes(`${sessionId}:${e2.seq}`)
        );

        report.assertToBe(
          false,
          durableIds(frames, sessionId).includes(`${sessionId}:${e0.seq}`),
          "the cursor and earlier events are not replayed"
        );
        report.assertToBe(
          false,
          durableIds(frames, sessionId).includes(`${sessionId}:${e1.seq}`),
          "the last-seen frame is not replayed"
        );

        const e3 = await sessions.append(sessionId, "assistant/message", {
          content: "3",
        });
        await waitFor(
          async () => durableIds(frames, sessionId),
          (ids) => ids.includes(`${sessionId}:${e3.seq}`)
        );

        await bus.dispatch(SESSION_EVENT_CHANNEL, e0);
        await bus.dispatch(SESSION_EVENT_CHANNEL, e1);
        await bus.dispatch(SESSION_EVENT_CHANNEL, e2);
        await bus.dispatch("agent/request", {
          sessionId,
          requestId: "req-live",
        });
        await sleep(100);

        const ids = durableIds(frames, sessionId);
        const countOf = (seq: number): number =>
          ids.filter((id) => id === `${sessionId}:${seq}`).length;

        report.assertToBe(0, countOf(e0.seq), "cursor frame never appears");
        report.assertToBe(0, countOf(e1.seq), "last-seen frame never appears");
        report.assertToBe(1, countOf(e2.seq), "replayed frame appears exactly once");
        report.assertToBe(
          1,
          countOf(e3.seq),
          "newly appended live frame appears exactly once"
        );
        report.assertToEqual(
          new Set(ids).size,
          ids.length,
          "no durable sequence is emitted twice"
        );
        report.assertToBe(
          1,
          frames.filter((frame) => frame.type === "agent/request").length,
          "non-durable live frames keep flowing after replay"
        );
      } finally {
        subscription.unsubscribe();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId, ids: durableIds(frames, sessionId) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP-2 - a cold stream with no cursor replays the full durable history in ascending order then follows live",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "cold" });
      const sessionId = session.sessionId;
      await sessions.append(sessionId, "user/message", { content: "0" });
      await sessions.append(sessionId, "assistant/message", { content: "1" });
      await sessions.append(sessionId, "user/message", { content: "2" });

      const frames: MessageEvent[] = [];
      const subscription = bridge
        .sessionStream(sessionId)
        .subscribe({ next: (frame) => frames.push(frame) });

      try {
        await waitFor(
          async () => durableIds(frames, sessionId),
          (ids) => ids.includes(`${sessionId}:2`)
        );

        report.assertToEqual(
          [`${sessionId}:0`, `${sessionId}:1`, `${sessionId}:2`],
          durableIds(frames, sessionId),
          "cold read replays every durable frame ascending"
        );

        const live = await sessions.append(sessionId, "assistant/message", {
          content: "3",
        });
        await waitFor(
          async () => durableIds(frames, sessionId),
          (ids) => ids.includes(`${sessionId}:${live.seq}`)
        );

        report.assertToEqual(
          [
            `${sessionId}:0`,
            `${sessionId}:1`,
            `${sessionId}:2`,
            `${sessionId}:${live.seq}`,
          ],
          durableIds(frames, sessionId),
          "live frame appends after the cold replay without duplicates"
        );
      } finally {
        subscription.unsubscribe();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId, ids: durableIds(frames, sessionId) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP-3 - a disabled bridge refuses a session stream with SseDisabledError 503",
    async () => {
      const report = newReport();
      disable();

      let denied: any;
      try {
        bridge.sessionStream("session-any");
      } catch (error) {
        denied = error;
      }

      report.assertToBeDefined(denied, "disabled bridge throws");
      report.assertToBe(503, denied?.code, "disabled error status");
      report.assertToContain(
        denied?.message ?? "",
        "SSE bridge is disabled",
        "disabled error message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
