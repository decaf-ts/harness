import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../../src/shared/errors";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SessionQueryService } from "../../../../src/backend/core/session/SessionQueryService";
import {
  buildSessionEventSearchDocuments,
  compileSessionTextFilter,
  filterSessionEventDocuments,
} from "../../../../src/backend/core/session/query/helpers";
import type { SessionEventResultFilter } from "../../../../src/backend/core/session/query/types";
import { SessionEvent } from "../../../../src/shared/session/models";
import { SessionTitleService } from "../../../../src/backend/core/session/titles";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

const UNIT_SESSION = "query-unit-session";

function capture(fn: () => unknown): unknown {
  try {
    fn();
    return undefined;
  } catch (error: unknown) {
    return error;
  }
}

function pureEvent(
  sessionId: string,
  seq: number,
  type: string,
  payload: Record<string, any>,
  ts = 100 + seq
): SessionEvent {
  return new SessionEvent({
    id: `${sessionId}:${seq}`,
    sessionId,
    seq,
    type,
    payload,
    ts,
  });
}

function seqsOf(documents: Array<{ seq: number }>): number[] {
  return documents.map((document) => document.seq);
}

function idsOf(records: Array<{ sessionId: string }>): string[] {
  return records.map((record) => record.sessionId).sort();
}

describe("session query service (unit)", () => {
  const reporter = installReporter("unit-session-query");
  const aliases: string[] = [];

  let bus: EventBus;
  let sessions: SessionLogService;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: trackAlias("harness-query-ram"),
    });
  });

  afterEach(async () => {
    bus.clear();
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
  });

  void itReportsOnFailure(
    "ANDs session filter clauses while ORing each clause's list values",
    async () => {
      const report = newReport();
      const query = new SessionQueryService();
      query.initialize({ sessions });

      const before = Date.now() - 60_000;
      const alpha = await sessions.createSession({
        title: "Alpha deploy",
        model: "m1",
        status: "active",
      });
      const beta = await sessions.createSession({
        title: "Beta rollback",
        model: "m2",
        status: "archived",
      });
      const gamma = await sessions.createSession({
        title: "Gamma deploy",
        model: "m3",
        status: "active",
      });
      const after = Date.now() + 60_000;

      const titles = new SessionTitleService();
      titles.initialize({ sessions });
      await titles.rename(alpha.sessionId, "Renamed deploy plan");

      report.assertToEqual(
        [alpha.sessionId, beta.sessionId, gamma.sessionId].sort(),
        idsOf(await query.listSessions()),
        "listSessions returns every session"
      );

      report.assertToEqual(
        [alpha.sessionId, beta.sessionId].sort(),
        idsOf(
          await query.filterSessions([
            { kind: "status", values: ["active", "archived"] },
            { kind: "model", values: ["m1", "m2"] },
          ])
        ),
        "clauses are ANDed and list values are ORed"
      );

      report.assertToEqual(
        [beta.sessionId],
        idsOf(await query.filterSessions([{ kind: "id", values: [beta.sessionId] }])),
        "id lookup"
      );

      report.assertToEqual(
        [alpha.sessionId, gamma.sessionId].sort(),
        idsOf(
          await query.filterSessions([{ kind: "title", text: "deploy" }])
        ),
        "title filter is literal, case-insensitive, and sees the folded rename"
      );

      report.assertToEqual(
        [alpha.sessionId, beta.sessionId, gamma.sessionId].sort(),
        idsOf(
          await query.filterSessions([
            { kind: "created-at", from: before, to: after },
          ])
        ),
        "created-at inclusive range includes recent sessions"
      );

      report.assertToEqual(
        [],
        await query.filterSessions([{ kind: "created-at", to: 1 }]),
        "created-at excludes sessions outside the range"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "applies seq, time, type, surface, and literal text event filters",
    async () => {
      const report = newReport();

      const events: SessionEvent[] = [
        pureEvent(UNIT_SESSION, 0, "turn/start", { turnId: "t1" }),
        pureEvent(UNIT_SESSION, 1, "user/message", {
          id: "u1",
          role: "user",
          content: "Hello World from the deploy pipeline",
        }),
        pureEvent(UNIT_SESSION, 2, "tool/call", {
          call: { id: "c1", name: "grep", args: { pattern: "TODO" } },
          turnId: "t1",
        }),
        pureEvent(UNIT_SESSION, 3, "tool/result", {
          call: { id: "c1" },
          message: { id: "tr", role: "tool", content: "Found (v2) marker" },
          turnId: "t1",
        }),
        pureEvent(UNIT_SESSION, 4, "user/message", {
          id: "u4",
          role: "user",
          content: "v2 without parens",
          shadowed: true,
        }),
        pureEvent(UNIT_SESSION, 5, "assistant/message", {
          message: {
            id: "a5",
            role: "assistant",
            content: [{ type: "text", text: "deploy   pipeline complete" }],
          },
        }),
        pureEvent(UNIT_SESSION, 6, "session/title", {
          title: "Deploy session",
          source: { kind: "user" },
        }),
      ];

      const documents = buildSessionEventSearchDocuments(UNIT_SESSION, events);
      report.assertToEqual(
        [1, 2, 3, 4, 5, 6],
        seqsOf(documents),
        "events without semantic text are not indexed"
      );

      const filtered = (filters: SessionEventResultFilter[]) =>
        seqsOf(filterSessionEventDocuments(documents, filters));

      report.assertToEqual(
        [2, 3, 4],
        filtered([{ kind: "seq", from: 2, to: 4 }]),
        "seq range is inclusive"
      );
      report.assertToEqual(
        [1, 2, 3],
        filtered([{ kind: "time", from: 101, to: 103 }]),
        "time range uses event timestamps"
      );
      report.assertToEqual(
        [2],
        filtered([{ kind: "type", values: ["tool/call"] }]),
        "type filter"
      );
      report.assertToEqual(
        [1, 3, 5],
        filtered([{ kind: "surface", values: ["current"] }]),
        "current surface"
      );
      report.assertToEqual(
        [2, 6],
        filtered([{ kind: "surface", values: ["log-only"] }]),
        "log-only surface"
      );
      report.assertToEqual(
        [4],
        filtered([{ kind: "surface", values: ["shadowed"] }]),
        "shadowed surface"
      );
      report.assertToEqual(
        [2],
        filtered([{ kind: "text", text: "grep" }]),
        "literal text scan"
      );
      report.assertToEqual(
        [3],
        filtered([{ kind: "text", text: "(v2)" }]),
        "regex metacharacters are treated literally"
      );
      report.assertToEqual(
        [1, 5],
        filtered([{ kind: "text", text: "DEPLOY pipeline" }]),
        "text is case-insensitive and whitespace-flexible"
      );
      report.assertToEqual(
        [1, 3],
        filtered([
          { kind: "surface", values: ["current"] },
          { kind: "type", values: ["user/message", "tool/result"] },
        ]),
        "multiple clauses are ANDed"
      );

      const emptyText = capture(() =>
        filterSessionEventDocuments(documents, [{ kind: "text", text: "   " }])
      );
      report.assertToBe(true, emptyText instanceof HarnessError, "blank text rejects");
      const badRange = capture(() =>
        filterSessionEventDocuments(documents, [
          { kind: "seq", from: 5, to: 2 },
        ])
      );
      report.assertToBe(true, badRange instanceof HarnessError, "inverted range rejects");
      const unknown = capture(() =>
        filterSessionEventDocuments(documents, [
          { kind: "bogus" } as unknown as SessionEventResultFilter,
        ])
      );
      report.assertToBe(true, unknown instanceof HarnessError, "unknown kind rejects");
      const badValues = capture(() =>
        filterSessionEventDocuments(documents, [
          { kind: "type", values: [1 as unknown as string] },
        ])
      );
      report.assertToBe(
        true,
        badValues instanceof HarnessError,
        "non-string list values reject"
      );

      const pattern = compileSessionTextFilter("a.b");
      report.assertToBe(false, pattern.test("aXb"), "dot is escaped");
      report.assertToBe(true, pattern.test("a.b"), "literal dot matches");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "filters a real session's events and reads a bounded raw window",
    async () => {
      const report = newReport();
      const query = new SessionQueryService();
      query.initialize({ sessions }, { readWindowMax: 2 });
      const created = await sessions.createSession({ title: "Window session" });

      await sessions.append(created.sessionId, "user/message", {
        id: "u0",
        role: "user",
        content: "first prompt",
      });
      await sessions.append(created.sessionId, "tool/call", {
        call: { id: "c1", name: "grep", args: { pattern: "x" } },
      });
      await sessions.append(created.sessionId, "user/message", {
        id: "u2",
        role: "user",
        content: "second prompt",
      });

      const typed = await query.filterEvents(created.sessionId, [
        { kind: "type", values: ["user/message"] },
      ]);
      report.assertToEqual([0, 2], seqsOf(typed), "service filter matches by type");
      report.assertToContain(typed[0].text, "first prompt", "user text extracted");

      const window = await query.readEvent({
        sessionId: created.sessionId,
        seq: 1,
        before: 1,
        after: 1,
      });
      report.assertToBe(1, window.target.seq, "target event is the requested seq");
      report.assertToEqual(
        [0, 1, 2],
        seqsOf(window.events),
        "window includes the bounded neighbors"
      );
      report.assertToBe(0, window.startSeq, "window start seq");
      report.assertToBe(2, window.endSeq, "window end seq");

      const tooWide = await query
        .readEvent({ sessionId: created.sessionId, seq: 1, before: 3 })
        .then(
          () => undefined,
          (error: unknown) => error
        );
      report.assertToBe(
        true,
        tooWide instanceof HarnessError,
        "advanced before/after rejects beyond readWindowMax"
      );

      const missing = await query
        .readEvent({ sessionId: created.sessionId, seq: 99 })
        .then(
          () => undefined,
          (error: unknown) => error
        );
      report.assertToBe(
        true,
        missing instanceof HarnessError,
        "missing event rejects"
      );
      report.assertToBe(404, (missing as HarnessError)?.code, "missing event is 404");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "traces a tool call to its result, sources, derived events, turn, and step",
    async () => {
      const report = newReport();
      const query = new SessionQueryService();
      query.initialize({ sessions });
      const created = await sessions.createSession({ title: "Trace session" });
      const sid = created.sessionId;

      await sessions.append(sid, "turn/start", { turnId: "t1" });
      await sessions.append(sid, "user/message", {
        id: "u1",
        role: "user",
        content: "run the echo tool",
      });
      await sessions.append(sid, "tool/call", {
        call: { id: "call-1", name: "echo", args: { text: "hi" } },
        turnId: "t1",
        stepId: "t1:0",
        sourceEventSeqs: [1],
      });
      await sessions.append(sid, "tool/result", {
        call: { id: "call-1" },
        message: { id: "tr1", role: "tool", content: "hi back" },
        turnId: "t1",
        stepId: "t1:0",
        sourceEventSeqs: [2],
      });
      await sessions.append(sid, "assistant/message", {
        message: { id: "a1", role: "assistant", content: "done" },
        turnId: "t1",
        stepId: "t1:0",
        sourceEventSeqs: [2],
      });

      const trace = await query.traceEvent({ sessionId: sid, seq: 2 });
      report.assertToBe("call-1", trace.callId, "call id resolved");
      report.assertToBe("t1", trace.turnId, "turn id resolved");
      report.assertToBe("t1:0", trace.stepId, "step id resolved");
      report.assertToEqual([1], trace.sourceEventSeqs, "cited source events");
      report.assertToEqual([3, 4], trace.derivedEventSeqs, "later citing events are derived");
      report.assertToBe("tool/call", trace.target.type, "target record type");
      report.assertToBe("log-only", trace.target.surface, "tool/call is log-only");

      const has = (kind: string, seq: number) =>
        trace.related.some((link) => link.kind === kind && link.seq === seq);
      report.assertToBe(true, has("tool-result", 3), "tool result is paired");
      report.assertToBe(true, has("source", 1), "source link");
      report.assertToBe(true, has("derived", 4), "derived link");
      report.assertToBe(true, has("turn", 3), "turn link");
      report.assertToBe(true, has("step", 4), "step link");

      const resultTrace = await query.traceEvent({ sessionId: sid, seq: 3 });
      report.assertToEqual([2], resultTrace.sourceEventSeqs, "result cites the call");
      report.assertToBe(
        true,
        resultTrace.related.some((link) => link.kind === "tool-call" && link.seq === 2),
        "tool result pairs back to the call"
      );
      report.assertToEqual([], resultTrace.derivedEventSeqs, "result has no derived events");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "traces a session into turns, steps, and tool calls",
    async () => {
      const report = newReport();
      const query = new SessionQueryService();
      query.initialize({ sessions });
      const created = await sessions.createSession({ title: "Session trace" });
      const sid = created.sessionId;

      await sessions.append(sid, "turn/start", { turnId: "t1" });
      await sessions.append(sid, "step/start", {
        turnId: "t1",
        step: 0,
        model: "mock-model",
      });
      await sessions.append(sid, "user/message", {
        id: "u1",
        role: "user",
        content: "run echo",
      });
      await sessions.append(sid, "assistant/message", {
        message: { id: "a1", role: "assistant", content: "calling echo" },
        turnId: "t1",
      });
      await sessions.append(sid, "tool/call", {
        call: { id: "call-1", name: "echo", args: {} },
        turnId: "t1",
      });
      await sessions.append(sid, "tool/result", {
        call: { id: "call-1" },
        message: { id: "tr1", role: "tool", content: "ok" },
      });
      await sessions.append(sid, "step/end", { turnId: "t1", step: 0 });
      await sessions.append(sid, "turn/end", { turnId: "t1" });

      const trace = await query.traceSession(sid);
      report.assertToBe("Session trace", trace.title, "trace carries the title");
      report.assertToBe(8, trace.eventCount, "event count");
      report.assertToBe(7, trace.lastSeq, "last seq");
      report.assertToBe(1, trace.turns.length, "one turn");
      const turn = trace.turns[0];
      report.assertToBe("t1", turn.turnId, "turn id");
      report.assertToBe(0, turn.startSeq, "turn start");
      report.assertToBe(7, turn.endSeq, "turn end");
      report.assertToBe(1, turn.steps.length, "one step");
      const step = turn.steps[0];
      report.assertToBe("t1:0", step.stepId, "step id");
      report.assertToBe(1, step.startSeq, "step start");
      report.assertToBe(6, step.endSeq, "step end");
      report.assertToBe("mock-model", step.model, "step model");
      report.assertToBe(1, step.toolCalls.length, "one tool call");
      report.assertToEqual(
        { callId: "call-1", name: "echo", callSeq: 4, resultSeq: 5 },
        step.toolCalls[0],
        "tool call pairs with its result"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "keeps search results consistent with and without the token index, including bus-appended events",
    async () => {
      const report = newReport();
      const indexed = new SessionQueryService();
      indexed.initialize({ sessions, bus }, { enableFullTextIndex: true });
      const scan = new SessionQueryService();
      scan.initialize({ sessions }, { enableFullTextIndex: false });

      const created = await sessions.createSession({ title: "Search session" });
      const sid = created.sessionId;

      await sessions.append(sid, "user/message", {
        id: "u0",
        role: "user",
        content: "alpha beta",
      });
      await sessions.append(sid, "assistant/message", {
        message: {
          id: "a1",
          role: "assistant",
          content: [{ type: "text", text: "beta gamma" }],
        },
      });

      const compare = async (text: string): Promise<number[]> => {
        const withIndex = seqsOf(
          await indexed.searchEvents(sid, { query: text })
        ).sort((a, b) => a - b);
        const withoutIndex = seqsOf(
          await scan.searchEvents(sid, { query: text })
        ).sort((a, b) => a - b);
        report.assertToEqual(
          withoutIndex,
          withIndex,
          `index and scan agree for "${text}"`
        );
        return withIndex;
      };

      report.assertToEqual([0], await compare("alpha"), "single token matches");
      report.assertToEqual([0], await compare("alpha beta"), "ANDed tokens match");
      report.assertToEqual([0, 1], await compare("beta"), "shared token matches both");

      const appended = await sessions.append(sid, "user/message", {
        id: "u2",
        role: "user",
        content: "alpha delta",
      });
      report.assertToEqual(
        [appended.seq],
        await compare("alpha delta"),
        "the built index reflects a bus-appended event"
      );

      const beforeRebuild = seqsOf(
        await indexed.searchEvents(sid, { query: "alpha delta" })
      ).sort((a, b) => a - b);
      const rebuilt = await indexed.rebuildIndex(sid);
      report.assertToBe(3, rebuilt, "rebuildIndex counts semantic documents");
      const afterRebuild = seqsOf(
        await indexed.searchEvents(sid, { query: "alpha delta" })
      ).sort((a, b) => a - b);
      report.assertToEqual(
        beforeRebuild,
        afterRebuild,
        "rebuildIndex reproduces the same result set"
      );

      const limited = await indexed.searchEvents(sid, {
        query: "alpha",
        limit: 1,
      });
      report.assertToBe(1, limited.length, "limit is honored");

      const blank = await indexed.searchEvents(sid, { query: "   " }).then(
        () => undefined,
        (error: unknown) => error
      );
      report.assertToBe(true, blank instanceof HarnessError, "blank query rejects");
      const badLimit = await indexed
        .searchEvents(sid, { query: "alpha", limit: 0 })
        .then(
          () => undefined,
          (error: unknown) => error
        );
      report.assertToBe(true, badLimit instanceof HarnessError, "bad limit rejects");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "searches sessions across titles and event text with pre-filters",
    async () => {
      const report = newReport();
      const query = new SessionQueryService();
      query.initialize({ sessions });

      const titleHit = await sessions.createSession({
        title: "Unique zulu title",
        model: "m1",
      });
      const textHit = await sessions.createSession({
        title: "Plain title",
        model: "m2",
      });
      const neither = await sessions.createSession({
        title: "Another title",
        model: "m1",
      });

      await sessions.append(titleHit.sessionId, "user/message", {
        id: "t0",
        role: "user",
        content: "nothing relevant",
      });
      await sessions.append(textHit.sessionId, "user/message", {
        id: "t1",
        role: "user",
        content: "the report mentions keyword nebula once",
      });
      await sessions.append(neither.sessionId, "user/message", {
        id: "t2",
        role: "user",
        content: "nothing relevant",
      });

      report.assertToEqual(
        [titleHit.sessionId],
        idsOf(await query.searchSessions("zulu")),
        "title match"
      );
      report.assertToEqual(
        [textHit.sessionId],
        idsOf(await query.searchSessions("nebula")),
        "event text match"
      );
      report.assertToEqual([], await query.searchSessions("absent"), "no match");
      report.assertToEqual(
        [textHit.sessionId],
        idsOf(await query.searchSessions("nebula", [{ kind: "model", values: ["m2"] }])),
        "pre-filter keeps the match"
      );
      report.assertToEqual(
        [],
        await query.searchSessions("nebula", [{ kind: "model", values: ["m1"] }]),
        "pre-filter removes non-matching models"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
