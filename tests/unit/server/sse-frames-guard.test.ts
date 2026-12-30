import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { SessionEvent } from "../../../src/shared/session/models";
import { SESSION_EVENT_CHANNEL } from "../../../src/backend/core/events/EventBus";
import { PLUGIN_CATALOG_CHANNEL } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import {
  buildHistoryPage,
  frameId,
  liveFrame,
  parseAfter,
  parseLimit,
  resolveCursor,
  sessionEventFrame,
  sessionIdOf,
  seqOf,
  toMessageEvent,
} from "../../../src/backend/server/events/frames";
import {
  bearerToken,
  decideRemoteMethodAccess,
  isLoopbackAddress,
  tokensMatch,
} from "../../../src/backend/server/auth/remote-method.guard";
import { installReporter, newReport, submitReport } from "../core/tools/support";
import { describe, vi } from "vitest";

vi.setConfig({ testTimeout: 20000, hookTimeout: 20000 });

function event(
  sessionId: string,
  seq: number,
  type = "user/message"
): SessionEvent {
  return {
    id: `${sessionId}:${seq}`,
    sessionId,
    seq,
    type,
    payload: { seq },
    ts: seq + 1,
  } as unknown as SessionEvent;
}

describe("SAA-2649 unit: typed SSE frames, history paging, remote-method guard", () => {
  const reporter = installReporter("unit-server-saa-2649-frames-guard");

  void itReportsOnFailure(
    "STEP-1 - sessionEventFrame and toMessageEvent build a typed durable frame with a resumable id",
    async () => {
      const report = newReport();
      const persisted = event("sess-1", 4);
      const frame = sessionEventFrame(persisted);

      report.assertToBe("session", frame.kind, "frame kind");
      report.assertToBe(SESSION_EVENT_CHANNEL, frame.channel, "frame channel");
      report.assertToBe("session/event", frame.channel, "session/event literal");
      report.assertToBe("sess-1", frame.sessionId, "frame sessionId");
      report.assertToBe(4, frame.seq, "frame seq is numeric");
      report.assertToBe(persisted, frame.data, "frame carries the event verbatim");
      report.assertToBe("sess-1:4", frameId(frame), "durable frame id");

      const message = toMessageEvent(frame);
      report.assertToBe("sess-1:4", message.id, "message id");
      report.assertToBe("session/event", message.type, "message type");
      report.assertToBe(persisted, message.data, "message data");

      await submitReport(reporter, report, { status: 200, data: { frame } });
    }
  );

  void itReportsOnFailure(
    "STEP-2 - liveFrame classifies session, agent, catalog, and extension channels",
    async () => {
      const report = newReport();

      const sessionLive = liveFrame("session/event", {
        sessionId: "sess-live",
        seq: 2,
        type: "user/message",
      });
      report.assertToBe("session", sessionLive.kind, "session live kind");
      report.assertToBe("session/event", sessionLive.channel, "session live channel");
      report.assertToBe("sess-live", sessionLive.sessionId, "session live id");
      report.assertToBe(2, sessionLive.seq, "session live seq");

      const nested = liveFrame("session/event", {
        event: { sessionId: "sess-nested", seq: 7 },
      });
      report.assertToBe("session", nested.kind, "nested session kind");
      report.assertToBe("sess-nested", nested.sessionId, "nested session id");
      report.assertToBe(7, nested.seq, "nested session seq");

      const agent = liveFrame("agent/request", {
        sessionId: "sess-agent",
        requestId: "req-1",
      });
      report.assertToBe("agent", agent.kind, "agent kind");
      report.assertToBe("agent/request", agent.channel, "agent channel");
      report.assertToBe("sess-agent", agent.sessionId, "agent session id");

      const catalog = liveFrame(PLUGIN_CATALOG_CHANNEL, { id: "catalog-1" });
      report.assertToBe("catalog", catalog.kind, "catalog kind");
      report.assertToBe(PLUGIN_CATALOG_CHANNEL, catalog.channel, "catalog channel");

      const extension = liveFrame("custom/channel", { sessionId: "sess-x" });
      report.assertToBe("agent", extension.kind, "extension channel kind");
      report.assertToBe("custom/channel", extension.channel, "extension channel name");

      const agentMessage = toMessageEvent(agent);
      report.assertToBe("agent/request", agentMessage.type, "agent message type");
      report.assertToBe("sess-agent", agentMessage.data.sessionId, "agent message data");

      await submitReport(reporter, report, {
        status: 200,
        data: { sessionLive, nested, agent, catalog, extension },
      });
    }
  );

  void itReportsOnFailure(
    "STEP-3 - sessionIdOf and seqOf extract the reconnect cursor from payload shapes",
    async () => {
      const report = newReport();

      report.assertToBe("a", sessionIdOf({ sessionId: "a" }), "flat session id");
      report.assertToBe(
        "b",
        sessionIdOf({ event: { sessionId: "b" } }),
        "event-nested session id"
      );
      report.assertToBe(
        "c",
        sessionIdOf({ message: { sessionId: "c" } }),
        "message-nested session id"
      );
      report.assertToBe(undefined, sessionIdOf({}), "absent session id");
      report.assertToBe(undefined, sessionIdOf(undefined), "undefined payload session id");

      report.assertToBe(5, seqOf({ seq: 5 }), "flat seq");
      report.assertToBe(6, seqOf({ event: { seq: 6 } }), "event-nested seq");
      report.assertToBe(undefined, seqOf({ seq: Number.NaN }), "non-finite seq");
      report.assertToBe(undefined, seqOf({ seq: "7" }), "string seq is not a cursor");
      report.assertToBe(undefined, seqOf(undefined), "undefined payload seq");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP-4 - decideRemoteMethodAccess enforces token or loopback trust and fails closed",
    async () => {
      const report = newReport();

      report.assertToBe(
        true,
        isLoopbackAddress("127.0.0.1"),
        "ipv4 loopback"
      );
      report.assertToBe(
        true,
        isLoopbackAddress("127.9.8.7"),
        "ipv4 loopback range"
      );
      report.assertToBe(true, isLoopbackAddress("::1"), "ipv6 loopback");
      report.assertToBe(
        true,
        isLoopbackAddress("::ffff:127.0.0.1"),
        "ipv4-mapped loopback"
      );
      report.assertToBe(false, isLoopbackAddress("10.0.0.5"), "private non-loopback");
      report.assertToBe(false, isLoopbackAddress(undefined), "absent address");

      report.assertToBe(true, tokensMatch("abc", "abc"), "matching tokens");
      report.assertToBe(false, tokensMatch("abc", "abd"), "differing tokens");
      report.assertToBe(false, tokensMatch("", ""), "empty tokens never match");
      report.assertToBe("abc", bearerToken("Bearer abc"), "bearer token");
      report.assertToBe("abc", bearerToken("bearer   abc  "), "case-insensitive bearer");
      report.assertToBe(undefined, bearerToken("abc"), "bare token is not a bearer");
      report.assertToBe(undefined, bearerToken(undefined), "absent authorization");

      const loopbackNoToken = decideRemoteMethodAccess(
        { remoteAddress: "127.0.0.1" },
        ""
      );
      report.assertToBe(true, loopbackNoToken.allowed, "loopback without token allowed");

      const mappedNoToken = decideRemoteMethodAccess(
        { remoteAddress: "::ffff:127.0.0.1" },
        ""
      );
      report.assertToBe(true, mappedNoToken.allowed, "mapped loopback without token allowed");

      const remoteNoToken = decideRemoteMethodAccess(
        { remoteAddress: "10.0.0.5" },
        ""
      );
      report.assertToBe(false, remoteNoToken.allowed, "non-loopback without token denied");
      report.assertToBe(401, remoteNoToken.status, "non-loopback denial status");

      const absentNoToken = decideRemoteMethodAccess({}, "");
      report.assertToBe(false, absentNoToken.allowed, "absent address fails closed");

      const goodBearer = decideRemoteMethodAccess(
        { remoteAddress: "10.0.0.5", authorization: "Bearer secret-token" },
        "secret-token"
      );
      report.assertToBe(true, goodBearer.allowed, "matching bearer allowed");

      const wrongBearer = decideRemoteMethodAccess(
        { remoteAddress: "10.0.0.5", authorization: "Bearer other-token" },
        "secret-token"
      );
      report.assertToBe(false, wrongBearer.allowed, "wrong bearer denied");
      report.assertToBe(401, wrongBearer.status, "wrong bearer status");

      const missingBearer = decideRemoteMethodAccess(
        { remoteAddress: "127.0.0.1" },
        "secret-token"
      );
      report.assertToBe(false, missingBearer.allowed, "token configured requires a bearer on loopback");
      report.assertToBe(401, missingBearer.status, "missing bearer status");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP-5 - buildHistoryPage pages by exclusive after with an inclusive cursor and hasMore",
    async () => {
      const report = newReport();
      const events = [
        event("sess-page", 4, "user/message"),
        event("sess-page", 1, "assistant/message"),
        event("sess-page", 0, "user/message"),
        event("sess-page", 3, "user/message"),
        event("sess-page", 2, "assistant/message"),
      ];

      const first = buildHistoryPage("sess-page", events, "-1", 2);
      report.assertToBe("sess-page", first.sessionId, "page session id");
      report.assertToEqual([0, 1], first.records.map((row) => row.seq), "first page seqs");
      report.assertToBe(1, first.cursor, "first page inclusive cursor");
      report.assertToBe(true, first.hasMore, "first page hasMore");
      report.assertToBe(
        true,
        first.records.every((row) => row.seq > -1),
        "first page is strictly after -1"
      );
      report.assertToBe(
        1,
        first.records[first.records.length - 1].seq,
        "first page cursor equals last seq"
      );

      const second = buildHistoryPage("sess-page", events, "1", 2);
      report.assertToEqual([2, 3], second.records.map((row) => row.seq), "second page seqs");
      report.assertToBe(3, second.cursor, "second page cursor");
      report.assertToBe(true, second.hasMore, "second page hasMore");

      const third = buildHistoryPage("sess-page", events, "3", 2);
      report.assertToEqual([4], third.records.map((row) => row.seq), "third page seqs");
      report.assertToBe(4, third.cursor, "third page cursor");
      report.assertToBe(false, third.hasMore, "third page hasMore");

      const exhausted = buildHistoryPage("sess-page", events, "4", 2);
      report.assertToEqual([], exhausted.records, "exhausted page records");
      report.assertToBe(4, exhausted.cursor, "exhausted page keeps the lower bound");
      report.assertToBe(false, exhausted.hasMore, "exhausted page hasMore");

      const all = buildHistoryPage("sess-page", events, "-1", 1000);
      report.assertToEqual([0, 1, 2, 3, 4], all.records.map((row) => row.seq), "full cold read");

      const empty = buildHistoryPage("sess-empty", [], "-1", 100);
      report.assertToEqual([], empty.records, "empty history records");
      report.assertToBe(-1, empty.cursor, "empty history cursor");
      report.assertToBe(false, empty.hasMore, "empty history hasMore");

      await submitReport(reporter, report, { status: 200, data: { first, second, third } });
    }
  );

  void itReportsOnFailure(
    "STEP-6 - parseAfter, parseLimit, and resolveCursor validate and bound reconnect cursors",
    async () => {
      const report = newReport();

      report.assertToBe(-1, parseAfter(undefined), "absent after is the beginning");
      report.assertToBe(-1, parseAfter(""), "empty after is the beginning");
      report.assertToBe(-1, parseAfter("-1"), "explicit -1");
      report.assertToBe(5, parseAfter("5"), "integer after");
      report.assertToBe(5, parseAfter(5), "numeric after");

      let afterError: any;
      try {
        parseAfter("not-a-number");
      } catch (error) {
        afterError = error;
      }
      report.assertToBeDefined(afterError, "malformed after throws");
      report.assertToBe(400, afterError?.code, "malformed after status");
      report.assertToContain(
        afterError?.message ?? "",
        "Invalid history cursor",
        "malformed after message"
      );

      let negativeError: any;
      try {
        parseAfter("-2");
      } catch (error) {
        negativeError = error;
      }
      report.assertToBeDefined(negativeError, "below -1 after throws");

      report.assertToBe(100, parseLimit(undefined), "default limit");
      report.assertToBe(3, parseLimit("3"), "explicit limit");
      report.assertToBe(1000, parseLimit("5000"), "limit is capped at 1000");

      let limitError: any;
      try {
        parseLimit("0");
      } catch (error) {
        limitError = error;
      }
      report.assertToBeDefined(limitError, "zero limit throws");
      report.assertToBe(400, limitError?.code, "zero limit status");

      report.assertToBe(2, resolveCursor("2", "sess:9"), "query cursor wins");
      report.assertToBe(9, resolveCursor(undefined, "sess:9"), "last-event-id cursor");
      report.assertToBe(9, resolveCursor(undefined, "9"), "bare last-event-id cursor");
      report.assertToBe(3, resolveCursor("", "sess:3"), "empty query falls back to last-event-id");
      report.assertToBe(-1, resolveCursor(undefined, undefined), "no cursor is the beginning");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
