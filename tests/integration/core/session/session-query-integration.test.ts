import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SessionQueryService } from "../../../../src/backend/core/session/SessionQueryService";
import { SessionTitleService } from "../../../../src/backend/core/session/titles";
import {
  projectSessionStats,
  rebuildSessionProjections,
} from "../../../../src/shared/session/projections/stats";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

const ADAPTERS = ["ram", "fs"] as const;
type AdapterKind = (typeof ADAPTERS)[number];

describe("integration: session title/query over a real session log", () => {
  const reporter = installReporter("integration-session-query");
  const aliases: string[] = [];
  const roots: string[] = [];

  ADAPTERS.forEach((adapterKind: AdapterKind) => {
    describe(`${adapterKind} adapter`, () => {
      let bus: EventBus;
      let sessions: SessionLogService;
      let titles: SessionTitleService;
      let query: SessionQueryService;
      let disposeTitles: (() => void) | undefined;
      let disposeQuery: (() => void) | undefined;
      let sessionA: string;
      let sessionB: string;

      const trackAlias = (prefix: string): string => {
        const alias = `${prefix}-${randomUUID()}`;
        aliases.push(alias);
        return alias;
      };

      const seedA = async (sessionId: string): Promise<void> => {
        await sessions.append(sessionId, "turn/start", { turnId: "t1" });
        await sessions.append(sessionId, "step/start", {
          turnId: "t1",
          step: 0,
          model: "mock-model",
        });
        await sessions.append(sessionId, "user/message", {
          id: "u-a",
          role: "user",
          content: "deploy the service to staging",
        });
        await sessions.append(sessionId, "assistant/message", {
          message: { id: "a-a", role: "assistant", content: "deploying now" },
          usage: { inputTokens: 50, outputTokens: 10 },
          turnId: "t1",
        });
        await sessions.append(sessionId, "tool/call", {
          call: { id: "call-1", name: "deploy", args: {} },
          turnId: "t1",
        });
        await sessions.append(sessionId, "tool/result", {
          call: { id: "call-1" },
          message: { id: "tr-a", role: "tool", content: "deployed" },
          turnId: "t1",
        });
        await sessions.append(sessionId, "step/end", { turnId: "t1", step: 0 });
        await sessions.append(sessionId, "turn/end", { turnId: "t1" });
      };

      const seedB = async (sessionId: string): Promise<void> => {
        await sessions.append(sessionId, "user/message", {
          id: "u-b",
          role: "user",
          content: "rollback the release and notify owners",
        });
        await sessions.append(sessionId, "assistant/message", {
          message: { id: "a-b", role: "assistant", content: "noted" },
        });
      };

      beforeEach(async () => {
        bus = new EventBus();
        bus.clear();
        sessions = new SessionLogService();
        if (adapterKind === "fs") {
          const root = await tempDir("harness-query-int-");
          roots.push(root);
          await sessions.initialize({
            adapter: "fs",
            root,
            alias: trackAlias("harness-query-int-fs"),
          });
        } else {
          await sessions.initialize({
            adapter: "ram",
            alias: trackAlias("harness-query-int-ram"),
          });
        }

        titles = new SessionTitleService();
        disposeTitles = titles.initialize({ sessions });
        query = new SessionQueryService();
        disposeQuery = query.initialize(
          { sessions, bus },
          { enableFullTextIndex: true }
        );

        const createdA = await sessions.createSession({
          title: "Deploy plan",
          model: "m1",
        });
        const createdB = await sessions.createSession({
          title: "Rollback notes",
          model: "m2",
        });
        sessionA = createdA.sessionId;
        sessionB = createdB.sessionId;
        await seedA(sessionA);
        await seedB(sessionB);
      });

      afterEach(async () => {
        disposeQuery?.();
        disposeQuery = undefined;
        disposeTitles?.();
        disposeTitles = undefined;
        bus.clear();
        while (aliases.length) {
          Adapter.unregister(aliases.pop()!);
        }
        while (roots.length) {
          await removeDir(roots.pop()!);
        }
      });

      void itReportsOnFailure(
        "queries sessions and traces the seeded turn/step/tool sequence",
        async () => {
          const report = newReport();

          const all = await query.listSessions();
          report.assertToEqual(
            [sessionA, sessionB].sort(),
            all.map((record) => record.sessionId).sort(),
            "both sessions are listed"
          );

          const recordA = await query.getSessionRecord(sessionA);
          report.assertToBe("Deploy plan", recordA.title, "row title");
          report.assertToBe("m1", recordA.model, "model");
          report.assertToBe(8, recordA.eventCount, "session A event count");
          report.assertToBe(7, recordA.lastSeq, "session A tail");

          const read = await query.readSession(sessionA);
          report.assertToBe(8, read.events.length, "readSession returns the log");

          report.assertToEqual(
            [sessionA],
            (await query.filterSessions([{ kind: "model", values: ["m1"] }])).map(
              (record) => record.sessionId
            ),
            "model filter"
          );
          report.assertToEqual(
            [sessionB],
            (
              await query.filterSessions([
                { kind: "title", text: "ROLLBACK" },
              ])
            ).map((record) => record.sessionId),
            "title filter is case-insensitive"
          );

          const trace = await query.traceSession(sessionA);
          report.assertToBe("Deploy plan", trace.title, "trace title");
          report.assertToBe(1, trace.turns.length, "one turn");
          const turn = trace.turns[0];
          report.assertToBe("t1", turn.turnId, "turn id");
          report.assertToBe(0, turn.startSeq, "turn start");
          report.assertToBe(7, turn.endSeq, "turn end");
          report.assertToBe(1, turn.steps.length, "one step");
          report.assertToEqual(
            [
              {
                callId: "call-1",
                name: "deploy",
                callSeq: 4,
                resultSeq: 5,
              },
            ],
            turn.steps[0].toolCalls,
            "tool call paired with its result"
          );

          const eventSearch = await query.searchEvents(sessionA, {
            query: "staging",
          });
          report.assertToEqual(
            [2],
            eventSearch.map((document) => document.seq),
            "event search finds the user prompt"
          );
          report.assertToEqual(
            [sessionA],
            (await query.searchSessions("staging")).map(
              (record) => record.sessionId
            ),
            "session search finds by event text"
          );
          report.assertToEqual(
            [sessionB],
            (await query.searchSessions("rollback")).map(
              (record) => record.sessionId
            ),
            "session search finds by title"
          );

          await submitReport(reporter, report, { status: 200, data: {} });
        }
      );

      void itReportsOnFailure(
        "recomputes stats from the whole log independent of paging and makes renames visible",
        async () => {
          const report = newReport();

          const history = await sessions.history(sessionA);
          const stats = await query.stats(sessionA);
          report.assertToBe(1, stats.turns, "turns");
          report.assertToBe(1, stats.turnsCompleted, "turns completed");
          report.assertToBe(1, stats.steps, "steps");
          report.assertToBe(1, stats.stepsCompleted, "steps completed");
          report.assertToBe(3, stats.messages, "messages");
          report.assertToBe(1, stats.userMessages, "user messages");
          report.assertToBe(1, stats.assistantMessages, "assistant messages");
          report.assertToBe(1, stats.toolMessages, "tool messages");
          report.assertToBe(1, stats.toolCalls, "tool calls");
          report.assertToBe(1, stats.toolResults, "tool results");
          report.assertToBe(50, stats.inputTokens, "input tokens");
          report.assertToBe(10, stats.outputTokens, "output tokens");
          report.assertToBeGreaterThanOrEqual(0, stats.llmMs, "llm ms non-negative");
          report.assertToBeGreaterThanOrEqual(0, stats.toolMs, "tool ms non-negative");
          report.assertToBe(0, stats.firstSeq, "first seq");
          report.assertToBe(7, stats.lastSeq, "last seq");

          // Page only a tiny window, then confirm the stats fold still covers
          // the whole durable log rather than the page.
          const page = await query.readEvent({
            sessionId: sessionA,
            seq: 4,
            before: 0,
            after: 1,
          });
          report.assertToEqual(
            [4, 5],
            page.events.map((entry) => entry.seq),
            "bounded page is a strict subset"
          );
          report.assertToEqual(
            projectSessionStats(history, { sessionId: sessionA, model: "m1" }),
            stats,
            "stats equal a full-log projection"
          );
          const rebuilt = await query.rebuildProjections(sessionA);
          report.assertToEqual(
            stats,
            rebuilt.stats,
            "rebuild returns the same stats"
          );
          report.assertToEqual(
            rebuilt,
            await query.rebuildProjections(sessionA),
            "rebuild is deterministic"
          );

          const renamed = await titles.rename(sessionA, "Deploy runbook (final)");
          report.assertToBe("user", renamed.source.kind, "rename is user sourced");

          const afterRename = await query.getSessionRecord(sessionA);
          report.assertToBe(
            "Deploy runbook (final)",
            afterRename.title,
            "query record reflects the folded rename"
          );
          report.assertToBe(
            "user",
            afterRename.titleSource?.kind,
            "query record carries the title source"
          );

          const titleSnapshot = await query.readTitle(sessionA);
          report.assertToBe(
            "Deploy runbook (final)",
            titleSnapshot!.title,
            "readTitle folds the durable title"
          );

          report.assertToEqual(
            [sessionA],
            (
              await query.filterSessions([
                { kind: "title", text: "deploy runbook" },
              ])
            ).map((record) => record.sessionId),
            "title filter sees the rename"
          );

          const fresh = new SessionQueryService();
          const disposeFresh = fresh.initialize({ sessions });
          try {
            const freshRecord = await fresh.getSessionRecord(sessionA);
            report.assertToBe(
              "Deploy runbook (final)",
              freshRecord.title,
              "a fresh query service reads the durable rename"
            );
          } finally {
            disposeFresh();
          }

          const beforeRebuild = (await query.searchEvents(sessionA, {
            query: "staging",
          })).map((document) => document.seq);
          await query.rebuildIndex(sessionA);
          const afterRebuild = (await query.searchEvents(sessionA, {
            query: "staging",
          })).map((document) => document.seq);
          report.assertToEqual(
            beforeRebuild,
            afterRebuild,
            "rebuildIndex preserves search results"
          );

          report.assertToEqual(
            rebuildSessionProjections(history, {
              sessionId: sessionA,
              model: "m1",
            }).stats,
            stats,
            "combined rebuild matches the stats fold"
          );

          await submitReport(reporter, report, { status: 200, data: {} });
        }
      );
    });
  });
});
