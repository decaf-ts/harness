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
  type ToolPostExecutionContext,
} from "../../../src/backend/core/tools/pipeline";
import type { ToolExecutionContext, ToolOutput } from "../../../src/backend/core/tools/Tool";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { SessionEvent } from "../../../src/shared/session/models";
import {
  ProbeTool,
  installReporter,
  newReport,
  submitReport,
  toolCall,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe, vi } from "vitest";

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
} {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("integration: turn cancellation reaches tool execution", () => {
  const reporter = installReporter("integration-tool-cancel");
  const workspaceRoot = process.cwd();
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let mock: MockLlmService;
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
    adapterAlias = `harness-tool-cancel-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    new LlmSelector();
    loop = new AgentLoopService();
    const session = await sessions.createSession({
      title: "tool cancel",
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
    "ToolRegistry.execute with an already-aborted signal returns ToolCancelledError 499 without invoking the tool",
    async () => {
      const report = newReport();
      const probe = new ProbeTool("probe-cancel", () => "should not run");
      track(tools.register(probe));
      const postResults: ToolPostExecutionContext[] = [];
      track(
        bus.register<ToolPostExecutionContext>(
          TOOL_POST_EXECUTE_EVENT,
          "serial",
          (payload) => {
            postResults.push(payload);
            return payload;
          }
        )
      );
      const controller = new AbortController();
      controller.abort();

      const results = await tools.execute(
        sessionId,
        [toolCall("call-aborted", "probe-cancel", {})],
        { signal: controller.signal }
      );

      report.assertToBe(1, results.length, "one result");
      report.assertToBe(true, results[0].isError, "result isError");
      report.assertToBe(
        "ToolCancelledError",
        results[0].error?.name,
        "result error name"
      );
      report.assertToBe("499", results[0].error?.code, "result error code");
      report.assertToContain(
        results[0].content,
        "Tool call cancelled",
        "result content"
      );
      report.assertToBe(0, probe.calls, "tool body not invoked");
      report.assertToBe(1, postResults.length, "post-execute ran");
      report.assertToBe(
        "ToolCancelledError",
        postResults[0].result.error?.name,
        "post-execute saw the cancelled result"
      );

      const history = await sessions.history(sessionId);
      const toolResults = history.filter(
        (event) => event.type === "tool/result"
      ) as SessionEvent[];
      report.assertToBe(1, toolResults.length, "tool/result appended");
      const payload = toolResults[0].payload as any;
      report.assertToBe("call-aborted", payload.result.callId, "durable call id");
      report.assertToBe(
        "ToolCancelledError",
        payload.result.error?.name,
        "durable error name"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { result: results[0] },
      });
    }
  );

  void itReportsOnFailure(
    "in-flight tool sees its context signal abort and no later batch call starts",
    async () => {
      const report = newReport();
      const started = deferred<void>();
      let sawAborted = false;
      let hangSignal: AbortSignal | undefined;
      const hang = new ProbeTool(
        "probe-hang",
        async (_args, context: ToolExecutionContext): Promise<ToolOutput> => {
          hangSignal = context.signal;
          started.resolve();
          await new Promise<void>((resolve) => {
            if (context.signal?.aborted) {
              sawAborted = true;
              resolve();
              return;
            }
            context.signal?.addEventListener(
              "abort",
              () => {
                sawAborted = context.signal?.aborted === true;
                resolve();
              },
              { once: true }
            );
          });
          return { content: "stopped cooperatively" };
        }
      );
      const later = new ProbeTool("probe-later", () => "should not run");
      track(tools.register(hang));
      track(tools.register(later));
      const controller = new AbortController();

      const running = tools.execute(
        sessionId,
        [
          toolCall("call-hang", "probe-hang", {}),
          toolCall("call-later", "probe-later", {}),
        ],
        { signal: controller.signal, maxConcurrent: 1 }
      );
      await started.promise;
      report.assertToBeDefined(hangSignal, "tool received a context signal");
      report.assertToBe(false, hangSignal?.aborted, "signal live before abort");
      controller.abort();
      const results = await running;

      report.assertToBe(true, sawAborted, "in-flight tool saw the abort");
      report.assertToBe(true, hangSignal?.aborted, "context signal aborted");
      report.assertToBe(1, hang.calls, "first tool invoked once");
      report.assertToBe(0, later.calls, "later batch call not invoked");
      report.assertToBe(false, results[0].isError, "first result returned");
      report.assertToBe(true, results[1].isError, "later result is failed");
      report.assertToBe(
        "ToolCancelledError",
        results[1].error?.name,
        "later result cancelled"
      );
      report.assertToBe("499", results[1].error?.code, "later result code");

      const history = await sessions.history(sessionId);
      report.assertToBe(
        2,
        history.filter((event) => event.type === "tool/result").length,
        "both tool/result rows appended"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { results },
      });
    }
  );

  void itReportsOnFailure(
    "AgentLoopService.runTurn tool turn aborted through its AbortController ends cancelled and starts no later tool call",
    async () => {
      const report = newReport();
      const started = deferred<void>();
      let sawAborted = false;
      const hang = new ProbeTool(
        "probe-hang",
        async (_args, context: ToolExecutionContext): Promise<ToolOutput> => {
          started.resolve();
          await new Promise<void>((resolve) => {
            if (context.signal?.aborted) {
              sawAborted = true;
              resolve();
              return;
            }
            context.signal?.addEventListener(
              "abort",
              () => {
                sawAborted = context.signal?.aborted === true;
                resolve();
              },
              { once: true }
            );
          });
          return { content: "stopped cooperatively" };
        }
      );
      const later = new ProbeTool("probe-later", () => "should not run");
      track(tools.register(hang));
      track(tools.register(later));
      await bootMock([
        {
          toolCalls: [
            {
              id: "call-hang",
              name: "probe-hang",
              arguments: JSON.stringify({}),
            },
            {
              id: "call-later",
              name: "probe-later",
              arguments: JSON.stringify({}),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 3, outputTokens: 1 },
        },
        {
          text: "should not be requested",
          finishReason: "stop",
          usage: { inputTokens: 1, outputTokens: 1 },
        },
      ]);

      const controller = new AbortController();
      const running = loop.runTurn(sessionId, "run tools", {
        llm: mock,
        model: "mock-model",
        signal: controller.signal,
      });
      await started.promise;
      controller.abort();
      const result = await running;

      report.assertToBe(true, sawAborted, "tool saw the turn abort");
      report.assertToBe(true, result.cancelled, "turn result cancelled");
      report.assertToBe(1, hang.calls, "first tool invoked once");
      report.assertToBe(0, later.calls, "later tool call not invoked");
      report.assertToBe(
        1,
        mock.pendingResponses,
        "no further provider call consumed"
      );
      const turnEnd = result.events.find(
        (event) => event.type === "turn/end"
      ) as SessionEvent;
      report.assertToBe(
        "cancelled",
        turnEnd.payload.status,
        "durable turn/end status"
      );
      const toolResults = result.events.filter(
        (event) => event.type === "tool/result"
      ) as SessionEvent[];
      report.assertToBe(2, toolResults.length, "both tool/result events");
      report.assertToBe(
        "ToolCancelledError",
        (toolResults[1].payload as any).result?.error?.name,
        "later tool result cancelled"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          types: result.events.map((event) => event.type),
          turnEnd: turnEnd.payload,
        },
      });
    }
  );
});
