import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, ModelService, Repository, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { ScheduleError } from "../../../../src/backend/core/schedule/errors";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import "../../../../src/backend/core/interaction/PermissionPresetService";
import "../../../../src/backend/core/studio/AgentProfileService";
import "../../../../src/backend/core/workflow/WorkflowService";
import { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import {
  Workflow,
  WorkflowRun,
  WorkflowTriggerEvent,
  WorkflowTriggerRow,
  WorkflowVersion,
} from "../../../../src/backend/core/workflow/models";
import { WORKFLOW_RUN_CHANNEL } from "../../../../src/backend/core/workflow/events";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import type { LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/LlmService";
import { waitFor } from "../../../unit/core/tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const HOUR = 3_600_000;

const SERVICE_KEYS = [
  "harness-workflows",
  "harness-workflow-triggers",
  "harness-agent-profiles",
  "harness-cost",
  "harness-permissions",
  "harness-event-bus",
];

const MODELS = [
  Workflow,
  WorkflowVersion,
  WorkflowRun,
  WorkflowTriggerRow,
  WorkflowTriggerEvent,
];

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function resetCaches(): void {
  const cache = (Injectables.getRegistry() as unknown as RegistryCache).cache;
  for (const key of SERVICE_KEYS) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache?: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) {
    if (key.startsWith("harness_")) delete repositories[key];
  }
  for (const model of MODELS) {
    try {
      const service = ModelService.forModel(model) as unknown as {
        _repository?: unknown;
      };
      service._repository = undefined;
    } catch {
      // A model not bound yet stays so.
    }
  }
}

interface GateUnit {
  alias: string;
  root: string;
  clock: { now: number };
  workflows: WorkflowService;
  schedules: ScheduleService;
  sessions: SessionLogService;
  restart(): Promise<void>;
  dispose(): Promise<void>;
}

async function bootOn(
  alias: string,
  root: string,
  clock: { now: number }
): Promise<{
  workflows: WorkflowService;
  schedules: ScheduleService;
  sessions: SessionLogService;
}> {
  resetCaches();
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "fs", alias, root, watch: false });
  Adapter.setCurrent(alias);
  const workflows = Service.get<WorkflowService>("harness-workflows");
  const schedules = new ScheduleService();
  schedules.initialize(
    { sessions },
    { alias, autoStart: false, now: () => clock.now }
  );
  schedules.useWorkflows({
    due: async () => undefined,
    gateDue: (input) => workflows.gateDue(input),
  });
  return { workflows, schedules, sessions };
}

async function bootUnit(prefix: string): Promise<GateUnit> {
  const alias = `${prefix}-${randomUUID()}`;
  const root = mkdtempSync(join(tmpdir(), "harness-workflow-gate-"));
  const clock = { now: Date.now() };
  const started = await bootOn(alias, root, clock);
  const unit: GateUnit = {
    alias,
    root,
    clock,
    workflows: started.workflows,
    schedules: started.schedules,
    sessions: started.sessions,
    async restart(): Promise<void> {
      const adapter = Adapter.get(alias) as unknown as {
        shutdown?: () => Promise<void>;
      };
      await unit.schedules.dispose();
      await adapter.shutdown?.();
      Adapter.unregister(alias);
      const next = await bootOn(alias, root, clock);
      unit.workflows = next.workflows;
      unit.schedules = next.schedules;
      unit.sessions = next.sessions;
    },
    async dispose(): Promise<void> {
      const adapter = Adapter.get(alias) as unknown as {
        shutdown?: () => Promise<void>;
      };
      await unit.schedules.dispose();
      await adapter.shutdown?.();
      Adapter.unregister(alias);
      rmSync(root, { recursive: true, force: true });
      resetCaches();
    },
  };
  return unit;
}

const units: GateUnit[] = [];

async function unit(prefix: string): Promise<GateUnit> {
  const booted = await bootUnit(prefix);
  units.push(booted);
  return booted;
}

