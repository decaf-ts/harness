import { Mock, afterAll, afterEach, beforeAll, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Context, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  SessionAutoResumeService,
  normalizeDecision,
  type EventBusLike,
  type SessionAutoResumeDeps,
  type TurnTrackingLike,
} from "../../src/services/SessionAutoResumeService";
import {
  AutoResumeMarker,
  AutoResumeState,
  SESSION_AUTO_RESUME_STATE_ID,
} from "../../src/models/auto-resume.models";

class FakeBus implements EventBusLike {
  readonly handlers = new Map<string, Array<(payload: any) => unknown>>();

  register(
    event: string,
    _mode: string,
    handler: (payload: any) => unknown
  ): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return () => {
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  }

  async dispatch(event: string, payload: any): Promise<any> {
    for (const handler of [...(this.handlers.get(event) ?? [])]) {
      await handler(payload);
    }
    return payload;
  }

  observable(): undefined {
    return undefined;
  }

  count(event: string): number {
    return (this.handlers.get(event) ?? []).length;
  }
}

function pluginContext(): Context {
  return new Context().accumulate({ operation: "plugin" });
}

function interruptedTracking(): TurnTrackingLike {
  return {
    attach: () => () => undefined,
    tail: async (sessionId: string) => ({
      sessionId,
      interrupted: true,
      state: "open",
    }),
    isTurnInProgress: () => false,
  };
}

function deps(
  overrides: Partial<SessionAutoResumeDeps> = {}
): SessionAutoResumeDeps {
  return {
    bus: new FakeBus(),
    sessions: {
      getSession: async (sessionId: string) => ({
        sessionId,
        title: "Resumed session",
        model: "model-1",
      }),
      history: async () => [],
      append: async () => ({ type: "noop" }),
    },
    agents: {
      agentStatus: () => undefined,
      runTurn: vi.fn(async () => undefined),
    },
    turnTracking: interruptedTracking(),
    context: pluginContext(),
    ...overrides,
  };
}

