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
