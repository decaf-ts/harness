import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { AgenticRunService } from "../../../../src/backend/core/agentic/AgenticRunService";
import { AgenticRunError } from "../../../../src/backend/core/agentic/errors";
import type { AgenticRunEventFrame } from "../../../../src/backend/core/agentic/types";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { Tool, type ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import type { PermissionPresetService } from "../../../../src/backend/core/interaction/PermissionPresetService";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { waitFor } from "../../../unit/core/tools/support";
import {
  bootHarness,
  resetHarnessProcessState,
  serverUrl,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-task-run-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-task-run-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.HARNESS__AUTH__TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

class CountTool extends Tool {
  readonly name = "count_step";
  readonly description = "Counts one step";
  readonly parameters = { type: "object", properties: {} };
  calls = 0;

  async execute(
    _args: Record<string, any>,
    _context: ToolExecutionContext
  ): Promise<{ content: string }> {
    this.calls += 1;
    return { content: "counted" };
  }
}

describe("an agentic run of a task", () => {
  let server: HarnessServer;
  let runs: AgenticRunService;
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let permissions: PermissionPresetService;
  let mock: MockLlmService;
  let tool: CountTool;
  let disposeTool: () => void;

  async function createAgent(extra: Record<string, any> = {}) {
    return profiles.create({
      name: "Worker",
      persona: "Works on one task.",
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "task-run" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
    });
    serverUrl(server);
    runs = Service.get<AgenticRunService>("harness-agentic-runs");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    sessions = Service.get<SessionLogService>("harness-sessions");
    permissions = Service.get<PermissionPresetService>("harness-permissions");
    mock = Service.get<MockLlmService>("harness-llm-mock");
    tool = new CountTool();
    disposeTool = Service.get<ToolRegistry>("harness-tools").register(tool);
  });

  afterAll(async () => {
    disposeTool?.();
    await server?.close();
    resetHarnessProcessState();
  });

  it("a run of a task takes no limit of steps", async () => {
    const agent = await createAgent();
    for (let index = 0; index < 9; index += 1) {
      mock.enqueue({
        toolCalls: [
          { id: `call-${index}`, name: "count_step", arguments: "{}" },
        ],
        finishReason: "tool_calls",
      });
    }
    mock.enqueue({ text: "All done.\nSTATUS: DONE", finishReason: "stop" });
    const taskId = randomUUID();
    const view = await runs.start({
      rootAgentId: agent.id,
      prompt: "Work the task.",
      taskId,
      wait: true,
    });
    expect(view.status).toBe("done");
    expect(view.content).toContain("STATUS: DONE");
    expect(tool.calls).toBeGreaterThanOrEqual(9);
  });

  it("its conversation has origin agentic, its task and its parent, and is not wider than it", async () => {
    const parent = await sessions.createSession({ title: "The asker" });
    await permissions.select(parent.sessionId, "workspace-write");
    const agent = await createAgent({ approvalMode: "full" });
    mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
    const taskId = randomUUID();
    const view = await runs.start({
      rootAgentId: agent.id,
      prompt: "Work it.",
      taskId,
      parentSessionId: parent.sessionId,
      wait: true,
    });
    const session = await sessions.getSession(view.rootSessionId);
    expect(session.origin).toBe("agentic");
    expect(session.taskId).toBe(taskId);
    expect(session.parentSessionId).toBe(parent.sessionId);
    const effective = await permissions.effective(view.rootSessionId);
    expect(effective.preset).toBe("workspace-write");
  });

  it("continues in the same conversation, and the same message id runs once", async () => {
    const agent = await createAgent();
    mock.enqueue({ text: "First.\nSTATUS: DONE", finishReason: "stop" });
    const taskId = randomUUID();
    const started = await runs.start({
      rootAgentId: agent.id,
      prompt: "First turn.",
      taskId,
      wait: true,
    });
    mock.enqueue({ text: "Second.\nSTATUS: DONE", finishReason: "stop" });
    const continuing = await runs.continueRun(started.runId, {
      prompt: "Second turn.",
      messageId: "message-1",
      source: { kind: "task", taskId },
    });
    expect(continuing.rootSessionId).toBe(started.rootSessionId);
    await waitFor(
      async () => runs.get(started.runId),
      (view) => view.status === "done" && view.turn === 2,
      10_000
    );
    const before = await sessions.history(started.runId);
    expect(
      before.filter((event) => event.type === "agentic/run-continue")
    ).toHaveLength(1);
    expect(
      before.some(
        (event) =>
          event.type === "user/message" &&
          event.payload?.id === "message-1" &&
          event.payload?.source?.kind === "task"
      )
    ).toBe(true);

    const again = await runs.continueRun(started.runId, {
      prompt: "Second turn.",
      messageId: "message-1",
      source: { kind: "task", taskId },
    });
    const after = await sessions.history(started.runId);
    expect(after.length).toBe(before.length);
    expect(again.turn).toBe(2);
  });

  it("two continues at the same time: one runs, the other gets 409", async () => {
    const agent = await createAgent();
    mock.enqueue({ text: "First.\nSTATUS: DONE", finishReason: "stop" });
    const taskId = randomUUID();
    const started = await runs.start({
      rootAgentId: agent.id,
      prompt: "First.",
      taskId,
      wait: true,
    });
    mock.enqueue({ text: "Second.\nSTATUS: DONE", finishReason: "stop" });
    const results = await Promise.allSettled([
      runs.continueRun(started.runId, {
        prompt: "One.",
        messageId: "parallel-1",
        source: { kind: "task", taskId },
      }),
      runs.continueRun(started.runId, {
        prompt: "Two.",
        messageId: "parallel-2",
        source: { kind: "task", taskId },
      }),
    ]);
    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(AgenticRunError);
    expect(rejected[0].reason.agenticCode).toBe("BUSY");
    expect(rejected[0].reason.code).toBe(409);
    await waitFor(
      async () => runs.get(started.runId),
      (view) => view.status === "done" && view.turn === 2,
      10_000
    );
  });

  it("a run read again after a restart still has its task and its turn", async () => {
    const agent = await createAgent();
    mock.enqueue({ text: "First.\nSTATUS: DONE", finishReason: "stop" });
    const taskId = randomUUID();
    const started = await runs.start({
      rootAgentId: agent.id,
      prompt: "First.",
      taskId,
      wait: true,
    });
    mock.enqueue({ text: "Second.\nSTATUS: DONE", finishReason: "stop" });
    await runs.continueRun(started.runId, {
      prompt: "Second.",
      messageId: "restart-1",
      source: { kind: "task", taskId },
    });
    await waitFor(
      async () => runs.get(started.runId),
      (view) => view.status === "done" && view.turn === 2,
      10_000
    );
    (runs as any).active.clear();
    const read = await runs.get(started.runId);
    expect(read.taskId).toBe(taskId);
    expect(read.turn).toBe(2);
    expect(read.status).toBe("done");
  });

  it("a run goes on for another task, and its cost, its view and its session have that task", async () => {
    const agent = await createAgent();
    const firstTask = randomUUID();
    const secondTask = randomUUID();
    mock.enqueue({
      text: "First.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 20, outputTokens: 10 },
    });
    const started = await runs.start({
      rootAgentId: agent.id,
      prompt: "First task.",
      taskId: firstTask,
      wait: true,
    });
    mock.enqueue({
      text: "Second.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 30, outputTokens: 5 },
    });
    await runs.continueRun(started.runId, {
      prompt: "Second task.",
      messageId: "another-task-1",
      source: { kind: "task", taskId: secondTask },
    });
    await waitFor(
      async () => runs.get(started.runId),
      (view) => view.status === "done" && view.turn === 2,
      10_000
    );
    const view = await runs.get(started.runId);
    expect(view.taskId).toBe(secondTask);
    expect(view.rootSessionId).toBe(started.rootSessionId);
    const session = await sessions.getSession(started.rootSessionId);
    expect(session.taskId).toBe(secondTask);
    const history = await sessions.history(started.runId);
    const continues = history.filter(
      (event) => event.type === "agentic/run-continue"
    );
    expect(continues).toHaveLength(1);
    expect(continues[0].payload?.taskId).toBe(secondTask);
    const rows = Service.get<any>("harness-cost")
      .rows()
      .filter((entry: any) => entry.runId === started.runId);
    expect(new Set(rows.map((row: any) => row.taskId))).toEqual(
      new Set([firstTask, secondTask])
    );
  });

  it("read again after a restart it has the last task", async () => {
    const agent = await createAgent();
    const firstTask = randomUUID();
    const secondTask = randomUUID();
    mock.enqueue({ text: "First.\nSTATUS: DONE", finishReason: "stop" });
    const started = await runs.start({
      rootAgentId: agent.id,
      prompt: "First task.",
      taskId: firstTask,
      wait: true,
    });
    mock.enqueue({ text: "Second.\nSTATUS: DONE", finishReason: "stop" });
    await runs.continueRun(started.runId, {
      prompt: "Second task.",
      messageId: "last-task-1",
      source: { kind: "task", taskId: secondTask },
    });
    await waitFor(
      async () => runs.get(started.runId),
      (view) => view.status === "done" && view.turn === 2,
      10_000
    );
    (runs as any).active.clear();
    const read = await runs.get(started.runId);
    expect(read.taskId).toBe(secondTask);
    expect(read.turn).toBe(2);
    expect(read.status).toBe("done");
    const session = await sessions.getSession(started.rootSessionId);
    expect(session.taskId).toBe(secondTask);
  });

  it("the stream of a continued run ends at the last end", async () => {
    const agent = await createAgent();
    mock.enqueue({ text: "First.\nSTATUS: DONE", finishReason: "stop" });
    const taskId = randomUUID();
    const started = await runs.start({
      rootAgentId: agent.id,
      prompt: "First.",
      taskId,
      wait: true,
    });
    mock.enqueue({ text: "Second.\nSTATUS: DONE", finishReason: "stop" });
    await runs.continueRun(started.runId, {
      prompt: "Second.",
      messageId: "stream-1",
      source: { kind: "task", taskId },
    });
    await waitFor(
      async () => runs.get(started.runId),
      (view) => view.status === "done" && view.turn === 2,
      10_000
    );
    const frames: AgenticRunEventFrame[] = [];
    await new Promise<void>((resolve, reject) => {
      runs.streamFrom(started.runId, undefined).subscribe({
        next: (frame) => frames.push(frame),
        complete: () => resolve(),
        error: reject,
      });
    });
    const ends = frames
      .map((frame, index) => ({ frame, index }))
      .filter(({ frame }) => frame.type === "agentic/run-end");
    expect(ends).toHaveLength(2);
    expect(frames.some((frame) => frame.type === "agentic/run-continue")).toBe(
      true
    );
    const lastEnd = ends[ends.length - 1];
    expect(
      frames
        .slice(lastEnd.index + 1)
        .some((frame) => frame.type === "agentic/run-end")
    ).toBe(false);
    expect(frames[frames.length - 1].type).toBe("agentic/run-end");
  });

  it("a cost row has the task", async () => {
    const agent = await createAgent();
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 20, outputTokens: 10 },
    });
    const taskId = randomUUID();
    const view = await runs.start({
      rootAgentId: agent.id,
      prompt: "Cost me.",
      taskId,
      wait: true,
    });
    const rows = Service.get<any>("harness-cost").rows();
    const row = rows.find(
      (entry: any) => entry.runId === view.runId && entry.taskId === taskId
    );
    expect(row, JSON.stringify(rows)).toBeTruthy();
    expect(row.taskId).toBe(taskId);
  });

  it("15: the stream of a run cut after a continue completes", async () => {
    const agent = await createAgent();
    mock.enqueue({ text: "First.\nSTATUS: DONE", finishReason: "stop" });
    const taskId = randomUUID();
    const started = await runs.start({
      rootAgentId: agent.id,
      prompt: "First.",
      taskId,
      wait: true,
    });
    await sessions.append(started.runId, "agentic/run-continue", {
      runId: started.runId,
      startedAt: Date.now(),
    });
    const frames: AgenticRunEventFrame[] = [];
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("streamFrom did not complete")),
        3_000
      );
      runs.streamFrom(started.runId, undefined).subscribe({
        next: (frame) => frames.push(frame),
        error: (error) => {
          clearTimeout(timer);
          reject(error);
        },
        complete: () => {
          clearTimeout(timer);
          resolve();
        },
      });
    });
    expect(frames.some((frame) => frame.type === "agentic/run-continue")).toBe(
      true
    );
  });

  it("16: a run whose child wrote last keeps the newest time", async () => {
    const agent = await createAgent();
    const runId = `agentic-${randomUUID()}`;
    const childId = `agentic-child-${randomUUID()}`;
    await sessions.createSession({ sessionId: runId, title: "Root" });
    await sessions.createSession({
      sessionId: childId,
      title: "Child",
      parentSessionId: runId,
    });
    await sessions.append(runId, "agentic/run-start", {
      runId,
      rootSessionId: runId,
      rootAgentId: agent.id,
      prompt: "Root prompt",
      budget: {
        maxDepth: 1,
        maxChildren: 1,
        maxSteps: 1,
        maxTokens: 100,
        maxOutputTokensPerCall: 100,
      },
      session: {
        sessionId: runId,
        parentSessionId: null,
        agentId: agent.id,
        label: "Root",
        depth: 0,
      },
      startedAt: Date.now(),
    });
    await sessions.append(runId, "agentic/delegate", {
      runId,
      childSessionId: childId,
      agentId: agent.id,
      label: "Child",
      depth: 1,
    });
    const rootLast = (await sessions.history(runId)).at(-1)!.ts;
    await new Promise((resolve) => setTimeout(resolve, 15));
    const childEvent = await sessions.append(childId, "agentic/child-end", {
      runId,
      childSessionId: childId,
      agentId: agent.id,
      label: "Child",
      depth: 1,
      status: "done",
      content: "Child done",
    });
    expect(childEvent.ts).toBeGreaterThan(rootLast);
    const view = await runs.get(runId);
    expect(view.updatedAt).toBe(childEvent.ts);
  });

  it("the stop of the parent leaves the conversation of a task running, and stops an ordinary subagent", async () => {
    const parent = await sessions.createSession({ title: "Stopper" });
    const taskSession = await sessions.createSession({
      title: "Task conversation",
      parentSessionId: parent.sessionId,
      origin: "agentic",
      taskId: randomUUID(),
    });
    const belowTask = await sessions.createSession({
      title: "Below the task",
      parentSessionId: taskSession.sessionId,
      origin: "agentic",
    });
    const subagent = await sessions.createSession({
      title: "Ordinary subagent",
      parentSessionId: parent.sessionId,
      origin: "subagent",
    });
    const taskController = new AbortController();
    const belowController = new AbortController();
    const subagentController = new AbortController();
    const releaseTask = sessions.beginTurn(taskSession.sessionId, taskController, "t1");
    const releaseBelow = sessions.beginTurn(belowTask.sessionId, belowController, "t2");
    const releaseSubagent = sessions.beginTurn(
      subagent.sessionId,
      subagentController,
      "s1"
    );
    try {
      const aborted = await sessions.cancelDelegatedTurns(parent.sessionId);
      expect(aborted).toBe(1);
      expect(subagentController.signal.aborted).toBe(true);
      expect(taskController.signal.aborted).toBe(false);
      expect(belowController.signal.aborted).toBe(false);
    } finally {
      releaseTask();
      releaseBelow();
      releaseSubagent();
    }
  });
});
