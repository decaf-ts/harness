import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import {
  LLM_STREAM_CHANNEL,
  type LlmStreamChunk,
} from "../../../src/backend/core/llm/LlmService";
import type { SessionEvent } from "../../../src/shared/session/models";
import { EchoTool } from "./fixtures/echo.tool";
import { afterEach, beforeEach, describe } from "vitest";

function installReporter(suite: string): TestReporter {
  const reporter = new TestReporter(suite);
  setReporter(reporter);
  return reporter;
}

function newReport(): ReportExpect {
  return new ReportExpect();
}

async function submitReport(
  reporter: TestReporter,
  report: ReportExpect,
  response: Record<string, any> = { status: 200, data: {} }
): Promise<void> {
  const rendered = report.getReport();
  try {
    await reportObjects(reporter, report, response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\n${rendered}`, { cause: error });
  }
}

describe("AgentLoopService end-to-end (RAM adapter + MockLlmService)", () => {
  const reporter = installReporter("integration-agent-loop");
  const workspaceRoot = process.cwd();
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let selector: LlmSelector;
  let mock: MockLlmService;
  let echo: EchoTool;
  let sessionId: string;
  let adapterAlias: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const bootMock = async (
    responses: Array<Record<string, any>>
  ): Promise<MockLlmService> => {
    mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: responses as any,
    });
    return mock;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-agent-loop-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    prompts = new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    selector = new LlmSelector();
    loop = new AgentLoopService();
    echo = new EchoTool();
    track(tools.register(echo));
    track(
      prompts.tools(() => ({
        schemas: [
          {
            name: echo.name,
            description: echo.description,
            parameters: echo.parameters,
          },
        ],
      }))
    );
    const session = await sessions.createSession({
      title: "agent loop",
      model: "mock-model",
    });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "records one request/header before each provider call in the turn sequence",
    async () => {
      const firstUsage = {
        inputTokens: 11,
        outputTokens: 5,
        totalTokens: 16,
      };
      const secondUsage = {
        inputTokens: 7,
        outputTokens: 3,
        totalTokens: 10,
        cacheReadTokens: 2,
      };
      await bootMock([
        {
          toolCalls: [
            {
              id: "call-1",
              name: "echo",
              arguments: JSON.stringify({ text: "hi" }),
            },
          ],
          finishReason: "tool-calls",
          usage: firstUsage,
        },
        {
          reasoning: "done reasoning",
          text: "final answer",
          finishReason: "stop",
          usage: secondUsage,
        },
      ]);

      const live = {
        turns: [] as unknown[],
        streams: [] as LlmStreamChunk[],
        assistants: [] as unknown[],
        toolResults: [] as unknown[],
      };
      const turnSubscription = bus
        .observable("turn/start")
        .subscribe((payload) => live.turns.push(payload));
      track(() => turnSubscription.unsubscribe());
      const streamSubscription = bus
        .observable<LlmStreamChunk>(LLM_STREAM_CHANNEL)
        .subscribe((chunk) => live.streams.push(chunk));
      track(() => streamSubscription.unsubscribe());
      const assistantSubscription = bus
        .observable("assistant/message")
        .subscribe((payload) => live.assistants.push(payload));
      track(() => assistantSubscription.unsubscribe());
      const toolResultSubscription = bus
        .observable("tool/result")
        .subscribe((payload) => live.toolResults.push(payload));
      track(() => toolResultSubscription.unsubscribe());

      const result = await loop.runTurn(sessionId, "hello agent", {
        llm: mock,
        model: "mock-model",
      });

      const report = newReport();
      report.assertToBe(
        sessions,
        new SessionLogService(),
        "shared sessions singleton"
      );
      report.assertToBe(
        tools,
        new ToolRegistry(),
        "shared tools singleton"
      );
      report.assertToBe(
        prompts,
        new SystemPromptService(),
        "shared prompts singleton"
      );
      report.assertToBe(
        selector,
        new LlmSelector(),
        "shared llm selector singleton"
      );

      const types = result.events.map((event) => event.type);
      report.assertToEqual(
        [
          "turn/start",
          "step/start",
          "user/message",
          "system/message",
          "request/header",
          "assistant/message",
          "tool/call",
          "tool/result",
          "step/end",
          "step/start",
          "request/header",
          "assistant/message",
          "step/end",
          "turn/end",
        ],
        types,
        "durable event sequence"
      );

      const headers = result.events.filter(
        (event) => event.type === "request/header"
      ) as SessionEvent[];
      report.assertToBe(2, headers.length, "one request/header per provider call");
      for (const headerEvent of headers) {
        const payload = headerEvent.payload as Record<string, any>;
        report.assertToBe(
          true,
          Array.isArray(payload.header?.tools) &&
            payload.header.tools.some((tool: any) => tool.name === "echo"),
          "header.tools includes echo"
        );
        report.assertToBe(
          true,
          typeof payload.header?.system === "string" &&
            payload.header.system.length > 0,
          "header.system is non-empty"
        );
        report.assertToBe(
          true,
          Array.isArray(payload.request?.messages) &&
            payload.request.messages.length > 0,
          "request.messages snapshot is present"
        );
        report.assertToBe(
          true,
          Array.isArray(payload.request?.toolNames) &&
            payload.request.toolNames.includes("echo"),
          "request.toolNames includes echo"
        );
        report.assertToBe(
          true,
          headerEvent.seq <
            result.events.find(
              (event) =>
                event.type === "assistant/message" && event.seq > headerEvent.seq
            )!.seq,
          "request/header precedes its assistant/message"
        );
      }

      const toolResultEvents = result.events.filter(
        (event) => event.type === "tool/result"
      );
      report.assertToBe(
        1,
        toolResultEvents.length,
        "tool/result persisted exactly once"
      );
      report.assertToBe(1, echo.calls.length, "tool executions");
      report.assertToEqual(
        [{ text: "hi" }],
        echo.calls,
        "tool arguments"
      );
      report.assertToBe(
        "Echo(hi)",
        (toolResultEvents[0].payload as any).result.content,
        "tool result content"
      );

      const messages = await sessions.deriveMessages(sessionId);
      report.assertToEqual(
        ["user", "system", "assistant", "tool", "assistant"],
        messages.map((message) => message.role),
        "derived message roles"
      );
      report.assertToBe(
        "call-1",
        messages[2].toolCalls?.[0]?.id,
        "assistant tool call id"
      );
      report.assertToBe(
        "call-1",
        (messages[3] as any).tool_call_id,
        "tool result call id"
      );
      report.assertToBe(
        "Echo(hi)",
        messages[3].content,
        "tool transcript content"
      );
      const finalBlocks = messages[4].content as Array<Record<string, any>>;
      report.assertToBe(
        "done reasoning",
        finalBlocks[0].text,
        "final reasoning block"
      );
      report.assertToBe(
        "final answer",
        finalBlocks[1].text,
        "final text block"
      );

      const turnEnd = result.events.find(
        (event) => event.type === "turn/end"
      ) as SessionEvent;
      report.assertToEqual(
        { status: "done", steps: 2, finishReason: "stop" },
        {
          status: turnEnd.payload.status,
          steps: turnEnd.payload.steps,
          finishReason: turnEnd.payload.finishReason,
        },
        "turn end outcome"
      );
      report.assertToEqual(
        {
          inputTokens: 18,
          outputTokens: 8,
          totalTokens: 26,
          cacheReadTokens: 2,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
        },
        turnEnd.payload.usage,
        "aggregated usage"
      );
      report.assertToBe("stop", result.finishReason, "result finish reason");
      report.assertToBe(2, result.steps, "result steps");
      report.assertToBe(false, result.cancelled, "result cancelled");
      report.assertToBe(
        "final answer",
        result.response?.message.content,
        "result response content"
      );

      report.assertToBeGreaterThan(
        0,
        live.turns.length,
        "live turn/start frames"
      );
      report.assertToBeGreaterThan(
        0,
        live.streams.length,
        "live llm/stream frames"
      );
      report.assertToBe(
        2,
        live.assistants.length,
        "live assistant/message frames"
      );
      report.assertToBe(
        1,
        live.toolResults.length,
        "live tool/result frames"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { types, turnEnd: turnEnd.payload },
      });
    }
  );

  void itReportsOnFailure(
    "pre-step abort records no request/header",
    async () => {
      await bootMock([{ text: "should not run", finishReason: "stop" }]);
      const controller = new AbortController();
      track(
        bus.register("agent/pre-step", "waterfall", (payload: any) => {
          controller.abort();
          return payload;
        })
      );

      const result = await loop.runTurn(sessionId, "cancel me", {
        llm: mock,
        model: "mock-model",
        signal: controller.signal,
      });

      const report = newReport();
      report.assertToEqual(
        ["turn/start", "step/start", "user/message", "step/end", "turn/end"],
        result.events.map((event) => event.type),
        "cancelled event sequence"
      );
      report.assertToBe(
        false,
        result.events.some((event) => event.type === "request/header"),
        "no request/header on the pre-step abort path"
      );
      report.assertToBe(true, result.cancelled, "result cancelled");
      report.assertToBe(0, echo.calls.length, "no tool execution");

      const history = await sessions.history(sessionId);
      report.assertToEqual(
        ["cancel me"],
        history
          .filter((event) => event.type === "user/message")
          .map((event) => event.payload?.content),
        "the stopped message is stored once"
      );
      report.assertToBe(
        0,
        history.filter((event) => event.type === "system/message").length,
        "no system message before a request"
      );

      const stepEnd = result.events.find(
        (event) => event.type === "step/end"
      ) as SessionEvent;
      report.assertToBe(
        true,
        stepEnd.payload.cancelled,
        "step/end cancelled flag"
      );
      const turnEnd = result.events.find(
        (event) => event.type === "turn/end"
      ) as SessionEvent;
      report.assertToBe(
        "cancelled",
        turnEnd.payload.status,
        "turn/end status"
      );
      report.assertToBe(
        1,
        mock.pendingResponses,
        "no mock response consumed"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { types: result.events.map((event) => event.type) },
      });
    }
  );

  void itReportsOnFailure(
    "stops at maxSteps with a max-tokens turn end and no dangling step",
    async () => {
      await bootMock([
        {
          toolCalls: [
            {
              id: "call-a",
              name: "echo",
              arguments: JSON.stringify({ text: "one" }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 1, outputTokens: 1 },
        },
        {
          toolCalls: [
            {
              id: "call-b",
              name: "echo",
              arguments: JSON.stringify({ text: "two" }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 1, outputTokens: 1 },
        },
      ]);

      const result = await loop.runTurn(sessionId, "keep going", {
        llm: mock,
        model: "mock-model",
        maxSteps: 2,
      });

      const report = newReport();
      const types = result.events.map((event) => event.type);
      report.assertToBe(
        2,
        types.filter((type) => type === "step/start").length,
        "step/start count"
      );
      report.assertToBe(
        2,
        types.filter((type) => type === "step/end").length,
        "step/end count"
      );
      report.assertToBe(
        "turn/end",
        types[types.length - 1],
        "last event is turn/end"
      );
      const lastStepEnd = types.lastIndexOf("step/end");
      const lastStepStart = types.lastIndexOf("step/start");
      report.assertToBe(
        true,
        lastStepStart < lastStepEnd,
        "no dangling step/start"
      );
      report.assertToBe(
        "max-tokens",
        result.finishReason,
        "result finish reason"
      );
      report.assertToBe(2, echo.calls.length, "tool executions");

      const turnEnd = result.events.find(
        (event) => event.type === "turn/end"
      ) as SessionEvent;
      report.assertToBe(
        "max-tokens",
        turnEnd.payload.finishReason,
        "turn/end finish reason"
      );
      report.assertToBe("done", turnEnd.payload.status, "turn/end status");
      report.assertToBe(2, turnEnd.payload.steps, "turn/end steps");

      await submitReport(reporter, report, {
        status: 200,
        data: { types, turnEnd: turnEnd.payload },
      });
    }
  );
});