async function waitFor<T>(
  probe: () => Promise<T> | T,
  predicate: (value: T) => boolean,
  timeoutMs = 3_000
): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await probe();
    if (predicate(value)) return value;
    if (Date.now() - started > timeoutMs) {
      throw new Error("Timed out waiting for the service state");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function seedState(settled: boolean): Promise<void> {
  await ModelService.forModel(AutoResumeState).create(
    new AutoResumeState({
      id: SESSION_AUTO_RESUME_STATE_ID,
      settled,
      startedAt: Date.now(),
      updatedAt: Date.now(),
    })
  );
}

async function seedMarker(
  sessionId: string,
  awaitingDecision = false
): Promise<void> {
  await ModelService.forModel(AutoResumeMarker).create(
    new AutoResumeMarker({
      sessionId,
      awaitingDecision,
      updatedAt: Date.now(),
    })
  );
}

async function readMarker(
  sessionId: string
): Promise<AutoResumeMarker | undefined> {
  try {
    return await ModelService.forModel(AutoResumeMarker).read(sessionId);
  } catch {
    return undefined;
  }
}

async function listMarkers(): Promise<AutoResumeMarker[]> {
  return (await ModelService.forModel(AutoResumeMarker)
    .select()
    .execute()) as AutoResumeMarker[];
}

describe("session auto-resume service (unit)", () => {
  let adapter: RamAdapter;
  let alias: string;
  const services: SessionAutoResumeService[] = [];

  function service(
    config: Partial<{
      policy: "resume" | "ask" | "off";
      unsettledPolicy: "resume" | "ask" | "off";
      settleMs: number;
      concurrency: number;
      selectionLimit: number;
    }> = {}
  ): SessionAutoResumeService {
    const instance = new SessionAutoResumeService();
    instance.configure(config);
    services.push(instance);
    return instance;
  }

  beforeAll(async () => {
    alias = `session-auto-resume-unit-${randomUUID()}`;
    adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    Adapter.setCurrent(alias);
  });

  afterAll(async () => {
    while (services.length) await services.pop()!.stop();
    Adapter.unregister(alias);
  });

  beforeEach(() => {
    adapter.client.clear();
  });

  afterEach(async () => {
    while (services.length) await services.pop()!.stop();
  });

  it("treats an unsettled previous process as a crash loop and asks instead of resuming", async () => {
    const sessionId = "crash-loop-session";
    await seedState(false);
    await seedMarker(sessionId);
    const dependency = deps();
    const runTurn = dependency.agents.runTurn as Mock;
    const instance = service();
    instance.attach(dependency);

    await instance.start();

    const view = instance.view();
    expect(view.previousRun).toBe("unsettled");
    expect(view.policy).toBe("ask");
    expect(view.unsettledPolicy).toBe("ask");
    expect(view.items).toEqual([
      { sessionId, status: "awaiting-decision" },
    ]);
    expect(runTurn).not.toHaveBeenCalled();
    expect((await readMarker(sessionId))?.awaitingDecision).toBe(true);
  });

  it("uses the unsettled policy and forgets candidates when it is off", async () => {
    const sessionId = "crash-loop-off";
    await seedState(false);
    await seedMarker(sessionId);
    const dependency = deps();
    const runTurn = dependency.agents.runTurn as Mock;
    const instance = service({ policy: "resume", unsettledPolicy: "off" });
    instance.attach(dependency);

    await instance.start();

    expect(instance.view().previousRun).toBe("unsettled");
    expect(instance.view().items).toEqual([]);
    expect(runTurn).not.toHaveBeenCalled();
    expect(await listMarkers()).toEqual([]);
  });

  it("stays unsettled for the settle window and settles once it elapses", async () => {
    vi.useFakeTimers();
    try {
      const instance = service({ settleMs: 5_000 });
      instance.attach(deps());

      await instance.start();
      expect(await instance.settleState()).toBe(false);

      await vi.advanceTimersByTimeAsync(4_999);
      await (instance as unknown as { writeQueue: Promise<unknown> }).writeQueue;
      expect(await instance.settleState()).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      await (instance as unknown as { writeQueue: Promise<unknown> }).writeQueue;
      expect(await instance.settleState()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("re-arms the settle window on a restoration started from a decision", async () => {
    vi.useFakeTimers();
    try {
      const sessionId = "decided-session";
      await seedState(true);
      await seedMarker(sessionId);
      const dependency = deps();
      const runTurn = dependency.agents.runTurn as Mock;
      const instance = service({
        policy: "ask",
        unsettledPolicy: "ask",
        settleMs: 5_000,
      });
      instance.attach(dependency);

      await instance.start();
      expect(instance.view().items).toEqual([
        { sessionId, status: "awaiting-decision" },
      ]);

      await vi.advanceTimersByTimeAsync(5_000);
      await (instance as unknown as { writeQueue: Promise<unknown> }).writeQueue;
      expect(await instance.settleState()).toBe(true);

      await instance.decide({ resume: [sessionId] });
      await vi.advanceTimersByTimeAsync(0);
      await (instance as unknown as { writeQueue: Promise<unknown> }).writeQueue;

      expect(await instance.settleState()).toBe(false);
      expect(runTurn).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(5_000);
      await (instance as unknown as { writeQueue: Promise<unknown> }).writeQueue;
      expect(await instance.settleState()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("never runs more restorations than the configured concurrency", async () => {
    const sessionIds = ["concurrent-a", "concurrent-b"];
    await seedState(true);
    for (const sessionId of sessionIds) await seedMarker(sessionId);

    let inFlight = 0;
    let maxInFlight = 0;
    const runTurn = vi.fn(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 25));
      inFlight -= 1;
    });
    const dependency = deps({
      agents: { agentStatus: () => undefined, runTurn },
    });
    const instance = service({
      policy: "resume",
      unsettledPolicy: "resume",
      concurrency: 1,
      settleMs: 60_000,
    });
    instance.attach(dependency);

    await instance.start();

    const items = await waitFor(
      () => instance.view().items,
      (current) =>
        current.length === sessionIds.length &&
        current.every((item) => item.status === "resumed")
    );
    expect(items.map((item) => item.sessionId).sort()).toEqual(sessionIds);
    expect(maxInFlight).toBe(1);
    expect(runTurn).toHaveBeenCalledTimes(2);
    expect(await listMarkers()).toEqual([]);
  });

  it("stop aborts an in-flight restoration without waiting for its turn", async () => {
    const sessionId = "stop-abort-session";
    await seedState(true);
    await seedMarker(sessionId);
    let captured: AbortSignal | undefined;
    let releaseTurn!: () => void;
    const runTurn = vi.fn(
      (_sessionId: string, _input: unknown, options?: { signal?: AbortSignal }) => {
        captured = options?.signal;
        return new Promise<void>((resolve) => {
          releaseTurn = resolve;
        });
      }
    );
    const dependency = deps({
      agents: { agentStatus: () => undefined, runTurn },
    });
    const instance = service({
      policy: "resume",
      unsettledPolicy: "resume",
      concurrency: 1,
      settleMs: 60_000,
    });
    instance.attach(dependency);
    await instance.start();
    await waitFor(
      () => runTurn.mock.calls.length,
      (calls) => calls >= 1
    );
    expect(captured?.aborted).toBe(false);

    const started = Date.now();
    await instance.stop();
    expect(Date.now() - started).toBeLessThan(250);
    expect(captured?.aborted).toBe(true);
    releaseTurn();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it("leaves the conversations of a team alone and continues the others", async () => {
    const teamId = "team-conversation";
    const taskId = "task-conversation";
    const ordinaryId = "ordinary-conversation";
    await seedState(true);
    await seedMarker(teamId);
    await seedMarker(taskId);
    await seedMarker(ordinaryId);
    const dependency = deps({
      sessions: {
        getSession: async (sessionId: string) => ({
          sessionId,
          title: "Resumed session",
          model: "model-1",
          ...(sessionId.startsWith("team-")
            ? { orchestration: { teamId: "team-1" } }
            : {}),
          ...(sessionId.startsWith("task-") ? { taskId: "task-1" } : {}),
        }),
        history: async () => [],
        append: async () => ({ type: "noop" }),
      },
    });
    const runTurn = dependency.agents.runTurn as Mock;
    const instance = service({ policy: "resume", unsettledPolicy: "resume" });
    instance.attach(dependency);
    await instance.start();
    await waitFor(
      () => instance.view(),
      (view) => view.items.some((item) => item.sessionId === ordinaryId && item.status === "resumed")
    );
    const ids = instance.view().items.map((item) => item.sessionId);
    expect(ids).toContain(ordinaryId);
    expect(ids).not.toContain(teamId);
    expect(ids).not.toContain(taskId);
    expect(await readMarker(teamId)).toBeUndefined();
    expect(await readMarker(taskId)).toBeUndefined();
    expect(runTurn).toHaveBeenCalledTimes(1);
    const bus = dependency.bus as FakeBus;
    await bus.dispatch("session/event", {
      type: "turn/start",
      sessionId: "team-live",
    });
    await bus.dispatch("session/event", {
      type: "turn/start",
      sessionId: "ordinary-live",
    });
    await waitFor(
      () => readMarker("ordinary-live"),
      (marker) => marker !== undefined
    );
    expect(await readMarker("team-live")).toBeUndefined();
  });

  it("leaves a room alone", async () => {
    const roomId = "room-conversation";
    await seedState(true);
    await seedMarker(roomId);
    const dependency = deps({
      sessions: {
        getSession: async (sessionId: string) => ({
          sessionId,
          title: "Resumed session",
          model: "model-1",
          ...(sessionId.startsWith("room-")
            ? { room: { members: [] } }
            : {}),
        }),
        history: async () => [],
        append: async () => ({ type: "noop" }),
      },
    });
    const runTurn = dependency.agents.runTurn as Mock;
    const instance = service({ policy: "resume", unsettledPolicy: "resume" });
    instance.attach(dependency);
    await instance.start();
    expect(instance.view().items.map((item) => item.sessionId)).not.toContain(
      roomId
    );
    expect(await readMarker(roomId)).toBeUndefined();
    expect(runTurn).not.toHaveBeenCalled();
    const bus = dependency.bus as FakeBus;
    await bus.dispatch("session/event", {
      type: "turn/start",
      sessionId: roomId,
    });
    expect(await readMarker(roomId)).toBeUndefined();
  });

  it("validates recovery decisions before applying them", () => {
    expect(normalizeDecision({})).toEqual({
      resume: [],
      dismiss: [],
      acknowledge: [],
    });
    expect(
      normalizeDecision({ resume: ["a"], dismiss: ["b"], acknowledge: ["c"] })
    ).toEqual({ resume: ["a"], dismiss: ["b"], acknowledge: ["c"] });

    expect(() => normalizeDecision(null)).toThrow(/object body/);
    expect(() => normalizeDecision([])).toThrow(/object body/);
    expect(() => normalizeDecision("resume")).toThrow(/object body/);
    expect(() => normalizeDecision({ resume: "a" })).toThrow(/array of session ids/);
    expect(() => normalizeDecision({ resume: [1] })).toThrow(
      /non-string session id/
    );
  });
});
