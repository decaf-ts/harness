import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  EventBus,
} from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../../src/backend/core/tools/Tool";
import {
  ToolRegistry,
} from "../../../../src/backend/core/tools/ToolRegistry";
import {
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  TOOL_TIMEOUT_CODE,
  createToolDeadlineHooks,
  type ToolPostExecutionContext,
  type ToolPipelineContext,
  type ToolDeadlinePolicy,
} from "../../../../src/backend/core/tools/pipeline";
import { SubprocessService } from "../../../../src/backend/core/tools/SubprocessService";
import { ProcessManager } from "@decaf-ts/integrations";
import * as timeoutPrimitive from "@decaf-ts/integrations";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  ProbeTool,
  submitReport,
  toolCall,
  waitFor,
} from "./support";
import { describe, beforeEach, afterEach, vi } from "vitest";

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

const PROCESS_OWNER = "unit-tool-deadline-owner";

class ManagedSubprocessTool extends Tool {
  override readonly name = "tool-subprocess";
  override readonly description =
    "Runs a long-lived managed child through the SubprocessService seam";
  override readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
  };
  spawnObserved = false;

  constructor(
    private readonly service: SubprocessService,
    private readonly manager: ProcessManager
  ) {
    super();
  }

  override async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const running = this.service.run(
      [process.execPath, "-e", "setInterval(() => {}, 1000)"],
      context,
      {
        owner: PROCESS_OWNER,
        cwd: context.workspaceRoot,
        maxOutputBytes: 4096,
      }
    );
    this.spawnObserved = this.manager.list(PROCESS_OWNER).length > 0;
    const result = await running;
    return {
      content: `managed child exited with ${String(result.exitCode)}`,
      meta: { owner: result.owner, pid: result.pid },
    };
  }
}

describe("harness tool deadline hooks (unit)", () => {
  const reporter = installReporter("unit-tool-deadline");
  const workspaceRoot = process.cwd();

  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let sessionId: string;
  const cleanups: Array<() => void> = [];

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const policy = (): ToolDeadlinePolicy => ({
    maxTimeoutMs: 5000,
    timeoutPrimitive,
    resolve: ({ tool }) => {
      if (tool.name === "tool-hang") return 60;
      if (tool.name === "tool-subprocess") return 100;
      return undefined;
    },
  });

  const armDeadlineHooks = (): void => {
    const hooks = createToolDeadlineHooks(policy());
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
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-tool-deadline-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    const session = await sessions.createSession({ title: "tool-deadline" });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
    bus.clear();
  });

  const configureRegistry = (): void => {
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
  };

  void itReportsOnFailure(
    "STEP 1 - a hung tool resolves quickly with a structured TOOL_TIMEOUT result",
    async () => {
      const report = newReport();
      armDeadlineHooks();
      configureRegistry();

      const hung = new ProbeTool(
        "tool-hang",
        () => new Promise<ToolOutput>(() => undefined)
      );
      track(registry.register(hung));

      const started = Date.now();
      const [result] = await registry.execute(sessionId, [
        toolCall("call-hang", "tool-hang"),
      ]);
      const elapsed = Date.now() - started;

      report.assertToBe(true, result.isError, "result isError");
      report.assertToBe(
        "ToolTimeoutError",
        result.error?.name,
        "structured error name"
      );
      report.assertToBe(
        TOOL_TIMEOUT_CODE,
        result.error?.code,
        "structured error code"
      );
      report.assertToBe(true, result.meta?.timedOut, "meta.timedOut");
      report.assertToBe(60, result.meta?.timeoutMs, "meta.timeoutMs");
      report.assertToBe(
        "Error: tool call timed out after 60ms",
        result.content,
        "model-facing timeout content"
      );
      report.assertToBeLessThan(2000, elapsed, "elapsed well under timeout");

      await submitReport(reporter, report, {
        status: 200,
        data: { elapsed, result },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a deadline cancels a managed subprocess and drains the owner list",
    async () => {
      const report = newReport();
      const manager = new ProcessManager();
      try {
        armDeadlineHooks();
        configureRegistry();

        const service = new SubprocessService({ runner: manager });
        const tool = new ManagedSubprocessTool(service, manager);
        track(registry.register(tool));

        const [result] = await registry.execute(sessionId, [
          toolCall("call-subprocess", "tool-subprocess"),
        ]);

        report.assertToBe(true, result.isError, "result isError");
        report.assertToBe(
          "ToolTimeoutError",
          result.error?.name,
          "structured error name"
        );
        report.assertToBe(
          TOOL_TIMEOUT_CODE,
          result.error?.code,
          "structured error code"
        );
        report.assertToBe(true, result.meta?.timedOut, "meta.timedOut");
        report.assertToBe(
          true,
          tool.spawnObserved,
          "child was running when the deadline was armed"
        );

        await waitFor(
          async () => manager.list(PROCESS_OWNER),
          (list) => list.length === 0,
          3000,
          25
        );
        report.assertToBe(
          0,
          manager.list(PROCESS_OWNER).length,
          "managed process owner list drained"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { result, owners: manager.owners() },
        });
      } finally {
        await manager.dispose();
      }
    }
  );
});
