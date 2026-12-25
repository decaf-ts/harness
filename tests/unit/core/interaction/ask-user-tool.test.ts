import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { AskUserQuestionTool } from "../../../../src/backend/core/interaction/tools";
import { DEFAULT_INTERACTION_CONFIG, InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { waitFor } from "../tools/support";
import { bootInteractionUnit, type InteractionUnitContext } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function execution(sessionId: string, signal?: AbortSignal): ToolExecutionContext {
  return {
    sessionId,
    workspaceRoot: process.cwd(),
    workingDirectory: process.cwd(),
    ...(signal ? { signal } : {}),
  };
}

describe("AskUserQuestionTool (core interaction service)", () => {
  let context: InteractionUnitContext;
  let interactions: InteractionService;
  let tool: AskUserQuestionTool;
  let sessionId: string;
  let detach: () => void;

  beforeEach(async () => {
    context = await bootInteractionUnit("core-ask-user-tool");
    interactions = new InteractionService();
    await interactions.initialize({
      adapter: "ram",
      alias: `harness-ask-user-${randomUUID()}`,
      questionTimeoutMs: 2000,
    });
    detach = interactions.attachSurface();
    tool = new AskUserQuestionTool(interactions);
    sessionId = (await context.sessions.createSession({ title: "ask_user" })).sessionId;
  });

  afterEach(async () => {
    detach();
    await interactions.dispose();
  });

  it("is named ask_user, keeps the old name as a hidden alias, and needs no approval", () => {
    const definition = tool.definition();
    expect(definition.name).toBe("ask_user");
    expect(tool.aliases).toEqual(["ask_user_question"]);
    expect(tool.requiresApproval).toBe(false);
    expect(definition.parameters.required).toEqual(["questions"]);
    expect(definition.parameters.properties.questions.minItems).toBe(1);

    const registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });
    const dispose = registry.register(tool);
    try {
      expect(registry.list().map((entry) => entry.name)).toEqual(["ask_user"]);
      expect(registry.get("ask_user")).toBe(tool);
      expect(registry.get("ask_user_question")).toBe(tool);
      expect(registry.has("ask_user_question")).toBe(true);
    } finally {
      dispose();
    }
    expect(registry.get("ask_user_question")).toBeUndefined();
  });

  it("rejects malformed arguments with INVALID_QUESTION before asking anyone", async () => {
    const cases: Array<Record<string, any>> = [
      {},
      { questions: [] },
      { questions: [{ question: "   " }] },
      { questions: [{ question: "ok", options: "not-an-array" }] },
      { questions: [{ question: "ok", options: [{}] }] },
      { questions: [{ header: "missing question" }] },
      { questions: [{ question: "Which?", secret: true, options: [{ label: "one" }] }] },
    ];

    for (const args of cases) {
      const output = await tool.execute(args, execution(sessionId));
      expect(output.isError).toBe(true);
      expect(output.error).toMatchObject({
        name: "QuestionValidationError",
        code: "INVALID_QUESTION",
      });
    }
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("serializes the ordered answers as JSON content with answer meta", async () => {
    const pending = tool.execute(
      {
        questions: [
          { question: "Pick one", options: [{ label: "red" }, { label: "blue" }] },
          { question: "Anything else?", header: "Notes" },
        ],
      },
      execution(sessionId)
    );

    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    expect(row.kind).toBe("question");
    expect(row.payload.questions).toHaveLength(2);
    await interactions.submit(row.id, {
      answer: {
        answers: [
          { selected: ["blue"] },
          { selected: [], custom: "nothing" },
        ],
      },
    });

    const output = await pending;
    expect(output.isError).toBeUndefined();
    const parsed = JSON.parse(output.content);
    expect(parsed).toEqual({
      answers: [{ selected: ["blue"] }, { selected: [], custom: "nothing" }],
    });
    expect(output.meta?.answers).toEqual(parsed.answers);

    const history = await context.sessions.history(sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "interaction/question",
      "interaction/answer",
    ]);
  });

  it("returns ASK_CANCELLED when the interaction is cancelled", async () => {
    const pending = tool.execute(
      { questions: [{ question: "Continue?" }] },
      execution(sessionId)
    );
    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    await interactions.cancel(row.id, "user cancelled");

    const output = await pending;
    expect(output.isError).toBe(true);
    expect(output.error).toMatchObject({
      name: "UserQuestionError",
      code: "ASK_CANCELLED",
    });
    expect(output.content).toContain("cancelled");
  });

  it("keeps the timeout limit and makes the end visible in the tool result", async () => {
    await interactions.initialize({
      adapter: "ram",
      alias: interactions.adapterAlias ?? `harness-ask-user-${randomUUID()}`,
      questionTimeoutMs: 40,
    });
    const output = await tool.execute(
      { questions: [{ question: "Still there?" }] },
      execution(sessionId)
    );
    expect(output.isError).toBe(true);
    expect(output.error).toMatchObject({
      name: "UserQuestionError",
      code: "ASK_TIMED_OUT",
    });
    expect(output.content).toContain("timed out");
    expect(output.content).not.toBe("The user cancelled the question.");

    const history = await context.sessions.history(sessionId);
    const cancelled = history.find((event) => event.type === "interaction/cancelled");
    expect(cancelled?.payload).toMatchObject({
      interaction: { status: "cancelled", reason: "interaction timed out" },
    });
  });

  it("returns ASK_STOPPED and its own text when the server stops while waiting", async () => {
    const pending = tool.execute(
      { questions: [{ question: "Wait forever?" }] },
      execution(sessionId)
    );
    await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    await interactions.dispose();
    const output = await pending;
    expect(output.isError).toBe(true);
    expect(output.error).toMatchObject({
      name: "UserQuestionError",
      code: "ASK_STOPPED",
    });
    expect(output.content).toContain("server stopped");
    expect(output.content).not.toContain("user cancelled");
    const [row] = await context.sessions
      .history(sessionId)
      .then((events) =>
        events.filter((event) => event.type === "interaction/cancelled")
      );
    expect(row?.payload).toMatchObject({
      interaction: { status: "cancelled", reason: "server stopped" },
    });
  });

  it("has no default wait limit, while an explicit caller limit still expires", async () => {
    expect(DEFAULT_INTERACTION_CONFIG.questionTimeoutMs).toBe(0);
    expect(DEFAULT_INTERACTION_CONFIG.approvalTimeoutMs).toBe(300_000);
    const fresh = new InteractionService();
    await fresh.initialize({
      adapter: "ram",
      alias: `harness-ask-user-default-${randomUUID()}`,
      questionTimeoutMs: 0,
      approvalTimeoutMs: 0,
    });
    try {
      const row = await fresh.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "No limit?" }] },
      });
      expect(row.expiresAt).toBeUndefined();
      const explicit = await fresh.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Limited?" }] },
        timeoutMs: 40,
      });
      expect(explicit.expiresAt).toBeDefined();
      await expect(
        fresh.wait(explicit.id, { timeoutMs: 40 })
      ).resolves.toMatchObject({
        status: "cancelled",
        reason: "interaction timed out",
      });
    } finally {
      await fresh.dispose();
    }
  });

  it("returns NO_PROVIDER at once and creates no row when no surface can answer", async () => {
    detach();
    const output = await tool.execute(
      { questions: [{ question: "Anyone there?" }] },
      execution(sessionId)
    );
    expect(output).toMatchObject({
      isError: true,
      error: { name: "UserQuestionError", code: "NO_PROVIDER" },
    });
    expect(output.content).toContain("best judgement");
    expect(output.content).toContain("what you assumed");
    expect(await context.sessions.history(sessionId)).toEqual([]);
  });

  it("refuses a live sub-agent with DELEGATED_CALLER and creates no row", async () => {
    for (const origin of ["subagent", "agentic", "workflow"]) {
      const child = await context.sessions.createSession({
        title: `child ${origin}`,
        origin,
      });
      const output = await tool.execute(
        { questions: [{ question: "Ask the user?" }] },
        execution(child.sessionId)
      );
      expect(output.isError).toBe(true);
      expect(output.error).toMatchObject({
        name: "UserQuestionError",
        code: "DELEGATED_CALLER",
      });
      expect(output.content).toContain("parent");
      expect(await interactions.listPending(child.sessionId)).toEqual([]);
    }
  });

  it("cancels the pending row and returns ASK_CANCELLED when the turn aborts", async () => {
    const controller = new AbortController();
    const pending = tool.execute(
      { questions: [{ question: "Abort me?" }] },
      execution(sessionId, controller.signal)
    );
    await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    controller.abort();
    const output = await pending;
    expect(output.isError).toBe(true);
    expect(output.error?.code).toBe("ASK_CANCELLED");
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });
});
