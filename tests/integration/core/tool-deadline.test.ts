import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  TOOL_TIMEOUT_CODE,
  createToolDeadlineHooks,
  type ToolDeadlinePolicy,
  type ToolPipelineContext,
  type ToolPostExecutionContext,
} from "../../../src/backend/core/tools/pipeline";
import type {
  ToolOutput,
} from "../../../src/backend/core/tools/Tool";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { SessionEvent } from "../../../src/shared/session/models";
import * as timeoutPrimitive from "@decaf-ts/integrations";
import {
  ProbeTool,
  installReporter,
  newReport,
  submitReport,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe, vi } from "vitest";

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("integration: a hung tool cannot block an agent turn", () => {
  const reporter = installReporter("integration-tool-deadline");
  const workspaceRoot = process.cwd();
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let mock: MockLlmService;
  let hung: ProbeTool;
  let sessionId: string;
  let adapterAlias: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const policy: ToolDeadlinePolicy = {
    maxTimeoutMs: 5000,
    timeoutPrimitive,
    resolve: ({ tool }) => (tool.name === "tool-hang" ? 80 : undefined),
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
    adapterAlias = `harness-tool-deadline-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    new SystemPromptService();
    tools = new ToolRegistry();

    const hooks = createToolDeadlineHooks(policy);
    track(
      bus.register<ToolPipelineContext>(
        TOOL_PRE_EXECUTE_EVENT,
        "bail",
        hooks.preExecute
      )
    );
    track(
      bus.register<ToolPostExecutionContext>(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        hooks.postExecute
      )
    );

    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    new LlmSelector();
    loop = new AgentLoopService();
    hung = new ProbeTool(
      "tool-hang",
      () => new Promise<ToolOutput>(() => undefined)
    );
    track(tools.register(hung));
    const session = await sessions.createSession({
      title: "hung tool turn",
      model: "mock-model",
    });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "STEP 1 - the turn completes and persists a structured TOOL_TIMEOUT tool/result",
    async () => {
      const report = newReport();
      await bootMock([
        {
          toolCalls: [
            {
              id: "call-hang",
              name: "tool-hang",
              arguments: JSON.stringify({}),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 3, outputTokens: 1 },
        },
        {
          reasoning: "recovered from the timed-out tool",
          text: "recovered after timeout",
          finishReason: "stop",
          usage: { inputTokens: 4, outputTokens: 2 },
        },
      ]);

      const started = Date.now();
      const result = await loop.runTurn(sessionId, "call the hung tool", {
        llm: mock,
        model: "mock-model",
      });
      const elapsed = Date.now() - started;

      report.assertToBe("stop", result.finishReason, "turn finish reason");
      report.assertToBe(2, result.steps, "turn steps");
      report.assertToBe(false, result.cancelled, "turn not cancelled");
      report.assertToBeLessThan(3000, elapsed, "turn bounded elapsed time");
      report.assertToBe(
        "recovered after timeout",
        result.response?.message.content,
        "turn final response"
      );

      const toolResults = result.events.filter(
        (event) => event.type === "tool/result"
      ) as SessionEvent[];
      report.assertToBe(1, toolResults.length, "one tool/result event");
      const durable = toolResults[0].payload as any;
      report.assertToBe(true, durable.result.isError, "durable result isError");
      report.assertToBe(
        "ToolTimeoutError",
        durable.result.error?.name,
        "durable error name"
      );
      report.assertToBe(
        TOOL_TIMEOUT_CODE,
        durable.result.error?.code,
        "durable error code"
      );
      report.assertToBe(
        true,
        durable.result.meta?.timedOut,
        "durable result timedOut"
      );

      const history = await sessions.history(sessionId);
      const persisted = history.filter((event) => event.type === "tool/result");
      report.assertToBe(1, persisted.length, "persisted tool/result count");
      report.assertToBe(
        TOOL_TIMEOUT_CODE,
        (persisted[0].payload as any).result.error?.code,
        "persisted tool/result error code"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          elapsed,
          types: result.events.map((event) => event.type),
          toolResult: durable.result,
        },
      });
    }
  );
});
