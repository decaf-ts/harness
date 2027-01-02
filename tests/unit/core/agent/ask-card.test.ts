import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { AskUserQuestionTool } from "../../../../src/backend/core/interaction/tools";
import { registerInteractionEventTypes } from "../../../../src/backend/core/events/interaction-events";
import {
  AgentLoopService,
  type LlmServiceLike,
} from "../../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { LlmRequest } from "../../../../src/backend/core/llm/interfaces";
import {
  Tool,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../../src/backend/core/tools/Tool";
import { waitFor } from "../tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

class PingTool extends Tool {
  override readonly name = "ping";
  override readonly description = "Returns pong";
  override readonly parameters = {
    type: "object",
    properties: {},
    additionalProperties: false,
  };

  override async execute(
    _args: Record<string, any>,
    _context: ToolExecutionContext
  ): Promise<ToolOutput> {
    return { content: "pong" };
  }
}

const ASK_ARGS = JSON.stringify({
  questions: [
    {
      question: "Which color do you prefer?",
      options: [{ label: "red" }, { label: "blue" }],
    },
  ],
});

describe("AgentLoopService question card guarantee", () => {
  const workspaceRoot = process.cwd();
  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let tools: ToolRegistry;
  let interactions: InteractionService;
  let loop: AgentLoopService;
  let detach: () => void;
  let sessionId: string;
  let interactionAlias: string;
  let sessionAlias: string;
  let seen: LlmRequest[];
  const cleanups: Array<() => void> = [];

  const bootMock = async (
    responses: Array<Record<string, any>>
  ): Promise<MockLlmService> => {
    const mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: responses as any,
    });
    return mock;
  };

  const recorder = (client: LlmServiceLike): LlmServiceLike => ({
    stream: (request, onChunk, ...args) => {
      seen.push(request);
      return client.stream(request, onChunk, ...args);
    },
  });

  const run = (
    mock: LlmServiceLike,
    extra: Record<string, any> = {},
    input: any = "hello"
  ) =>
    loop.runTurn(sessionId, input, {
      llm: mock,
      model: "mock-model",
      wrapClient: recorder,
      ...extra,
    });

  const card = async () => {
    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    return row;
  };

  beforeEach(async () => {
    registerInteractionEventTypes();
    bus = new EventBus();
    bus.clear();
    sessionAlias = `harness-ask-card-sessions-${randomUUID()}`;
    interactionAlias = `harness-ask-card-interactions-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: sessionAlias });
    prompts = new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const ping = new PingTool();
    cleanups.push(tools.register(ping));
    cleanups.push(
      prompts.tools(() => ({
        schemas: tools.list(),
      }))
    );
    interactions = new InteractionService();
    await interactions.initialize({
      adapter: "ram",
      alias: interactionAlias,
      questionTimeoutMs: 0,
    });
    detach = interactions.attachSurface();
    const ask = new AskUserQuestionTool(interactions);
    cleanups.push(tools.register(ask));
    loop = new AgentLoopService();
    const session = await sessions.createSession({
      title: "ask card",
      model: "mock-model",
    });
    sessionId = session.sessionId;
    seen = [];
  });

  afterEach(async () => {
    detach?.();
    await interactions?.dispose();
    while (cleanups.length) cleanups.pop()?.();
    bus.clear();
    Adapter.unregister(sessionAlias);
    Adapter.unregister(interactionAlias);
  });

  it("opens the card for a question in text and sends the answer back to the model", async () => {
    const mock = await bootMock([
      {
        text: "I can use either color. Which color do you prefer?",
        finishReason: "stop",
        usage: { inputTokens: 1, outputTokens: 1 },
      },
      {
        toolCalls: [{ id: "call-1", name: "ask_user", arguments: ASK_ARGS }],
        finishReason: "tool-calls",
        usage: { inputTokens: 2, outputTokens: 2 },
      },
      {
        text: "Using blue.",
        finishReason: "stop",
        usage: { inputTokens: 3, outputTokens: 3 },
      },
    ]);

    const pending = run(mock);
    const row = await card();
    expect(row.kind).toBe("question");
    expect(row.payload.questions).toEqual([
      {
        question: "Which color do you prefer?",
        options: [{ label: "red" }, { label: "blue" }],
      },
    ]);
    expect(seen).toHaveLength(2);
    expect(seen[0].toolChoice).toBeUndefined();
    expect(seen[1].toolChoice).toEqual({
      type: "function",
      function: { name: "ask_user" },
    });
    await interactions.submit(row.id, {
      answer: { answers: [{ selected: ["blue"] }] },
    });

    const result = await pending;
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(3);
    expect(result.usage).toMatchObject({ inputTokens: 6, outputTokens: 6 });
    expect(seen).toHaveLength(3);
    expect(seen[2].toolChoice).toBeUndefined();
    const last = JSON.stringify(seen[2].messages);
    expect(last).toContain("I can use either color. Which color do you prefer?");
    expect(last).toContain("blue");

    const history = await sessions.history(sessionId);
    const types = history.map((event) => event.type);
    expect(types).toContain("interaction/question");
    expect(types).toContain("interaction/answer");
    expect(types).toContain("tool/call");
    expect(types).toContain("tool/result");
    const assistant = history.find(
      (event) =>
        event.type === "assistant/message" &&
        JSON.stringify(event.payload.message.content).includes("Which color")
    );
    expect(assistant).toBeDefined();
  });

  it("ends the turn as today when the answer asks nothing", async () => {
    const mock = await bootMock([{ text: "All done.", finishReason: "stop" }]);
    const result = await run(mock);
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(1);
    expect(seen).toHaveLength(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
    expect(
      (await sessions.history(sessionId)).some((event) =>
        event.type.startsWith("interaction/")
      )
    ).toBe(false);
  });

  it("does not force after an answer cut by the output token limit", async () => {
    const mock = await bootMock([
      { text: "Which one?", finishReason: "length" as any },
    ]);
    const result = await run(mock);
    expect(result.finishReason).toBe("max-tokens");
    expect(result.steps).toBe(1);
    expect(seen).toHaveLength(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("does not force when the step limit is already reached", async () => {
    const mock = await bootMock([
      { text: "Which one?", finishReason: "stop" },
    ]);
    const result = await run(mock, { maxSteps: 1 });
    expect(result.steps).toBe(1);
    expect(seen).toHaveLength(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("does not force when ask_user is not among the tools allowed for the turn", async () => {
    const mock = await bootMock([
      { text: "Which one?", finishReason: "stop" },
    ]);
    const result = await run(mock, { toolNames: ["ping"] });
    expect(result.steps).toBe(1);
    expect(seen).toHaveLength(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("does not force for a delegated child session", async () => {
    const child = await sessions.createSession({
      title: "child",
      model: "mock-model",
      origin: "subagent",
    });
    const mock = await bootMock([
      { text: "Which one?", finishReason: "stop" },
    ]);
    const result = await loop.runTurn(child.sessionId, "hello", {
      llm: mock,
      model: "mock-model",
      wrapClient: recorder,
    });
    expect(result.steps).toBe(1);
    expect(await interactions.listPending(child.sessionId)).toEqual([]);
  });

  it("does not force when no surface can answer a question", async () => {
    detach();
    detach = () => undefined;
    const mock = await bootMock([
      { text: "Which one?", finishReason: "stop" },
    ]);
    const result = await run(mock);
    expect(result.steps).toBe(1);
    expect(seen).toHaveLength(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("does not force for a scheduled run", async () => {
    const mock = await bootMock([
      { text: "Which one?", finishReason: "stop" },
    ]);
    const result = await run(
      mock,
      {},
      {
        content: "scheduled hello",
        id: "sched-1",
        message: {
          id: "sched-1",
          role: "user",
          content: "scheduled hello",
          source: { kind: "schedule", scheduleId: "s", occurrenceAt: 1 },
        },
      }
    );
    expect(result.steps).toBe(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("does not force when the provider runs its own tools", async () => {
    const mock = await bootMock([
      { text: "Which one?", finishReason: "stop" },
    ]);
    const own: LlmServiceLike = {
      modelName: "mock-model",
      providerDescriptor: (id: string) =>
        id === "custom" ? { ownTools: true } : undefined,
      stream: (request, onChunk, ...args) =>
        mock.stream(request, onChunk, ...args),
    } as LlmServiceLike & {
      providerDescriptor: (id: string) => { ownTools?: boolean } | undefined;
    };
    const result = await run(own, { wrapClient: undefined });
    expect(result.steps).toBe(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("falls back to the card when the forced step is refused by the provider", async () => {
    const mock = await bootMock([
      {
        text: "I need your choice. Which option do you prefer?",
        finishReason: "stop",
      },
      {
        error:
          "LLM request failed with status 400: thinking may not be enabled when tool_choice forces tool use",
      },
      { text: "Going with the default.", finishReason: "stop" },
    ]);

    const pending = run(mock);
    const row = await card();
    expect(row.payload.questions).toEqual([
      { question: "Which option do you prefer?" },
    ]);
    await interactions.submit(row.id, {
      answer: { answers: [{ selected: [], custom: "the blue one" }] },
    });

    const result = await pending;
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(3);
    expect(seen).toHaveLength(3);
    expect(seen[1].toolChoice).toEqual({
      type: "function",
      function: { name: "ask_user" },
    });
    expect(JSON.stringify(seen[1].messages)).toContain(
      "I need your choice. Which option do you prefer?"
    );
    expect(JSON.stringify(seen[2].messages)).toContain("the blue one");

    const history = await sessions.history(sessionId);
    expect(
      history.some(
        (event) =>
          event.type === "developer/message" &&
          String(event.payload.message.content).includes("the blue one")
      )
    ).toBe(true);
  });

  it("falls back to the card when the forced step answers text", async () => {
    const mock = await bootMock([
      { text: "Which file should I open?", finishReason: "stop" },
      { text: "Sorry. Which file should I open?", finishReason: "stop" },
      { text: "Opened it.", finishReason: "stop" },
    ]);

    const pending = run(mock);
    const row = await card();
    expect(row.payload.questions).toEqual([
      { question: "Which file should I open?" },
    ]);
    await interactions.submit(row.id, {
      answer: { answers: [{ selected: [], custom: "README.md" }] },
    });

    const result = await pending;
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(3);
    const last = JSON.stringify(seen.at(-1)!.messages);
    expect(last).toContain("Which file should I open?");
    expect(last).toContain("README.md");
  });

  it("falls back to the card when the forced call sends bad arguments", async () => {
    const mock = await bootMock([
      { text: "Which option do you prefer?", finishReason: "stop" },
      {
        toolCalls: [{ id: "call-bad", name: "ask_user", arguments: "{" }],
        finishReason: "tool-calls",
      },
      { text: "Done.", finishReason: "stop" },
    ]);

    const pending = run(mock);
    const row = await card();
    expect(row.payload.questions).toEqual([
      { question: "Which option do you prefer?" },
    ]);
    await interactions.submit(row.id, {
      answer: { answers: [{ selected: [], custom: "option A" }] },
    });

    const result = await pending;
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(3);
    const history = await sessions.history(sessionId);
    expect(
      history.some(
        (event) =>
          event.type === "tool/result" &&
          JSON.stringify(event.payload).includes("INVALID_QUESTION")
      )
    ).toBe(true);
    expect(JSON.stringify(seen.at(-1)!.messages)).toContain("option A");
  });

  it("ends the turn as it is when the person cancels the card", async () => {
    const mock = await bootMock([
      { text: "Which option do you prefer?", finishReason: "stop" },
      {
        toolCalls: [{ id: "call-1", name: "ask_user", arguments: ASK_ARGS }],
        finishReason: "tool-calls",
      },
      { text: "Okay. Which one then?", finishReason: "stop" },
    ]);

    const pending = run(mock);
    const row = await card();
    await interactions.cancel(row.id, "user cancelled");

    const result = await pending;
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(3);
    expect(seen).toHaveLength(3);
    expect(seen[2].toolChoice).toBeUndefined();
    const questions = (await sessions.history(sessionId)).filter(
      (event) => event.type === "interaction/question"
    );
    expect(questions).toHaveLength(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("does not force after a model-initiated ask_user card was cancelled in the same turn", async () => {
    const mock = await bootMock([
      {
        toolCalls: [{ id: "call-1", name: "ask_user", arguments: ASK_ARGS }],
        finishReason: "tool-calls",
      },
      { text: "Okay. Which one then?", finishReason: "stop" },
      {
        toolCalls: [{ id: "call-2", name: "ask_user", arguments: ASK_ARGS }],
        finishReason: "tool-calls",
      },
    ]);

    const pending = run(mock);
    void pending.catch(() => undefined);
    const row = await card();
    await interactions.cancel(row.id, "user cancelled");

    const result = await Promise.race([
      pending,
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("the turn did not end: the card reopened")),
          1000
        )
      ),
    ]);
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(2);
    expect(
      (await sessions.history(sessionId)).filter(
        (event) => event.type === "interaction/question"
      )
    ).toHaveLength(1);
  });

  it("ends the turn as it is when the person cancels the fallback card", async () => {
    const mock = await bootMock([
      { text: "Which option do you prefer?", finishReason: "stop" },
      { error: "LLM request failed with status 400" },
      { text: "never used", finishReason: "stop" },
    ]);

    const pending = run(mock);
    const row = await card();
    await interactions.cancel(row.id, "user cancelled");

    const result = await pending;
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(2);
    expect(seen).toHaveLength(2);
    const history = await sessions.history(sessionId);
    expect(
      history.some((event) => event.type === "developer/message")
    ).toBe(false);
    expect(
      history.some(
        (event) =>
          event.type === "assistant/message" &&
          JSON.stringify(event.payload.message.content).includes(
            "Which option do you prefer?"
          )
      )
    ).toBe(true);
  });

  it("opens a new card for a second question after a first answer", async () => {
    const secondArgs = JSON.stringify({
      questions: [{ question: "Which file should I edit?" }],
    });
    const mock = await bootMock([
      { text: "First, which color do you prefer?", finishReason: "stop" },
      {
        toolCalls: [{ id: "call-1", name: "ask_user", arguments: ASK_ARGS }],
        finishReason: "tool-calls",
      },
      { text: "Second, which file should I edit?", finishReason: "stop" },
      {
        toolCalls: [{ id: "call-2", name: "ask_user", arguments: secondArgs }],
        finishReason: "tool-calls",
      },
      { text: "All set.", finishReason: "stop" },
    ]);

    const pending = run(mock);
    const first = await card();
    expect(first.payload.questions[0].question).toBe("Which color do you prefer?");
    await interactions.submit(first.id, {
      answer: { answers: [{ selected: ["red"] }] },
    });
    const second = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1 && rows[0].id !== first.id
    ).then(
      (rows) =>
        rows[0]
    );
    expect(second.payload.questions).toEqual([
      { question: "Which file should I edit?" },
    ]);
    await interactions.submit(second.id, {
      answer: { answers: [{ selected: [], custom: "README.md" }] },
    });

    const result = await pending;
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(5);
    expect(seen).toHaveLength(5);
    expect(seen[3].toolChoice).toEqual({
      type: "function",
      function: { name: "ask_user" },
    });
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "interaction/question")
    ).toHaveLength(2);
    expect(
      history.filter((event) => event.type === "tool/result")
    ).toHaveLength(2);
  });

  it("does not force the card when the switch of the agents settings is off", async () => {
    loop.configure({ questionCardOnQuestion: false });
    const mock = await bootMock([
      {
        text: "I can use either color. Which color do you prefer?",
        finishReason: "stop",
        usage: { inputTokens: 1, outputTokens: 1 },
      },
    ]);
    const result = await run(mock);
    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(1);
    expect(seen).toHaveLength(1);
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });

  it("refuses a question card switch that is not a boolean", () => {
    expect(() =>
      loop.configure({ questionCardOnQuestion: "off" as never })
    ).toThrow(/questionCardOnQuestion must be a boolean/);
  });

  it("rejects an invalid configuration before changing any state", () => {
    loop.configure({ maxSteps: 3, questionCardOnQuestion: true });
    expect(() =>
      loop.configure({ maxSteps: 7, questionCardOnQuestion: "off" as never })
    ).toThrow(/questionCardOnQuestion must be a boolean/);
    expect((loop as unknown as { maxSteps: number }).maxSteps).toBe(3);
  });
});
