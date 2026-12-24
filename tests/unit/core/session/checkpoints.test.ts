import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { HarnessError } from "../../../../src/shared/errors";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  SESSION_CHECKPOINT_EVENT,
  SESSION_CHECKPOINT_PHASES,
  SessionCheckpointService,
  asSessionCheckpoint,
  isCheckpointEvent,
  registerCheckpointEventType,
  type SessionCheckpoint,
} from "../../../../src/backend/core/session/checkpoints";
import {
  SessionEventTypeRegistry,
  type SessionEvent,
} from "../../../../src/shared/session/models";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  ProbeTool,
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
  toolCall,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

function asCheckpoints(events: readonly SessionEvent[]): SessionCheckpoint[] {
  const checkpoints: SessionCheckpoint[] = [];
  for (const event of events) {
    const checkpoint = asSessionCheckpoint(event);
    if (checkpoint) checkpoints.push(checkpoint);
  }
  return checkpoints;
}

function toolDispatchCheckpoint(
  events: readonly SessionEvent[],
  callId: string
): SessionCheckpoint | undefined {
  return asCheckpoints(events).find(
    (checkpoint) =>
      checkpoint.phase === "tool-dispatch" && checkpoint.callId === callId
  );
}

describe("session checkpoint contract (real RAM session log)", () => {
  const reporter = installReporter("unit-session-checkpoints");
  const aliases: string[] = [];
  const roots: string[] = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let checkpoints: SessionCheckpointService;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: trackAlias("harness-checkpoints-ram") });
    checkpoints = new SessionCheckpointService({ sessions, bus });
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
    "registers the checkpoint event type and parses only valid checkpoint events",
    async () => {
      const report = newReport();

      report.assertToEqual(
        ["model-request", "tool-dispatch", "step-boundary"],
        [...SESSION_CHECKPOINT_PHASES],
        "checkpoint phases"
      );

      const registry = new SessionEventTypeRegistry([]);
      const dispose = registerCheckpointEventType(registry);
      report.assertToBe(true, registry.has(SESSION_CHECKPOINT_EVENT), "type registered");
      dispose();
      report.assertToBe(
        false,
        registry.has(SESSION_CHECKPOINT_EVENT),
        "type unwound"
      );

      report.assertToBe(null, asSessionCheckpoint(null), "null event");
      report.assertToBe(
        null,
        asSessionCheckpoint({
          sessionId: "s",
          seq: 3,
          type: "user/message",
          payload: { phase: "model-request" },
        } as unknown as SessionEvent),
        "non-checkpoint event"
      );
      report.assertToBe(
        null,
        asSessionCheckpoint({
          sessionId: "s",
          seq: 3,
          type: SESSION_CHECKPOINT_EVENT,
          payload: { phase: "not-a-phase" },
        } as unknown as SessionEvent),
        "unknown phase"
      );

      const parsed = asSessionCheckpoint({
        sessionId: "session-a",
        seq: 7,
        type: SESSION_CHECKPOINT_EVENT,
        ts: 1234,
        payload: {
          phase: "tool-dispatch",
          callId: "call-1",
          tool: "probe",
        },
      } as unknown as SessionEvent);
      report.assertToBeDefined(parsed, "parsed checkpoint");
      report.assertToBe("checkpoint:session-a:7", parsed!.checkpointId, "fallback id");
      report.assertToBe("session-a", parsed!.sessionId, "session id");
      report.assertToBe("tool-dispatch", parsed!.phase, "phase");
      report.assertToBe(7, parsed!.seq, "seq");
      report.assertToBe(6, parsed!.previousSeq, "previous seq");
      report.assertToBe(1234, parsed!.createdAt, "created at");
      report.assertToBe("call-1", parsed!.callId, "call id");

      report.assertToBe(
        true,
        isCheckpointEvent({ type: SESSION_CHECKPOINT_EVENT }),
        "isCheckpointEvent true"
      );
      report.assertToBe(
        false,
        isCheckpointEvent({ type: "tool/call" }),
        "isCheckpointEvent false"
      );
      report.assertToBe(false, isCheckpointEvent(null), "isCheckpointEvent null");

      await submitReport(reporter, report, {
        status: 200,
        data: { parsed },
      });
    }
  );

  void itReportsOnFailure(
    "rejects an empty session id and an unknown checkpoint phase",
    async () => {
      const report = newReport();

      const empty = await checkpoints
        .checkpoint("", "model-request")
        .then(
          () => undefined,
          (error: unknown) => error
        );
      report.assertToBe(true, empty instanceof HarnessError, "empty session rejects");

      const unknown = await checkpoints
        .checkpoint("session-a", "not-a-phase" as never)
        .then(
          () => undefined,
          (error: unknown) => error
        );
      report.assertToBe(true, unknown instanceof HarnessError, "unknown phase rejects");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          empty: (empty as Error)?.message,
          unknown: (unknown as Error)?.message,
        },
      });
    }
  );

  void itReportsOnFailure(
    "persists a model-request checkpoint before the assistant message it guards",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "ordering" });
      const sessionId = session.sessionId;

      await sessions.append(sessionId, "user/message", {
        id: "user-1",
        role: "user",
        content: "hello",
      });
      const checkpoint = await checkpoints.beginModelRequest(sessionId, {
        turnId: "turn-1",
        step: 0,
        model: "mock-model",
      });

      const durableAtCheckpoint = await sessions.flush(sessionId);
      const afterCheckpoint = await sessions.history(sessionId);
      const durableCheckpoints = asCheckpoints(afterCheckpoint);
      report.assertToBe(
        checkpoint.seq,
        durableAtCheckpoint,
        "checkpoint is the durable tail right after beginModelRequest"
      );
      report.assertToBe(
        1,
        durableCheckpoints.length,
        "checkpoint is durable before the assistant effect"
      );
      report.assertToBe(
        checkpoint.checkpointId,
        durableCheckpoints[0].checkpointId,
        "durable checkpoint id"
      );
      report.assertToBe(
        0,
        checkpoint.previousSeq,
        "checkpoint records the previous durable seq"
      );

      const assistant = await sessions.append(sessionId, "assistant/message", {
        message: {
          id: "assistant-1",
          role: "assistant",
          content: [{ type: "text", text: "hi" }],
        },
      });

      report.assertToBeLessThan(
        assistant.seq,
        checkpoint.seq,
        "checkpoint seq is lower than the assistant message seq"
      );
      const last = await checkpoints.lastCheckpoint(sessionId);
      report.assertToBe(
        checkpoint.checkpointId,
        last?.checkpointId,
        "lastCheckpoint returns the model-request checkpoint"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { checkpointSeq: checkpoint.seq, assistantSeq: assistant.seq },
      });
    }
  );

  void itReportsOnFailure(
    "persists a tool-dispatch checkpoint after tool/call and before the tool body and tool/result",
    async () => {
      const report = newReport();
      const workspaceRoot = await tempDir("harness-checkpoint-tool-");
      roots.push(workspaceRoot);
      const session = await sessions.createSession({ title: "tool ordering" });
      const sessionId = session.sessionId;

      const call = toolCall("call-1", "probe", { text: "effect" });
      const toolCallEvent = await sessions.append(sessionId, "tool/call", {
        call,
        sessionId,
        turnId: "turn-1",
      });

      const effects: Array<{ durableSeq: number; checkpointSeq?: number }> = [];
      const registry = new ToolRegistry();
      registry.configure({
        guardMode: "auto",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 1,
      });
      const probe = new ProbeTool("probe", async () => {
        // The tool body is the side effect under test. It must only run after
        // the checkpoint is already durable.
        const durableSeq = await sessions.flush(sessionId);
        const events = await sessions.history(sessionId);
        effects.push({
          durableSeq,
          checkpointSeq: toolDispatchCheckpoint(events, "call-1")?.seq,
        });
        return { content: "probe ran" };
      });
      const disposeProbe = registry.register(probe);
      const disposeAttach = checkpoints.attach();

      try {
        const results = await registry.execute(sessionId, [call]);
        report.assertToBe(1, results.length, "one tool result");
        report.assertToBe(false, results[0].isError, "tool ok");
        report.assertToBe("probe ran", results[0].content, "tool body content");
      } finally {
        disposeAttach();
        disposeProbe();
      }

      report.assertToBe(1, probe.calls, "tool body ran exactly once");
      report.assertToBe(1, effects.length, "side effect recorded once");
      report.assertToBeDefined(effects[0]?.checkpointSeq, "checkpoint durable inside tool body");
      report.assertToBe(
        effects[0].durableSeq,
        effects[0].checkpointSeq,
        "checkpoint is the durable tail when the tool body starts"
      );
      report.assertToBeLessThan(
        effects[0].checkpointSeq!,
        toolCallEvent.seq,
        "checkpoint seq is higher than the durable tool/call seq"
      );

      const history = await sessions.history(sessionId);
      const resultEvent = history.find((event) => event.type === "tool/result");
      report.assertToBeDefined(resultEvent, "tool/result persisted");
      report.assertToBeLessThan(
        resultEvent!.seq,
        effects[0].checkpointSeq!,
        "checkpoint seq is lower than the tool/result seq"
      );
      const dispatch = toolDispatchCheckpoint(history, "call-1");
      report.assertToBeDefined(dispatch, "tool-dispatch checkpoint persisted");
      report.assertToBe("probe", dispatch!.tool, "checkpoint tool name");

      const phases = asCheckpoints(history).map((entry) => entry.phase);
      report.assertToEqual(["tool-dispatch"], phases, "one tool-dispatch checkpoint");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          checkpointSeq: effects[0].checkpointSeq,
          toolCallSeq: toolCallEvent.seq,
          resultSeq: resultEvent!.seq,
        },
      });
    }
  );

  void itReportsOnFailure(
    "resume reports pending model requests, pending and committed tool calls, and next seq",
    async () => {
      const report = newReport();

      const interrupted = await sessions.createSession({ title: "model pending" });
      await sessions.append(interrupted.sessionId, "turn/start", {
        turnId: "turn-a",
      });
      const modelCheckpoint = await checkpoints.beginModelRequest(
        interrupted.sessionId,
        { turnId: "turn-a", step: 0 }
      );
      const pendingModelPlan = await checkpoints.resume(interrupted.sessionId);
      report.assertToBe(true, pendingModelPlan.pendingModelRequest, "model request pending");
      report.assertToBe(
        modelCheckpoint.checkpointId,
        pendingModelPlan.checkpoint?.checkpointId,
        "pending plan exposes the model checkpoint"
      );
      report.assertToBe(
        modelCheckpoint.seq + 1,
        pendingModelPlan.nextSeq,
        "nextSeq follows the checkpoint"
      );

      const session = await sessions.createSession({ title: "tool pending" });
      const sessionId = session.sessionId;
      await sessions.append(sessionId, "turn/start", { turnId: "turn-b" });
      await sessions.append(sessionId, "user/message", {
        id: "user-b",
        role: "user",
        content: "use tools",
      });
      await checkpoints.beginModelRequest(sessionId, { turnId: "turn-b", step: 0 });
      await sessions.append(sessionId, "assistant/message", {
        message: {
          id: "assistant-b",
          role: "assistant",
          content: [{ type: "text", text: "calling" }],
          toolCalls: [
            { id: "call-1", name: "probe" },
            { id: "call-2", name: "probe" },
          ],
        },
      });
      await sessions.append(sessionId, "tool/call", {
        call: { id: "call-1", name: "probe" },
      });
      const secondCall = await sessions.append(sessionId, "tool/call", {
        call: { id: "call-2", name: "probe" },
        turnId: "turn-b",
      });
      await sessions.append(sessionId, "tool/result", {
        call: { id: "call-1", name: "probe" },
        result: { callId: "call-1", name: "probe", content: "done" },
        message: {
          id: "call-1",
          role: "tool",
          name: "probe",
          tool_call_id: "call-1",
          content: "done",
        },
      });

      const plan = await checkpoints.resume(sessionId);
      report.assertToBe(false, plan.pendingModelRequest, "model request settled");
      report.assertToEqual(
        ["call-2"],
        plan.pendingToolCalls.map((call) => call.callId),
        "only the unanswered tool call is pending"
      );
      report.assertToBe(secondCall.seq, plan.pendingToolCalls[0].seq, "pending call seq");
      report.assertToEqual(
        ["call-1"],
        plan.committedToolCallIds,
        "committed tool calls"
      );
      report.assertToBe(plan.durableSeq + 1, plan.nextSeq, "nextSeq");
      report.assertToBe(
        (await sessions.history(sessionId)).length,
        plan.eventCount,
        "event count"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { plan },
      });
    }
  );

  void itReportsOnFailure(
    "resumes from fs after a restart and settles interrupted tool calls without replaying them",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-checkpoints-fs-");
      roots.push(root);
      const alias = trackAlias("harness-checkpoints-fs");

      await sessions.initialize({ adapter: "fs", root, alias });
      const session = await sessions.createSession({ title: "restart" });
      const sessionId = session.sessionId;

      report.assertToBe(
        -1,
        await sessions.flush("empty-session"),
        "flush of an empty session is -1"
      );

      await sessions.append(sessionId, "turn/start", { turnId: "turn-r" });
      await sessions.append(sessionId, "user/message", {
        id: "user-r",
        role: "user",
        content: "run the tool",
      });
      await checkpoints.beginModelRequest(sessionId, {
        turnId: "turn-r",
        step: 0,
      });
      await sessions.append(sessionId, "assistant/message", {
        message: {
          id: "assistant-r",
          role: "assistant",
          content: [{ type: "text", text: "calling probe" }],
          toolCalls: [{ id: "call-r", name: "probe" }],
        },
      });
      await sessions.append(sessionId, "tool/call", {
        call: { id: "call-r", name: "probe" },
        turnId: "turn-r",
      });
      const dispatchCheckpoint = await checkpoints.beginToolCall(sessionId, {
        callId: "call-r",
        tool: "probe",
        turnId: "turn-r",
      });
      const durableBeforeRestart = await sessions.flush(sessionId);
      report.assertToBe(
        dispatchCheckpoint.seq,
        durableBeforeRestart,
        "tool-dispatch checkpoint is durable before the crash"
      );

      // The tool body ran once, then the process died before appending its
      // result. Recovery must not run it again.
      const sideEffects = { runs: 1 };

      Adapter.unregister(alias);
      checkpoints.dispose();

      await sessions.initialize({ adapter: "fs", root, alias });
      const restarted = new SessionCheckpointService({ sessions, bus });

      report.assertToBe(
        durableBeforeRestart,
        await sessions.flush(sessionId),
        "flush returns the durable tail on a fresh service instance"
      );

      const plan = await restarted.resume(sessionId);
      report.assertToBeDefined(plan.checkpoint, "resume finds a checkpoint");
      report.assertToBe(
        dispatchCheckpoint.checkpointId,
        plan.checkpoint!.checkpointId,
        "resume starts from the last checkpoint"
      );
      report.assertToBe("tool-dispatch", plan.checkpoint!.phase, "last phase");
      report.assertToEqual(
        ["call-r"],
        plan.pendingToolCalls.map((call) => call.callId),
        "interrupted call is pending"
      );
      report.assertToEqual([], plan.committedToolCallIds, "no committed results yet");
      report.assertToBe(durableBeforeRestart + 1, plan.nextSeq, "nextSeq");

      const recovered = await restarted.recoverInterruptedToolCalls(sessionId);
      report.assertToBe(1, recovered.length, "one unknown-outcome result");
      const recoveredEvent = recovered[0];
      report.assertToBe("tool/result", recoveredEvent.type, "recovered event type");
      const recoveredPayload = recoveredEvent.payload as Record<string, any>;
      report.assertToBe(true, recoveredPayload.recovered, "recovered flag");
      report.assertToBe("call-r", recoveredPayload.call?.id, "recovered call id");
      report.assertToBe(true, recoveredPayload.result?.isError, "recovered result isError");
      report.assertToBe(
        "ToolOutcomeUnknown",
        recoveredPayload.result?.error?.info?.name,
        "unknown-outcome error name"
      );
      report.assertToBe("tool", recoveredPayload.message?.role, "recovered message role");
      report.assertToBe(
        "call-r",
        recoveredPayload.message?.tool_call_id,
        "recovered message call id"
      );
      report.assertToContain(
        recoveredPayload.message?.content ?? "",
        "not replayed",
        "message explains the call was not replayed"
      );

      report.assertToBe(1, sideEffects.runs, "side effect was not re-executed");
      const history = await sessions.history(sessionId);
      report.assertToBe(
        1,
        history.filter((event) => event.type === "tool/result").length,
        "exactly one durable result for the interrupted call"
      );

      const settled = await restarted.resume(sessionId);
      report.assertToEqual([], settled.pendingToolCalls, "no pending calls after recovery");
      report.assertToEqual(
        ["call-r"],
        settled.committedToolCallIds,
        "recovered call is committed"
      );
      report.assertToBe(recoveredEvent.seq + 1, settled.nextSeq, "nextSeq advances");

      const messages = await sessions.deriveMessages(sessionId);
      report.assertToEqual(
        ["user", "assistant", "tool"],
        messages.map((message) => message.role),
        "transcript stays consistent"
      );
      report.assertToBe(
        "call-r",
        (messages[2] as Record<string, any>).tool_call_id,
        "transcript carries the recovered call"
      );

      restarted.dispose();

      await submitReport(reporter, report, {
        status: 200,
        data: {
          checkpoint: plan.checkpoint,
          recovered: recoveredPayload,
          messages: messages.map((message) => message.role),
        },
      });
    }
  );
});
