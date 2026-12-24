import "reflect-metadata";
import { TerminalError } from "../../../../plugins/terminal/src/shared/errors";
import { AskUserQuestionTool } from "../../../../plugins/terminal/src/backend/tools/ask-user-question.tool";
import { TerminalInteractionService } from "../../../../plugins/terminal/src/backend/services/TerminalInteractionService";
import {
  TerminalQuestionsService,
  tagVerifiedQuestionProvider,
  type TerminalQuestionProvider,
} from "../../../../plugins/terminal/src/backend/services/TerminalQuestionsService";
import { waitFor } from "../../core/tools/support";
import {
  bootTerminalUnit,
  openSession,
  resetTerminalServices,
  type TerminalUnitContext,
} from "./support";
import { describe, it, expect, beforeEach, beforeAll } from "vitest";

function execution(sessionId: string) {
  return {
    sessionId,
    workspaceRoot: process.cwd(),
    workingDirectory: process.cwd(),
  };
}

describe("AskUserQuestionTool (schema, serialization, cancellation)", () => {
  let context: TerminalUnitContext;
  let interactions: TerminalInteractionService;
  let questions: TerminalQuestionsService;
  let tool: AskUserQuestionTool;

  beforeAll(async () => {
    context = await bootTerminalUnit("ask-user-question-tool");
  });

  beforeEach(() => {
    resetTerminalServices();
    interactions = new TerminalInteractionService();
    interactions.configure({
      questionTimeoutMs: 2000,
      approvalTimeoutMs: 2000,
    });
    questions = new TerminalQuestionsService();
    tool = new AskUserQuestionTool(questions);
  });

  function registerRealProvider(): TerminalQuestionProvider {
    const provider: TerminalQuestionProvider = {
      id: "harness-terminal",
      ask: (request, options) =>
        questions.askAsProvider(request, options ?? {}),
    };
    tagVerifiedQuestionProvider(provider);
    questions.registerProvider(provider);
    return provider;
  }

  it("declares the model-facing schema without requiring approval", () => {
    expect(tool.name).toBe("ask_user_question");
    expect(tool.requiresApproval).toBe(false);
    const definition = tool.definition();
    expect(definition.parameters.required).toEqual(["questions"]);
    expect(definition.parameters.properties.questions.minItems).toBe(1);
  });

  it("rejects malformed arguments with INVALID_QUESTION before asking anyone", async () => {
    const cases: Array<Record<string, any>> = [
      {},
      { questions: [] },
      { questions: [{ question: "   " }] },
      { questions: [{ question: "ok", options: "not-an-array" }] },
      { questions: [{ question: "ok", options: [{}] }] },
      { questions: [{ header: "missing question" }] },
    ];

    for (const args of cases) {
      const output = await tool.execute(args, execution("invalid"));
      expect(output.isError).toBe(true);
      expect(output.error).toMatchObject({
        name: "QuestionValidationError",
        code: "INVALID_QUESTION",
      });
    }
  });

  it("serializes the ordered answers as JSON content with answer meta", async () => {
    registerRealProvider();
    const session = await openSession(context.sessions, "tool answer");

    const pending = tool.execute(
      {
        questions: [
          { question: "Pick one", options: [{ label: "red" }, { label: "blue" }] },
          { question: "Anything else?", header: "Notes" },
        ],
      },
      execution(session.sessionId)
    );

    const [row] = await waitFor(
      async () => interactions.pendingFor(session.sessionId),
      (rows) => rows.length === 1
    );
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
  });

  it("returns ASK_CANCELLED when the interaction is cancelled", async () => {
    registerRealProvider();
    const session = await openSession(context.sessions, "tool cancel");

    const pending = tool.execute(
      { questions: [{ question: "Continue?" }] },
      execution(session.sessionId)
    );
    const [row] = await waitFor(
      async () => interactions.pendingFor(session.sessionId),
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

  it("maps a terminal-domain failure to its own error name and code", async () => {
    questions.registerProvider({
      id: "failing",
      ask: async () => {
        throw new TerminalError("provider exploded", "ProviderFailure", 503);
      },
    });

    const output = await tool.execute(
      { questions: [{ question: "Will it work?" }] },
      execution("provider-failure")
    );
    expect(output.isError).toBe(true);
    expect(output.error?.code).toBe("503");
    expect(output.content).toContain("provider exploded");
  });

  it("maps an unexpected failure to QUESTION_ERROR", async () => {
    questions.registerProvider({
      id: "throwing",
      ask: async () => {
        throw new Error("boom");
      },
    });

    const output = await tool.execute(
      { questions: [{ question: "Will it work?" }] },
      execution("generic-failure")
    );
    expect(output.isError).toBe(true);
    expect(output.error).toMatchObject({
      name: "UserQuestionError",
      code: "QUESTION_ERROR",
    });
    expect(output.content).toBe("boom");
  });
});
