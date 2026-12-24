import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { AskUserQuestionTool } from "../../../../src/backend/core/interaction/tools";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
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

  beforeEach(async () => {
    context = await bootInteractionUnit("core-ask-user-tool");
    interactions = new InteractionService();
    await interactions.initialize({
      adapter: "ram",
      alias: `harness-ask-user-${randomUUID()}`,
      questionTimeoutMs: 2000,
    });
    tool = new AskUserQuestionTool(interactions);
    sessionId = (await context.sessions.createSession({ title: "ask_user" })).sessionId;
  });

  afterEach(async () => {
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
      code: "ASK_CANCELLED",
    });
    expect(output.content).toContain("timed out");
    expect(output.content).not.toBe("The user cancelled the question.");

    const history = await context.sessions.history(sessionId);
    const cancelled = history.find((event) => event.type === "interaction/cancelled");
    expect(cancelled?.payload).toMatchObject({
      interaction: { status: "cancelled", reason: "interaction timed out" },
    });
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
