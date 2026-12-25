import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskUserQuestionTool } from "../../../../src/backend/core/interaction/tools";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import {
  ApprovalUnavailableError,
  InteractionError,
} from "../../../../src/backend/core/interaction/errors";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { SESSION_EVENT_CHANNEL } from "../../../../src/backend/core/events/EventBus";
import { INTERACTION_LIVE_CHANNEL } from "../../../../src/backend/core/events/interaction-events";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { waitFor } from "../tools/support";
import { bootInteractionUnit, type InteractionUnitContext } from "./support";

function execution(sessionId: string, signal?: AbortSignal): ToolExecutionContext {
  return {
    sessionId,
    workspaceRoot: process.cwd(),
    workingDirectory: process.cwd(),
    ...(signal ? { signal } : {}),
  };
}

describe("InteractionService event store retry", () => {
  let context: InteractionUnitContext;
  let interactions: InteractionService;
  let tool: AskUserQuestionTool;
  let sessionId: string;
  let detach: () => void;
  let root: string | undefined;
  let live: string[];
  let subscription: { unsubscribe: () => void } | undefined;

  beforeEach(async () => {
    context = await bootInteractionUnit("core-interaction-event-retry");
    interactions = new InteractionService();
    await interactions.initialize({
      adapter: "ram",
      alias: `harness-interaction-retry-${randomUUID()}`,
      questionTimeoutMs: 0,
    });
    detach = interactions.attachSurface();
    tool = new AskUserQuestionTool(interactions);
    sessionId = (await context.sessions.createSession({ title: "retry" })).sessionId;
    live = [];
    subscription = context.bus
      .observable<any>(SESSION_LIVE_CHANNEL)
      .subscribe((change) => live.push(String(change.sessionId)));
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    subscription?.unsubscribe();
    subscription = undefined;
    detach();
    await interactions.dispose();
    if (root) {
      await rm(root, { recursive: true, force: true });
      root = undefined;
    }
  });

  it("shows a question after its event is stored on the second try and keeps the answer", async () => {
    const original = context.sessions.append.bind(context.sessions);
    let questionAttempts = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(
      async (...args: any[]) => {
        if (args[1] === "interaction/question") {
          questionAttempts += 1;
          if (questionAttempts === 1) throw new Error("store unavailable");
        }
        return original(...(args as Parameters<typeof original>));
      }
    );

    const pending = tool.execute(
      { questions: [{ question: "Pick one", options: [{ label: "yes" }] }] },
      execution(sessionId)
    );
    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    expect(questionAttempts).toBeGreaterThanOrEqual(2);

    await interactions.submit(row.id, {
      answer: { answers: [{ selected: ["yes"] }] },
    });
    const output = await pending;
    expect(output.isError).toBeUndefined();
    expect(JSON.parse(output.content)).toEqual({
      answers: [{ selected: ["yes"] }],
    });

    const history = await context.sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "interaction/question")
    ).toHaveLength(1);
    expect(live).toContain(sessionId);
  });

  it("shows nothing and marks no session waiting while the event store is retrying", async () => {
    const original = context.sessions.append.bind(context.sessions);
    let attempts = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(context.sessions, "append").mockImplementation(
      async (...args: any[]) => {
        attempts += 1;
        if (attempts === 1) throw new Error("store unavailable");
        if (attempts === 2) await gate;
        return original(...(args as Parameters<typeof original>));
      }
    );

    const pending = tool.execute(
      { questions: [{ question: "Wait?" }] },
      execution(sessionId)
    );
    await waitFor(() => Promise.resolve(attempts), (count) => count >= 2);

    expect(interactions.answerable(sessionId)).toEqual([]);
    expect(await interactions.listPending(sessionId)).toEqual([]);
    expect(live).toEqual([]);

    release();
    await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    await interactions.cancel(
      interactions.answerable(sessionId)[0].id,
      "test done"
    );
    await pending;
  });

  it("ends the question and tells the AI when the event cannot be stored within the retry window", async () => {
    await interactions.dispose();
    root = await mkdtemp(join(tmpdir(), "harness-interaction-retry-"));
    const alias = `harness-interaction-retry-${randomUUID()}`;
    await interactions.initialize({ adapter: "fs", root, alias });
    vi.spyOn(context.sessions, "append").mockRejectedValue(
      new Error("store unavailable")
    );

    const toolRun = tool.execute(
      { questions: [{ question: "Where?" }] },
      execution(sessionId)
    );
    const createRun = interactions
      .create({
        id: "question-never-stored",
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Where?" }] },
      })
      .catch((error: unknown) => error);
    const [output, createError] = await Promise.all([toolRun, createRun]);

    expect(output.isError).toBe(true);
    expect(output.content).toContain(
      "The question could not be shown to the user, nobody answered."
    );
    expect(output.error).toMatchObject({
      name: "UserQuestionError",
      code: "QUESTION_ERROR",
    });
    expect(createError).toBeInstanceOf(InteractionError);
    expect((createError as Error).message).toContain(
      "The question could not be shown to the user, nobody answered."
    );
    expect(interactions.answerable(sessionId)).toEqual([]);
    expect(await interactions.listPending(sessionId)).toEqual([]);
    expect(live).toContain(sessionId);
    expect(await context.sessions.history(sessionId)).toEqual([]);
    expect((await interactions.read("question-never-stored")).status).not.toBe(
      "pending"
    );

    await interactions.dispose();
    const fresh = new InteractionService();
    await fresh.initialize({ adapter: "fs", root, alias });
    try {
      expect(await fresh.listPending(sessionId)).toEqual([]);
      const stored = await fresh
        .read("question-never-stored")
        .catch(() => undefined);
      expect(stored?.status).not.toBe("pending");
    } finally {
      await fresh.dispose();
    }
  }, 15000);

  it("requests approval again at the second try and keeps the decision", async () => {
    const original = context.sessions.append.bind(context.sessions);
    let approvalAttempts = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(
      async (...args: any[]) => {
        if (args[1] === "interaction/approval") {
          approvalAttempts += 1;
          if (approvalAttempts === 1) throw new Error("store unavailable");
        }
        return original(...(args as Parameters<typeof original>));
      }
    );

    const pending = interactions.requestApproval({
      sessionId,
      toolName: "shell",
      arguments: { command: "true" },
    });
    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    expect(approvalAttempts).toBeGreaterThanOrEqual(2);
    await interactions.submit(row.id, { answer: { approved: true } });
    await expect(pending).resolves.toEqual({ approved: true });
    const history = await context.sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "interaction/approval")
    ).toHaveLength(1);
  });

  it("fails an approval with a clear error when its event cannot be stored", async () => {
    vi.spyOn(context.sessions, "append").mockRejectedValue(
      new Error("store unavailable")
    );
    const error = await interactions
      .requestApproval({
        sessionId,
        toolName: "shell",
        arguments: { command: "true" },
      })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApprovalUnavailableError);
    expect((error as Error).message).toContain(
      "The approval request could not be shown to the user, nobody approved it."
    );
    expect(interactions.answerable(sessionId)).toEqual([]);
    expect(await interactions.listPending(sessionId)).toEqual([]);
    expect(live).toContain(sessionId);
    expect(await context.sessions.history(sessionId)).toEqual([]);
  }, 15000);

  it("ends the retry at once when the turn is cancelled", async () => {
    let attempts = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(async () => {
      attempts += 1;
      throw new Error("store unavailable");
    });
    const controller = new AbortController();
    const started = Date.now();
    const pending = tool.execute(
      { questions: [{ question: "Cancelled?" }] },
      execution(sessionId, controller.signal)
    );
    await waitFor(() => Promise.resolve(attempts), (count) => count >= 1);
    controller.abort();
    const output = await pending;
    expect(Date.now() - started).toBeLessThan(2000);
    expect(output.isError).toBe(true);
    expect(output.error).toMatchObject({ code: "ASK_CANCELLED" });
    expect(output.content).toBe("The question was cancelled.");
    expect(attempts).toBeLessThan(10);
    expect(interactions.answerable(sessionId)).toEqual([]);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("ends the retry at once when the server stops", async () => {
    let attempts = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(async () => {
      attempts += 1;
      throw new Error("store unavailable");
    });
    const pending = tool.execute(
      { questions: [{ question: "Stopped?" }] },
      execution(sessionId)
    );
    await waitFor(() => Promise.resolve(attempts), (count) => count >= 1);
    const started = Date.now();
    await interactions.stop();
    const output = await pending;
    expect(Date.now() - started).toBeLessThan(2000);
    expect(output.isError).toBe(true);
    expect(output.error).toMatchObject({ code: "ASK_STOPPED" });
    expect(output.content).toBe(
      "The server stopped before the question was answered."
    );
    expect(attempts).toBeLessThan(10);
    expect(interactions.answerable(sessionId)).toEqual([]);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("does not append the pending event twice when the first append stored it before failing", async () => {
    const original = context.sessions.append.bind(context.sessions);
    let questionAppends = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(
      async (...args: any[]) => {
        if (args[1] === "interaction/question") {
          questionAppends += 1;
          if (questionAppends === 1) {
            await original(...(args as Parameters<typeof original>));
            throw new Error("reply lost after the event was stored");
          }
        }
        return original(...(args as Parameters<typeof original>));
      }
    );

    const pending = tool.execute(
      { questions: [{ question: "Only once?" }] },
      execution(sessionId)
    );
    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    await interactions.submit(row.id, {
      answer: { answers: [{ selected: [] }] },
    });
    const output = await pending;
    expect(output.isError).toBeUndefined();
    expect(questionAppends).toBe(1);
    const history = await context.sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "interaction/question")
    ).toHaveLength(1);
  });

  const typesOf = async (): Promise<string[]> =>
    (await context.sessions.history(sessionId)).map((event) => event.type);
  const ask = (signal?: AbortSignal) =>
    tool.execute({ questions: [{ question: "Go?" }] }, execution(sessionId, signal));
  /** Time runs only when the test moves it; what does not wait for it goes on. */
  const holdTime = (): void => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  };
  const flush = async (): Promise<void> => {
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  /** Holds the append of the question until `release`; `stored` says when it reaches the log. */
  const holdAppend = (type = "interaction/question") => {
    const original = context.sessions.append.bind(context.sessions);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const spy = vi.spyOn(context.sessions, "append").mockImplementation(async (...args: any[]) => {
      if (args[1] === type) await gate;
      return original(...(args as Parameters<typeof original>));
    });
    return { release, spy };
  };

  it("reads the log again, and never appends again, while it cannot tell whether the event is there", async () => {
    const append = context.sessions.append.bind(context.sessions);
    const history = context.sessions.history.bind(context.sessions);
    let appends = 0;
    let reads = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(async (...args: any[]) => {
      const event = await append(...(args as Parameters<typeof append>));
      if (args[1] === "interaction/question" && (appends += 1) === 1) throw new Error("reply lost");
      return event;
    });
    const read = vi.spyOn(context.sessions, "history").mockImplementation(async (...args: any[]) => {
      if ((reads += 1) <= 3) throw new Error("store unavailable");
      return history(...(args as Parameters<typeof history>));
    });
    const pending = ask();
    const [row] = await waitFor(() => interactions.listPending(sessionId), (rows) => rows.length === 1);
    read.mockRestore();
    await interactions.submit(row.id, { answer: { answers: [{ selected: [], custom: "yes" }] } });
    expect((await pending).isError).toBeUndefined();
    expect(appends).toBe(1);
    expect(await typesOf()).toEqual(["interaction/question", "interaction/answer"]);
  });

  it("closes in the log an event that may be there when the time is over", async () => {
    const append = context.sessions.append.bind(context.sessions);
    let appends = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(async (...args: any[]) => {
      if (args[1] === "interaction/question") {
        appends += 1;
        throw new Error("reply lost");
      }
      return append(...(args as Parameters<typeof append>));
    });
    const read = vi.spyOn(context.sessions, "history").mockRejectedValue(new Error("store unavailable"));
    holdTime();
    const pending = ask();
    await flush();
    await vi.advanceTimersByTimeAsync(5_100);
    expect((await pending).error).toMatchObject({ code: "QUESTION_ERROR" });
    await flush();
    read.mockRestore();
    expect(appends).toBe(1);
    expect(await typesOf()).toEqual(["interaction/cancelled"]);
  });

  it("appends again when the log says that the event is not there, also for a session without a row", async () => {
    sessionId = `never-created-${randomUUID()}`;
    const original = context.sessions.append.bind(context.sessions);
    let attempts = 0;
    vi.spyOn(context.sessions, "append").mockImplementation(async (...args: any[]) => {
      if ((attempts += 1) === 1) throw new Error("store unavailable");
      return original(...(args as Parameters<typeof original>));
    });
    const pending = ask();
    const [row] = await waitFor(() => interactions.listPending(sessionId), (rows) => rows.length === 1);
    await interactions.cancel(row.id);
    await pending;
    expect(await typesOf()).toEqual(["interaction/question", "interaction/cancelled"]);
  });

  it.each(["cancel", "stop"])("ends at once on a %s while the append runs, and closes the event that lands later", async (how) => {
    const { release, spy } = holdAppend();
    const controller = new AbortController();
    holdTime();
    const pending = ask(controller.signal);
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    const stopping = how === "stop" ? interactions.stop() : void controller.abort();
    expect((await pending).error).toMatchObject({ code: how === "stop" ? "ASK_STOPPED" : "ASK_CANCELLED" });
    expect(interactions.answerable(sessionId)).toEqual([]);
    vi.useRealTimers();
    if (how === "cancel") {
      release();
      await waitFor(typesOf, (types) => types.length === 2);
      await stopping;
    } else {
      release();
      await stopping;
    }
    await waitFor(typesOf, (types) => types.length === 2);
    expect(await typesOf()).toEqual(["interaction/question", "interaction/cancelled"]);
    expect(interactions.answerable(sessionId)).toEqual([]);
  });

  it.each(["cancel", "stop"])("closes the event in the log when the %s comes as it is published", async (how) => {
    const controller = new AbortController();
    let stopping: Promise<void> | undefined;
    const events = context.bus.observable<any>(SESSION_EVENT_CHANNEL).subscribe((event) => {
      if (event.type !== "interaction/question") return;
      if (how === "stop") stopping = interactions.stop();
      else controller.abort();
    });
    try {
      const output = await ask(controller.signal);
      expect(output.error).toMatchObject({ code: how === "stop" ? "ASK_STOPPED" : "ASK_CANCELLED" });
      await stopping;
      await waitFor(typesOf, (types) => types.length === 2);
      expect(await typesOf()).toEqual(["interaction/question", "interaction/cancelled"]);
      expect(interactions.answerable(sessionId)).toEqual([]);
    } finally {
      events.unsubscribe();
    }
  });

  it("can be answered as soon as the event is published, whatever its listeners take", async () => {
    const seen: number[] = [];
    let letGo!: () => void;
    const slow = new Promise<void>((resolve) => (letGo = resolve));
    const dispose = context.bus.register<any>(SESSION_EVENT_CHANNEL, "parallel", async (event) => {
      if (event.type === "interaction/question") await slow;
    });
    const events = context.bus.observable<any>(SESSION_EVENT_CHANNEL).subscribe((event) => {
      // The page reads the list when it gets the event, never in the same turn.
      if (event.type === "interaction/question") queueMicrotask(() => seen.push(interactions.answerable(sessionId).length));
    });
    const frames: string[] = [];
    const liveFrames = context.bus.observable<any>(INTERACTION_LIVE_CHANNEL).subscribe((frame) => frames.push(frame.type));
    try {
      const pending = ask();
      const [row] = await waitFor(() => Promise.resolve(interactions.answerable(sessionId)), (rows) => rows.length === 1);
      expect(seen).toEqual([1]);
      expect(frames).toEqual(["interaction/question"]);
      await interactions.cancel(row.id).catch(() => undefined);
      expect((await pending).error).toMatchObject({ code: "ASK_CANCELLED" });
    } finally {
      letGo();
      dispose();
      events.unsubscribe();
      liveFrames.unsubscribe();
    }
  });

  it("keeps a shown question after the 5 s, also while a listener still runs", async () => {
    let letGo!: () => void;
    const slow = new Promise<void>((resolve) => (letGo = resolve));
    const dispose = context.bus.register<any>(SESSION_EVENT_CHANNEL, "parallel", async (event) => {
      if (event.type === "interaction/question") await slow;
    });
    try {
      holdTime();
      const pending = ask();
      await flush();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(interactions.answerable(sessionId)).toHaveLength(1);
      letGo();
      await interactions.submit(interactions.answerable(sessionId)[0].id, { answer: { answers: [{ selected: [], custom: "late" }] } });
      expect((await pending).isError).toBeUndefined();
    } finally {
      dispose();
    }
  });

  it.each([true, false])("waits 5 s and no more for an append that is still running (it ends: %s)", async (ends) => {
    const { release } = holdAppend();
    holdTime();
    let output: any;
    const pending = ask().then((value) => (output = value));
    await flush();
    await vi.advanceTimersByTimeAsync(4_900);
    expect(output).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    await pending;
    expect(output.content).toContain("nobody answered");
    expect(await interactions.listPending(sessionId)).toEqual([]);
    if (!ends) return;
    release();
    await flush();
    expect(await typesOf()).toEqual(["interaction/question", "interaction/cancelled"]);
    expect(interactions.answerable(sessionId)).toEqual([]);
  });

  it("still tries after 4 s", async () => {
    const original = context.sessions.append.bind(context.sessions);
    let broken = true;
    vi.spyOn(context.sessions, "append").mockImplementation(async (...args: any[]) => {
      if (broken) throw new Error("store unavailable");
      return original(...(args as Parameters<typeof original>));
    });
    holdTime();
    const pending = ask();
    await flush();
    for (let step = 0; step < 40; step += 1) {
      await vi.advanceTimersByTimeAsync(100);
      await flush();
    }
    broken = false;
    await vi.advanceTimersByTimeAsync(150);
    await flush();
    const [row] = interactions.answerable(sessionId);
    expect(row).toBeDefined();
    await interactions.cancel(row.id);
    await pending;
  });

  it.each([
    ["cancel", "question"],
    ["stop", "question"],
    ["cancel", "approval"],
    ["stop", "approval"],
  ])("wakes the pause between two attempts on a %s of a %s", async (how, kind) => {
    vi.spyOn(context.sessions, "append").mockRejectedValue(new Error("store unavailable"));
    const controller = new AbortController();
    holdTime();
    const pending: Promise<any> =
      kind === "question"
        ? ask(controller.signal)
        : interactions
            .requestApproval({ sessionId, toolName: "shell", signal: controller.signal })
            .catch((error: unknown) => error);
    await vi.waitFor(() => expect(context.sessions.append).toHaveBeenCalled());
    await flush();
    // No time passes from here on.
    if (how === "stop") await interactions.stop();
    else controller.abort();
    const ended = await pending;
    if (kind === "approval") expect(ended).toBeInstanceOf(ApprovalUnavailableError);
    else expect(ended.error).toMatchObject({ code: how === "stop" ? "ASK_STOPPED" : "ASK_CANCELLED" });
  });

  it.each(["requestApproval", "handleApproval"] as const)(
    "ends an approval at once when the turn signal aborts, through %s",
    async (how) => {
      const controller = new AbortController();
      const toolDefinition = {
        name: "shell",
        description: "Run a command",
        parameters: { type: "object", properties: {} },
      };
      const pending =
        how === "requestApproval"
          ? interactions.requestApproval({
              sessionId,
              toolName: "shell",
              arguments: { command: "true" },
              signal: controller.signal,
            })
          : interactions.handleApproval({
              sessionId,
              call: { id: "call-1", name: "shell", args: { command: "true" } },
              tool: toolDefinition,
              signal: controller.signal,
            });
      const [row] = await waitFor(
        () => interactions.listPending(sessionId),
        (rows) => rows.length === 1
      );
      controller.abort();
      const outcome = await pending.then(
        () => undefined,
        (error: unknown) => error
      );
      expect(outcome).toBeInstanceOf(ApprovalUnavailableError);
      expect(interactions.answerable(sessionId)).toEqual([]);
      expect((await interactions.read(row.id)).status).toBe("cancelled");
      await expect(
        interactions.submit(row.id, { answer: { approved: true } })
      ).rejects.toThrow(/already cancelled|was not found|not pending/i);
    }
  );

  it("waits for an end being written before stop returns", async () => {
    const original = context.sessions.append.bind(context.sessions);
    let release!: () => void;
    let held = false;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(context.sessions, "append").mockImplementation(
      async (...args: any[]) => {
        if (!held && args[1] === "interaction/question") {
          held = true;
          await gate;
        }
        return original(...(args as Parameters<typeof original>));
      }
    );
    const opening = interactions
      .create({
        id: "opening-ended-by-stop",
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Stopped while opening?" }] },
      })
      .catch((error: unknown) => error);
    await waitFor(() => Promise.resolve(held), Boolean);
    let stopped = false;
    const stopping = interactions.stop().then(() => {
      stopped = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(stopped).toBe(false);
    release();
    await stopping;
    expect(stopped).toBe(true);
    expect(await opening).toBeInstanceOf(Error);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("has ended the row in the store when stop returns, by deleting it when it cannot be updated", async () => {
    vi.spyOn(context.sessions, "append").mockRejectedValue(new Error("store unavailable"));
    const repo = (interactions as unknown as { repo(): { update: unknown; delete(id: string): Promise<unknown> } }).repo();
    const opening = interactions
      .create({ id: "opening", sessionId, kind: "question", payload: { questions: [{ question: "Go?" }] } })
      .catch((error: unknown) => error);
    const broken = interactions
      .create({ id: "broken", sessionId, kind: "question", payload: { questions: [{ question: "Go?" }] } })
      .catch((error: unknown) => error);
    await flush();
    const update = (repo as any).update.bind(repo);
    vi.spyOn(repo as any, "update").mockImplementation(async (...args: any[]) => {
      if (args[0].id === "broken") throw new Error("no update");
      return update(...args);
    });
    await interactions.stop();
    expect((await interactions.read("opening")).status).toBe("cancelled");
    await expect(interactions.read("broken")).rejects.toThrow("was not found");
    await Promise.all([opening, broken]);
  });

  it("keeps a normal question changing nothing", async () => {
    const pending = tool.execute(
      { questions: [{ question: "Normal?" }] },
      execution(sessionId)
    );
    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    await interactions.submit(row.id, {
      answer: { answers: [{ selected: [], custom: "yes" }] },
    });
    const output = await pending;
    expect(output.isError).toBeUndefined();
    expect(JSON.parse(output.content)).toEqual({
      answers: [{ selected: [], custom: "yes" }],
    });
    const history = await context.sessions.history(sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "interaction/question",
      "interaction/answer",
    ]);
  });
});
