import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionEvent } from "../../../../src/shared/session/models";
import {
  projectSessionStats,
  rebuildSessionProjections,
} from "../../../../src/shared/session/projections/stats";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe } from "vitest";

const SESSION_ID = "stats-session";

function event(
  seq: number,
  type: string,
  payload: Record<string, any>,
  ts: number
): SessionEvent {
  return new SessionEvent({
    id: `${SESSION_ID}:${seq}`,
    sessionId: SESSION_ID,
    seq,
    type,
    payload,
    ts,
  });
}

function statsSession(): SessionEvent[] {
  return [
    event(0, "turn/start", { turnId: "t1" }, 1000),
    event(1, "step/start", { turnId: "t1", stepId: "s1", model: "mock-model" }, 1010),
    event(
      2,
      "user/message",
      { id: "u1", role: "user", content: "hello" },
      1020
    ),
    event(
      3,
      "assistant/message",
      {
        message: {
          id: "a1",
          role: "assistant",
          content: [{ type: "text", text: "hi there" }],
        },
        usage: { inputTokens: 100, outputTokens: 20 },
        stepId: "s1",
      },
      1050
    ),
    event(4, "step/end", { turnId: "t1", stepId: "s1" }, 1060),
    event(5, "tool/call", { call: { id: "c1", name: "probe", args: {} } }, 2000),
    event(
      6,
      "tool/result",
      {
        call: { id: "c1" },
        message: { id: "tr1", role: "tool", content: "ok" },
      },
      2040
    ),
    event(7, "turn/end", { turnId: "t1" }, 3000),
  ];
}

describe("session projection rebuild and stats", () => {
  const reporter = installReporter("unit-session-projection-stats");
  const options = { sessionId: SESSION_ID, model: "mock-model" };

  void itReportsOnFailure(
    "recomputes measurement, pressure, and stats deterministically from the log",
    async () => {
      const report = newReport();
      const events = statsSession();

      const first = rebuildSessionProjections(events, options);
      const second = rebuildSessionProjections(events, options);
      const reversed = rebuildSessionProjections(
        [...events].reverse(),
        options
      );

      report.assertToBeDefined(first.measurement, "measurement present");
      report.assertToBeDefined(first.pressure, "pressure present");
      report.assertToBeDefined(first.stats, "stats present");

      report.assertToEqual(first, second, "replaying twice is identical");
      report.assertToEqual(
        first,
        reversed,
        "input order does not change the result"
      );
      report.assertToEqual(
        projectSessionStats(events, options),
        first.stats,
        "stats fold matches the combined rebuild"
      );
      report.assertToBe(
        events[events.length - 1].seq + 1,
        first.stats.logRevision,
        "stats fold consumed the whole contiguous log"
      );
      report.assertToBe(
        events[events.length - 1].seq + 1,
        first.measurement.logRevision,
        "measurement fold consumed the whole log"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "counts turns, steps, messages, tool activity, tokens, and wall time",
    async () => {
      const report = newReport();
      const stats = projectSessionStats(statsSession(), options);

      report.assertToBe(1, stats.turns, "turns started");
      report.assertToBe(1, stats.turnsCompleted, "turns completed");
      report.assertToBe(1, stats.steps, "steps started");
      report.assertToBe(1, stats.stepsCompleted, "steps completed");
      report.assertToBe(3, stats.messages, "derived messages");
      report.assertToBe(1, stats.userMessages, "user messages");
      report.assertToBe(1, stats.assistantMessages, "assistant messages");
      report.assertToBe(1, stats.toolMessages, "tool messages");
      report.assertToBe(1, stats.toolCalls, "tool calls");
      report.assertToBe(1, stats.toolResults, "tool results");
      report.assertToBe(100, stats.inputTokens, "summed input tokens");
      report.assertToBe(20, stats.outputTokens, "summed output tokens");
      report.assertToBe(120, stats.totalUsageTokens, "total usage tokens");
      report.assertToBe(40, stats.llmMs, "llm time from step/start to assistant");
      report.assertToBe(40, stats.toolMs, "tool time from call to result");
      report.assertToBe(2000, stats.durationMs, "wall-clock span");
      report.assertToBe(0, stats.firstSeq, "first seq");
      report.assertToBe(7, stats.lastSeq, "last seq");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "only accrues wall time when both lifecycle boundaries exist",
    async () => {
      const report = newReport();

      const interrupted = projectSessionStats(
        [
          event(0, "step/start", { stepId: "s1" }, 1000),
          event(1, "tool/call", { call: { id: "c1", name: "probe" } }, 1500),
        ],
        options
      );
      report.assertToBe(0, interrupted.llmMs, "no assistant closes the step");
      report.assertToBe(0, interrupted.toolMs, "no result closes the call");
      report.assertToBe(1, interrupted.steps, "the started step is counted");
      report.assertToBe(0, interrupted.stepsCompleted, "the step did not complete");
      report.assertToBe(1, interrupted.toolCalls, "the pending call is counted");
      report.assertToBe(0, interrupted.toolResults, "no result yet");

      const orphaned = projectSessionStats(
        [
          event(
            0,
            "assistant/message",
            {
              message: { id: "a", role: "assistant", content: "x" },
              stepId: "orphan",
            },
            100
          ),
          event(
            1,
            "tool/result",
            {
              call: { id: "never-dispatched" },
              message: { id: "tr", role: "tool", content: "ok" },
            },
            200
          ),
        ],
        options
      );
      report.assertToBe(0, orphaned.llmMs, "assistant without an open step adds no llm time");
      report.assertToBe(0, orphaned.toolMs, "result without a dispatched call adds no tool time");
      report.assertToBe(2, orphaned.messages, "assistant and tool messages still count");

      const empty = projectSessionStats([], options);
      report.assertToBe(0, empty.turns, "empty log has no turns");
      report.assertToBe(-1, empty.firstSeq, "empty log first seq is -1");
      report.assertToBe(-1, empty.lastSeq, "empty log last seq is -1");
      report.assertToBe(0, empty.logRevision, "empty log revision is 0");
      report.assertToBe(0, empty.durationMs, "empty log has no duration");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