afterEach(async () => {
  while (units.length) await units.pop()!.dispose();
});

function scheduleId(runId: string, nodeId: string): string {
  const short = createHash("sha256").update(nodeId).digest("hex").slice(0, 8);
  return `gate-${runId}-${short}`;
}

function gateDocument(
  config: Record<string, unknown>,
  options: { failedRoute?: boolean } = {}
): WorkflowDocument {
  const nodes: WorkflowDocument["nodes"] = [
    { id: "trigger", kind: "trigger" },
    {
      id: "gate",
      kind: "human",
      label: "Release",
      options: ["approve", "reject"],
      ...(Object.keys(config).length ? { config } : {}),
    },
    { id: "notify", kind: "notify", message: "done: {{last}}" },
  ];
  const edges: WorkflowDocument["edges"] = [
    { from: "trigger", to: "gate" },
    { from: "gate", to: "notify" },
  ];
  if (options.failedRoute) {
    nodes.push({ id: "late", kind: "notify", message: "late: {{last}}" });
    edges.push({ from: "gate", to: "late", branch: "failed" });
  }
  return { nodes, edges, entry: "trigger" };
}

async function startGate(
  u: GateUnit,
  config: Record<string, unknown>,
  options: {
    failedRoute?: boolean;
    wait?: boolean;
    llm?: LlmServiceLike;
  } = {}
) {
  const created = await u.workflows.create({
    name: "Gate flow",
    document: gateDocument(config, options),
  });
  const view = await u.workflows.run(
    created.id,
    { input: "go", ...(options.wait === false ? { wait: false } : {}) },
    options.llm ? { llm: options.llm } : {}
  );
  return { workflowId: created.id, run: view };
}

function reply(text: string): LlmResponse {
  return {
    message: { id: "m", role: "assistant", content: text },
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    finishReason: "stop",
    logprobs: [],
  };
}

function slowLlm(): { llm: LlmServiceLike; release: () => void; calls: () => number } {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const stream = vi.fn(async (_request: LlmRequest, onChunk: any) => {
    calls += 1;
    await gate;
    onChunk({ type: "text-delta", text: "llm-output" });
    return reply("llm-output");
  });
  return {
    llm: { provider: "deepseek", modelName: "deepseek-chat", stream } as LlmServiceLike,
    release: () => release(),
    calls: () => calls,
  };
}

async function rejectNotFound(promise: Promise<unknown>): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught
  );
  expect(error).toBeInstanceOf(ScheduleError);
  expect((error as ScheduleError).reason).toBe("SCHEDULE_NOT_FOUND");
}

const COMPUTER = { id: "computer", name: "This computer" };

