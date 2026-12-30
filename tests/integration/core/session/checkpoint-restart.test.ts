import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  SessionCheckpointService,
  asSessionCheckpoint,
  type SessionCheckpoint,
} from "../../../../src/backend/core/session/checkpoints";
import type { SessionEvent } from "../../../../src/shared/session/models";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

function checkpointsOf(events: readonly SessionEvent[]): SessionCheckpoint[] {
  const checkpoints: SessionCheckpoint[] = [];
  for (const event of events) {
    const checkpoint = asSessionCheckpoint(event);
    if (checkpoint) checkpoints.push(checkpoint);
  }
  return checkpoints;
}

describe("integration: checkpoint crash/resume across an fs restart", () => {
  const reporter = installReporter("integration-session-checkpoint-restart");
  const aliases: string[] = [];
  const roots: string[] = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let checkpoints: SessionCheckpointService;
  let root: string;
  let alias: string;
  let sessionId: string;
  let sideEffectFile: string;

  beforeEach(async () => {
    root = await tempDir("harness-checkpoint-restart-");
    roots.push(root);
    alias = `harness-checkpoint-restart-${randomUUID()}`;
    aliases.push(alias);
    sideEffectFile = join(root, "tool-side-effects.log");

    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias });
    checkpoints = new SessionCheckpointService({ sessions, bus });
    const session = await sessions.createSession({ title: "interrupted turn" });
    sessionId = session.sessionId;
  });

  afterEach(async () => {
    checkpoints?.dispose();
    bus.clear();
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "resumes a mid-turn crash from its last checkpoint and settles the interrupted call as unknown",
    async () => {
      const report = newReport();
      const turnId = "turn-int-1";
      const stepId = `${turnId}:0`;
      const callId = "call-int-1";

      // Build the durable prefix in the same order AgentLoopService writes it:
      // turn/start -> step/start -> user/message -> checkpoint -> assistant
      // message -> tool/call -> checkpoint -> tool body.
      const turnStart = await sessions.append(sessionId, "turn/start", {
        turnId,
        sessionId,
        model: "mock-model",
      });
      await sessions.append(sessionId, "step/start", {
        turnId,
        step: 0,
        stepId,
        sessionId,
      });
      const userMessage = await sessions.append(sessionId, "user/message", {
        id: "user-int-1",
        role: "user",
        content: "run the probe tool",
      });
      const modelCheckpoint = await checkpoints.beginModelRequest(sessionId, {
        turnId,
        step: 0,
        stepId,
        model: "mock-model",
      });
      const assistantMessage = await sessions.append(
        sessionId,
        "assistant/message",
        {
          message: {
            id: "assistant-int-1",
            role: "assistant",
            content: [{ type: "text", text: "calling probe" }],
            toolCalls: [{ id: callId, name: "probe", arguments: "{}" }],
          },
          stepId,
        }
      );
      const toolCall = await sessions.append(sessionId, "tool/call", {
        call: { id: callId, name: "probe", args: {} },
        turnId,
        stepId,
        sessionId,
      });
      const dispatchCheckpoint = await checkpoints.beginToolCall(sessionId, {
        callId,
        tool: "probe",
        turnId,
        stepId,
      });

      // The tool body ran exactly once. Then the process died before its result
      // was appended, leaving a durable tool/call with no tool/result.
      await writeFile(sideEffectFile, "1\n", "utf8");
      const durableBeforeCrash = await sessions.flush(sessionId);

      const crashedHistory = await sessions.history(sessionId);
      report.assertToBe(
        0,
        crashedHistory.filter((event) => event.type === "tool/result").length,
        "no tool/result is durable before the crash"
      );
      report.assertToBeLessThan(
        assistantMessage.seq,
        modelCheckpoint.seq,
        "model checkpoint is before the assistant message"
      );
      report.assertToBeLessThan(
        toolCall.seq,
        modelCheckpoint.seq,
        "model checkpoint is before the tool call"
      );
      report.assertToBeLessThan(
        modelCheckpoint.seq,
        userMessage.seq,
        "the user message is durable before the model checkpoint"
      );
      report.assertToBeLessThan(
        dispatchCheckpoint.seq,
        toolCall.seq,
        "tool-dispatch checkpoint is after the durable tool/call"
      );
      report.assertToBe(
        dispatchCheckpoint.seq,
        durableBeforeCrash,
        "last checkpoint is durable before the crash"
      );

      // Crash + restart: drop the adapter and reopen the same filesystem root.
      Adapter.unregister(alias);
      checkpoints.dispose();
      await sessions.initialize({ adapter: "fs", root, alias });
      const restarted = new SessionCheckpointService({ sessions, bus });

      try {
        report.assertToBe(
          durableBeforeCrash,
          await sessions.flush(sessionId),
          "flush returns the durable tail after restart"
        );

        const plan = await restarted.resume(sessionId);
        report.assertToBeDefined(plan.checkpoint, "resume finds a checkpoint");
        report.assertToBe(
          dispatchCheckpoint.checkpointId,
          plan.checkpoint!.checkpointId,
          "resume starts from the last checkpoint"
        );
        report.assertToBe("tool-dispatch", plan.checkpoint!.phase, "last checkpoint phase");
        report.assertToBe(false, plan.pendingModelRequest, "the assistant settled the model request");
        report.assertToEqual(
          [callId],
          plan.pendingToolCalls.map((call) => call.callId),
          "the interrupted call is pending"
        );
        report.assertToBe("probe", plan.pendingToolCalls[0].name, "pending call name");
        report.assertToBe(toolCall.seq, plan.pendingToolCalls[0].seq, "pending call seq");
        report.assertToEqual([], plan.committedToolCallIds, "no committed result yet");
        report.assertToBe(durableBeforeCrash + 1, plan.nextSeq, "nextSeq continues the log");

        const recovered = await restarted.recoverInterruptedToolCalls(sessionId);
        report.assertToBe(1, recovered.length, "one unknown-outcome result is appended");
        const recoveredEvent = recovered[0];
        report.assertToBe("tool/result", recoveredEvent.type, "recovered event type");
        report.assertToBe(
          durableBeforeCrash + 1,
          recoveredEvent.seq,
          "recovered result is appended at the next sequence"
        );
        const payload = recoveredEvent.payload as Record<string, any>;
        report.assertToBe(true, payload.recovered, "recovered flag");
        report.assertToBe(callId, payload.call?.id, "recovered call id");
        report.assertToBe(true, payload.result?.isError, "recovered result is an error");
        report.assertToBe(
          "ToolOutcomeUnknown",
          payload.result?.error?.info?.name,
          "unknown-outcome error name"
        );
        report.assertToBe("tool", payload.message?.role, "recovered message role");
        report.assertToBe(callId, payload.message?.tool_call_id, "recovered message call id");
        report.assertToContain(
          payload.message?.content ?? "",
          "not replayed",
          "recovered message explains the call was not replayed"
        );

        // The side effect is durable exactly once: recovery appended a result,
        // it did not re-run the tool body.
        const sideEffects = (await readFile(sideEffectFile, "utf8"))
          .split("\n")
          .filter((line) => line.length > 0);
        report.assertToBe(1, sideEffects.length, "tool side effect was not replayed");

        const history = await sessions.history(sessionId);
        report.assertToBe(
          1,
          history.filter((event) => event.type === "tool/call").length,
          "the tool/call is durable exactly once"
        );
        report.assertToBe(
          1,
          history.filter((event) => event.type === "tool/result").length,
          "the interrupted call has exactly one result"
        );
        const ordered = checkpointsOf(history).map((checkpoint) => checkpoint.phase);
        report.assertToEqual(
          ["model-request", "tool-dispatch"],
          ordered,
          "both checkpoints remain ordered in the durable log"
        );

        const settled = await restarted.resume(sessionId);
        report.assertToEqual([], settled.pendingToolCalls, "no pending calls after recovery");
        report.assertToEqual(
          [callId],
          settled.committedToolCallIds,
          "the recovered call is committed"
        );
        report.assertToBe(recoveredEvent.seq + 1, settled.nextSeq, "nextSeq advances");

        const messages = await sessions.deriveMessages(sessionId);
        report.assertToEqual(
          ["user", "assistant", "tool"],
          messages.map((message) => message.role),
          "transcript stays consistent"
        );
        report.assertToBe(
          "run the probe tool",
          messages[0].content,
          "the committed user input survives"
        );
        report.assertToBe(
          callId,
          (messages[2] as Record<string, any>).tool_call_id,
          "the transcript carries the recovered call"
        );
        report.assertToBe(
          true,
          (messages[2] as Record<string, any>).content.includes("not replayed"),
          "the transcript carries the unknown-outcome text"
        );

        // The log keeps accepting new durable events at the next sequence.
        const resumed = await sessions.append(sessionId, "turn/start", {
          turnId: "turn-int-2",
          sessionId,
        });
        report.assertToBe(recoveredEvent.seq + 1, resumed.seq, "the log resumes monotonically");
        report.assertToBe(0, turnStart.seq, "turn/start opened the durable log");

        await submitReport(reporter, report, {
          status: 200,
          data: {
            durableSeq: durableBeforeCrash,
            checkpoint: plan.checkpoint,
            recovered: payload,
            messages: messages.map((message) => message.role),
          },
        });
      } finally {
        restarted.dispose();
      }
    }
  );
});