describe("a gate with a time and more than one approval", () => {
  it("a late gate reminds once and goes on waiting", async () => {
    const u = await unit("gate-remind");
    const bus = Service.get<EventBus>("harness-event-bus");
    const liveLate: Array<Record<string, unknown>> = [];
    const stop = bus.register(
      WORKFLOW_RUN_CHANNEL,
      "emit",
      (frame: Record<string, unknown>) => {
        if (frame?.type === "workflow/gate-late") liveLate.push(frame);
      }
    );
    try {
      const { run } = await startGate(u, { deadlineHours: 0.5 });
      expect(run.status).toBe("awaiting_human");
      const gate = run.gates?.[0];
      expect(gate?.nodeId).toBe("gate");
      expect(gate?.needed).toBe(1);
      expect(gate?.due).toBeDefined();
      expect(gate!.due! - gate!.since).toBe(Math.round(0.5 * HOUR));
      expect(gate?.approvals).toEqual([]);
      expect(await u.schedules.list()).toEqual([]);
      const id = scheduleId(run.id, "gate");
      const row = await u.schedules.get(id);
      expect(row.timing).toEqual({ kind: "at", at: gate!.due });
      expect(row.target).toEqual({ kind: "gate", runId: run.id, nodeId: "gate" });

      u.clock.now = gate!.due!;
      const first = await u.schedules.deliverDue(gate!.due!, { await: true });
      expect(first.delivered).toBe(1);

      const late = await u.workflows.getRun(run.id);
      expect(late.status).toBe("awaiting_human");
      expect(late.gates?.[0]?.late).toBe(true);
      const events = (await u.workflows.listRunEvents(run.id)).filter(
        (event) => event.type === "workflow/gate-late"
      );
      expect(events).toHaveLength(1);
      expect(events[0].payload).toMatchObject({
        nodeId: "gate",
        label: "Release",
        since: gate!.since,
      });
      expect(liveLate).toHaveLength(1);

      u.clock.now = gate!.due! + 1000;
      const again = await u.schedules.deliverDue(gate!.due! + 1000, {
        await: true,
      });
      expect(again.delivered).toBe(0);
      expect(
        (await u.workflows.listRunEvents(run.id)).filter(
          (event) => event.type === "workflow/gate-late"
        )
      ).toHaveLength(1);

      const approved = await u.workflows.resume(
        run.id,
        { nodeId: "gate", decision: "approve" },
        { by: COMPUTER }
      );
      expect(approved.status).toBe("succeeded");
      await rejectNotFound(u.schedules.get(id));
    } finally {
      stop();
    }
  });

  it("a late gate refuses, by its route or ending the run", async () => {
    const u = await unit("gate-reject");

    const routed = await startGate(
      u,
      { deadlineHours: 0.5, onDeadline: "reject" },
      { failedRoute: true }
    );
    const routedDue = routed.run.gates![0].due!;
    u.clock.now = routedDue;
    const delivered = await u.schedules.deliverDue(routedDue, { await: true });
    expect(delivered.delivered).toBe(1);
    const afterRoute = await u.workflows.getRun(routed.run.id);
    expect(afterRoute.status).toBe("succeeded");
    const gateResult = afterRoute.results.find((entry) => entry.nodeId === "gate");
    expect(gateResult?.status).toBe("failed");
    expect(gateResult?.error).toBe("Nobody answered in 0.5 hours");
    const lateResult = afterRoute.results.find((entry) => entry.nodeId === "late");
    expect(lateResult?.status).toBe("succeeded");
    await rejectNotFound(u.schedules.get(scheduleId(routed.run.id, "gate")));

    const ended = await startGate(u, {
      deadlineHours: 0.5,
      onDeadline: "reject",
    });
    const endedDue = ended.run.gates![0].due!;
    u.clock.now = endedDue;
    await u.schedules.deliverDue(endedDue, { await: true });
    const blocked = await u.workflows.getRun(ended.run.id);
    expect(blocked.status).toBe("blocked");
    expect(blocked.error).toBe("Nobody answered in 0.5 hours");
    expect(blocked.results.find((entry) => entry.nodeId === "gate")?.status).toBe(
      "blocked"
    );
    expect(blocked.results.find((entry) => entry.nodeId === "notify")).toBeUndefined();
    await rejectNotFound(u.schedules.get(scheduleId(ended.run.id, "gate")));
  });

  it("the time is kept over a restart and delivered once", async () => {
    const u = await unit("gate-restart");
    const { run } = await startGate(u, { deadlineHours: 2 });
    const due = run.gates![0].due!;
    const since = run.gates![0].since;
    const id = scheduleId(run.id, "gate");

    await u.restart();

    const afterRestart = await u.workflows.getRun(run.id);
    expect(afterRestart.status).toBe("awaiting_human");
    expect(afterRestart.gates?.[0]?.due).toBe(due);
    expect(afterRestart.gates?.[0]?.since).toBe(since);
    expect((await u.schedules.get(id)).timing).toEqual({ kind: "at", at: due });

    const missed = due + 5 * 60_000;
    u.clock.now = missed;
    const tick = await u.schedules.deliverDue(missed, { await: true });
    expect(tick.delivered).toBe(1);

    const late = await u.workflows.getRun(run.id);
    expect(late.status).toBe("awaiting_human");
    expect(late.gates?.[0]?.late).toBe(true);
    expect(
      (await u.workflows.listRunEvents(run.id)).filter(
        (event) => event.type === "workflow/gate-late"
      )
    ).toHaveLength(1);

    u.clock.now = due + 10 * 60_000;
    const again = await u.schedules.deliverDue(due + 10 * 60_000, {
      await: true,
    });
    expect(again.delivered).toBe(0);
    expect(
      (await u.workflows.listRunEvents(run.id)).filter(
        (event) => event.type === "workflow/gate-late"
      )
    ).toHaveLength(1);
  });

  it("an answered or cancelled gate leaves no schedule", async () => {
    const u = await unit("gate-clear");

    const answered = await startGate(u, { deadlineHours: 1 });
    const answeredId = scheduleId(answered.run.id, "gate");
    expect((await u.schedules.get(answeredId)).status).toBe("active");
    const approved = await u.workflows.resume(
      answered.run.id,
      { nodeId: "gate", decision: "approve" },
      { by: COMPUTER }
    );
    expect(approved.status).toBe("succeeded");
    await rejectNotFound(u.schedules.get(answeredId));

    const cancelled = await startGate(u, { deadlineHours: 1 });
    const cancelledId = scheduleId(cancelled.run.id, "gate");
    expect((await u.schedules.get(cancelledId)).status).toBe("active");
    const result = await u.workflows.cancelRun(cancelled.run.id, "stop");
    expect(result.cancelled).toBe(true);
    await rejectNotFound(u.schedules.get(cancelledId));

    const removed = await startGate(u, { deadlineHours: 1 });
    const removedId = scheduleId(removed.run.id, "gate");
    expect((await u.schedules.get(removedId)).status).toBe("active");
    await u.workflows.remove(removed.workflowId);
    const gone = await u.workflows.getRun(removed.run.id);
    expect(gone.status).toBe("cancelled");
    await rejectNotFound(u.schedules.get(removedId));
  });

  it("it opens with the number of approvals, each from another place", async () => {
    const u = await unit("gate-approvals");
    const { run } = await startGate(u, { approvals: 2 });
    expect(run.status).toBe("awaiting_human");
    expect(run.gates?.[0]?.needed).toBe(2);
    expect(run.gates?.[0]?.due).toBeUndefined();
    expect(run.gates?.[0]?.approvals).toEqual([]);

    const first = await u.workflows.resume(
      run.id,
      { nodeId: "gate", decision: "approve" },
      { by: COMPUTER }
    );
    expect(first.status).toBe("awaiting_human");
    expect(first.gates?.[0]?.approvals).toHaveLength(1);
    expect(first.gates?.[0]?.approvals[0].name).toBe("This computer");
    expect(first.gates?.[0]?.mine).toBe(true);
    const seenByDevice = await u.workflows.getRunFor(run.id, "device-1");
    expect(seenByDevice.gates?.[0]?.mine).toBe(false);

    const again = await u.workflows
      .resume(run.id, { nodeId: "gate", decision: "approve" }, { by: COMPUTER })
      .then(
        () => undefined,
        (error: unknown) => error
      );
    expect((again as { code?: number } | undefined)?.code).toBe(409);
    expect((again as { message?: string } | undefined)?.message).toContain(
      "This device already approved"
    );
    const stillOne = await u.workflows.getRun(run.id);
    expect(stillOne.gates?.[0]?.approvals).toHaveLength(1);

    const second = await u.workflows.resume(
      run.id,
      { nodeId: "gate", decision: "approve" },
      { by: { id: "device-1", name: "Phone" } }
    );
    expect(second.status).toBe("succeeded");
    expect(second.gates).toBeUndefined();
    expect(second.results.find((entry) => entry.nodeId === "notify")?.status).toBe(
      "succeeded"
    );
  });

  it("two approvals at the same time are both counted", async () => {
    const u = await unit("gate-concurrent");
    const { run } = await startGate(u, { approvals: 2 });
    const [one, two] = await Promise.all([
      u.workflows.resume(
        run.id,
        { nodeId: "gate", decision: "approve" },
        { by: COMPUTER }
      ),
      u.workflows.resume(
        run.id,
        { nodeId: "gate", decision: "approve" },
        { by: { id: "device-1", name: "Phone" } }
      ),
    ]);
    expect([one.status, two.status].includes("succeeded")).toBe(true);
    const done = await u.workflows.getRun(run.id);
    expect(done.status).toBe("succeeded");
    expect(done.results.find((entry) => entry.nodeId === "gate")?.status).toBe(
      "succeeded"
    );
  });

  it("an approval given while another path works is still there after that path ends", async () => {
    const u = await unit("gate-live");
    const slow = slowLlm();
    const created = await u.workflows.create({
      name: "Parallel gate",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "parallel", kind: "parallel" },
          {
            id: "gate",
            kind: "human",
            label: "Release",
            options: ["approve", "reject"],
            config: { approvals: 2 },
          },
          {
            id: "llm",
            kind: "llm",
            prompt: "Work {{input}}",
            provider: "deepseek",
            model: "deepseek-chat",
          },
          { id: "merge", kind: "merge" },
          { id: "notify", kind: "notify", message: "done: {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "parallel" },
          { from: "parallel", to: "gate" },
          { from: "parallel", to: "llm" },
          { from: "gate", to: "merge" },
          { from: "llm", to: "merge" },
          { from: "merge", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    const started = await u.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: slow.llm }
    );
    await waitFor(async () => slow.calls(), (calls) => calls >= 1, 10_000, 10);

    const partial = await u.workflows.resume(
      started.id,
      { nodeId: "gate", decision: "approve" },
      { by: COMPUTER }
    );
    expect(partial.gates?.[0]?.approvals.map((entry) => entry.name)).toEqual([
      "This computer",
    ]);

    slow.release();
    const parked = await waitFor(
      () => u.workflows.getRun(started.id),
      (view) => view.status === "awaiting_human",
      15_000,
      20
    );
    expect(parked.gates?.[0]?.approvals.map((entry) => entry.name)).toEqual([
      "This computer",
    ]);
    expect(parked.pendingNodeIds).toEqual(["gate"]);

    const done = await u.workflows.resume(
      started.id,
      { nodeId: "gate", decision: "approve" },
      { by: { id: "device-1", name: "Phone" } }
    );
    expect(done.status).toBe("succeeded");
    expect(done.results.find((entry) => entry.nodeId === "gate")?.status).toBe(
      "succeeded"
    );
    expect(done.results.find((entry) => entry.nodeId === "llm")?.status).toBe(
      "succeeded"
    );
  });

  it("one refusal is enough", async () => {
    const u = await unit("gate-refusal");
    const { run } = await startGate(u, { approvals: 2 });
    const first = await u.workflows.resume(
      run.id,
      { nodeId: "gate", decision: "approve" },
      { by: COMPUTER }
    );
    expect(first.status).toBe("awaiting_human");
    expect(first.gates?.[0]?.approvals).toHaveLength(1);

    const refused = await u.workflows.resume(
      run.id,
      { nodeId: "gate", decision: "reject" },
      { by: { id: "device-1", name: "Phone" } }
    );
    expect(refused.status).toBe("blocked");
    expect(refused.results.find((entry) => entry.nodeId === "gate")?.status).toBe(
      "blocked"
    );
    expect(refused.results.find((entry) => entry.nodeId === "notify")).toBeUndefined();
  });
});
