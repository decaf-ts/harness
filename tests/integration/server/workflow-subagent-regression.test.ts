import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  toolCall,
  waitFor,
} from "../../unit/core/tools/support";
import { captureRejection } from "../../unit/core/helpers";
import {
  bootHarnessFromLib,
  libMockLlm,
  libService,
  libSessions,
  libWorkflow,
  type LibSessionsService,
  type LibToolRegistry,
  WORKFLOW_PLUGIN,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-workflow-subagent-regression-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface SubagentService {
  delegate(
    parentSessionId: string,
    request: Record<string, any>
  ): Promise<Record<string, any>>;
  interrupt(
    childSessionId: string,
    reason: string | undefined,
    callerSessionId: string
  ): Promise<{ childSessionId: string; interrupted: boolean }>;
  presets(): Array<Record<string, any>>;
}

interface ReadonlyService {
  markReadonly(sessionId: string): void;
  isReadonly(sessionId?: string): boolean;
  restrictedToolNames(): string[];
}

interface ToolExecutionLike {
  execute(
    args: Record<string, any>,
    execution?: Record<string, any>
  ): Promise<{ content: string; isError?: boolean }>;
}

const KINDS = [
  "poteto-agent",
  "comment-sicko",
  "readonly",
  "general",
] as const;

const READONLY_KINDS = new Set(["comment-sicko", "readonly"]);

const BRIEF_MARKERS: Record<string, string> = {
  "poteto-agent": "poteto-agent delegate",
  "comment-sicko": "read-only comment review delegate",
  readonly: "read-only research delegate",
};

const OTHER_BRIEF_MARKERS: Record<string, string[]> = {
  "poteto-agent": [
    "read-only comment review delegate",
    "read-only research delegate",
  ],
  "comment-sicko": ["poteto-agent delegate", "read-only research delegate"],
  readonly: ["poteto-agent delegate", "read-only comment review delegate"],
  general: [
    "poteto-agent delegate",
    "read-only comment review delegate",
    "read-only research delegate",
  ],
};

function systemText(history: Array<Record<string, any>>): string {
  const event = history.find((entry) => entry.type === "system/message");
  const content = (event?.payload as Record<string, any> | undefined)?.message
    ?.content;
  return typeof content === "string" ? content : "";
}

describe("harness server integration: workflow delegation regression coverage", () => {
  const reporter = installReporter(
    "integration-server-workflow-subagent-regression"
  );
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let sessions: LibSessionsService;
  let subagents: SubagentService;
  let readonly: ReadonlyService;
  let registry: LibToolRegistry;
  let workflow: Record<string, any>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1978-workflow-subagent" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    sessions = await libSessions();
    subagents = await libService<SubagentService>("harness-workflow-subagents");
    readonly = await libService<ReadonlyService>("harness-workflow-readonly");
    registry = await libService<LibToolRegistry>("harness-tools");
    workflow = await libWorkflow();
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - every preset kind delegates, records the kind, and reports the preset posture",
    async () => {
      const report = newReport();
      const presets = subagents.presets();
      report.assertToEqual(
        ["poteto-agent", "comment-sicko", "readonly"],
        presets.map((preset) => preset.id),
        "registered preset ids"
      );
      for (const kind of KINDS) {
        if (kind === "general") continue;
        const preset = presets.find((entry) => entry.id === kind);
        report.assertToBeDefined(preset, `${kind} preset`);
        report.assertToBe(
          READONLY_KINDS.has(kind),
          preset?.readOnly,
          `${kind} preset readOnly metadata`
        );
      }

      for (const kind of KINDS) {
        const llm = await libMockLlm();
        const parent = await sessions.createSession({
          title: `delegation parent ${kind}`,
        });
        llm.enqueue({
          text: `${kind} child reply`,
          finishReason: "stop",
        });
        const result = await subagents.delegate(parent.sessionId, {
          description: `${kind} child`,
          prompt: `Act as the ${kind} preset`,
          agent: kind,
        });

        report.assertToBe(kind, result.agent, `${kind} result agent`);
        report.assertToBe(
          false,
          result.cancelled,
          `${kind} child not cancelled`
        );
        report.assertToBe(
          "stop",
          result.finishReason,
          `${kind} child finish reason`
        );
        report.assertToBeGreaterThan(0, result.steps, `${kind} child steps`);
        report.assertToBe(
          `${kind} child reply`,
          result.content,
          `${kind} child content`
        );

        const child = await sessions.getSession(result.childSessionId);
        report.assertToBe(
          `${kind} child`,
          child.title,
          `${kind} child title`
        );
        report.assertToBe(
          result.route.model,
          child.model,
          `${kind} child session model`
        );

        const history = await sessions.history(result.childSessionId);
        const brief = systemText(history);
        if (READONLY_KINDS.has(kind)) {
          report.assertToBe(
            true,
            readonly.isReadonly(result.childSessionId),
            `${kind} child marked read-only`
          );
          report.assertToContain(
            brief,
            BRIEF_MARKERS[kind],
            `${kind} brief injected`
          );
          const restricted = readonly.restrictedToolNames();
          report.assertToBe(
            false,
            restricted.includes("fs_write"),
            `${kind} toolset withholds fs_write`
          );
          report.assertToBe(
            false,
            restricted.includes("shell"),
            `${kind} toolset withholds shell`
          );
          report.assertToBe(
            false,
            restricted.some((name) => name.startsWith("pstack_")),
            `${kind} toolset withholds pstack_*`
          );
        } else {
          report.assertToBe(
            false,
            readonly.isReadonly(result.childSessionId),
            `${kind} child stays writable`
          );
          if (kind !== "general") {
            report.assertToContain(
              brief,
              BRIEF_MARKERS[kind],
              `${kind} brief injected`
            );
          }
          for (const marker of OTHER_BRIEF_MARKERS[kind]) {
            report.assertToBe(
              false,
              brief.includes(marker),
              `${kind} brief excludes "${marker}"`
            );
          }
        }
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { kinds: [...KINDS], presets },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a comment-sicko child calling fs_write is denied with READONLY_MODE and writes no file",
    async () => {
      const report = newReport();
      const llm = await libMockLlm();
      const parent = await sessions.createSession({
        title: "comment-sicko parent",
      });
      const target = join(workspaceRoot, "comment-sicko", "note.txt");
      llm.enqueue({
        toolCalls: [
          {
            id: "call-comment-write",
            name: "fs_write",
            arguments: JSON.stringify({
              path: "comment-sicko/note.txt",
              content: "must not land",
            }),
          },
        ],
        finishReason: "tool-calls",
      });
      llm.enqueue({ text: "comment review finished", finishReason: "stop" });

      const result = await subagents.delegate(parent.sessionId, {
        description: "comment review child",
        prompt: "Review comments and try to write",
        agent: "comment-sicko",
      });

      report.assertToBe("comment-sicko", result.agent, "child agent");
      report.assertToBe(
        true,
        readonly.isReadonly(result.childSessionId),
        "comment-sicko child marked read-only"
      );
      report.assertToBe(
        false,
        result.cancelled,
        "child was not cancelled by the denied write"
      );
      report.assertToBe("stop", result.finishReason, "child finish reason");
      report.assertToBeGreaterThan(1, result.steps, "child ran the tool step");

      const history = await sessions.history(result.childSessionId);
      const toolResults = history
        .filter((event) => event.type === "tool/result")
        .map(
          (event) =>
            (event.payload as Record<string, any>)?.result as
              | Record<string, any>
              | undefined
        )
        .filter(Boolean) as Array<Record<string, any>>;
      const writeResult = toolResults.find(
        (entry) => entry.name === "fs_write"
      );
      report.assertToBeDefined(writeResult, "fs_write result recorded");
      report.assertToBe(true, writeResult?.isError, "fs_write denied");
      report.assertToBe(
        "READONLY_MODE",
        writeResult?.error?.code,
        "fs_write denial code"
      );
      report.assertToContain(
        String(writeResult?.error?.message),
        "read-only",
        "fs_write denial message"
      );
      report.assertToBe(false, existsSync(target), "no file landed");

      await submitReport(reporter, report, {
        status: 200,
        data: { result, writeResult, target },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a read-only parent cannot delegate, directly or through pstack_subagent",
    async () => {
      const report = newReport();
      const parent = await sessions.createSession({
        title: "read-only delegating parent",
      });
      readonly.markReadonly(parent.sessionId);
      report.assertToBe(
        true,
        readonly.isReadonly(parent.sessionId),
        "parent marked read-only"
      );

      const direct = await captureRejection(
        subagents.delegate(parent.sessionId, {
          description: "should not start",
          prompt: "should not start",
          agent: "general",
        })
      );
      const failure = direct as Record<string, any>;
      report.assertToBe(
        workflow.WorkflowReadonlyError.name,
        failure?.constructor?.name,
        "service rejects with WorkflowReadonlyError"
      );
      report.assertToBe(403, failure?.code, "read-only delegation code 403");

      const results = await registry.execute(parent.sessionId, [
        toolCall("call-readonly-subagent", "pstack_subagent", {
          description: "should not start",
          prompt: "should not start",
        }),
      ]);
      report.assertToBe(1, results.length, "one tool result");
      report.assertToBe(true, results[0].isError, "tool call denied");
      report.assertToBe(
        "READONLY_MODE",
        results[0].error?.code,
        "pstack_subagent denial code"
      );
      report.assertToContain(
        String(results[0].error?.message),
        "read-only",
        "pstack_subagent denial message"
      );

      const history = await sessions.history(parent.sessionId);
      report.assertToBe(
        false,
        history.some((event) => event.type === "workflow/subagent/start"),
        "no child session was started"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { failure, results },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - pstack_interrupt only aborts a child for its delegating parent",
    async () => {
      const report = newReport();
      const llm = await libMockLlm();
      const parent = await sessions.createSession({
        title: "interrupt parent",
      });
      const stranger = await sessions.createSession({
        title: "interrupt stranger",
      });
      llm.enqueue({ text: "slow child", finishReason: "stop", delayMs: 8000 });

      const pending = subagents.delegate(parent.sessionId, {
        description: "long running child",
        prompt: "Take a long time",
        agent: "general",
      });

      const start = await waitFor(
        async () => {
          const history = await sessions.history(parent.sessionId);
          return history.find((event) => event.type === "workflow/subagent/start");
        },
        (event) => Boolean(event),
        10000
      );
      const childSessionId = String(
        (start?.payload as Record<string, any>)?.childSessionId
      );
      report.assertToBe(true, childSessionId.length > 0, "child session known");

      const strangerResult = await registry.execute(stranger.sessionId, [
        toolCall("call-stranger-interrupt", "pstack_interrupt", {
          sessionId: childSessionId,
        }),
      ]);
      report.assertToBe(true, strangerResult[0].isError, "stranger denied");
      report.assertToBe(
        "404",
        strangerResult[0].error?.code,
        "stranger gets not-found"
      );
      report.assertToContain(
        String(strangerResult[0].error?.message),
        "No running workflow child",
        "stranger not-found message"
      );

      const stillRunning = await sessions.history(parent.sessionId);
      report.assertToBe(
        false,
        stillRunning.some((event) => event.type === "workflow/subagent/end"),
        "stranger did not abort the child"
      );

      const parentResult = await registry.execute(parent.sessionId, [
        toolCall("call-parent-interrupt", "pstack_interrupt", {
          sessionId: childSessionId,
          reason: "parent stopped the child",
        }),
      ]);
      report.assertToBe(false, parentResult[0].isError, "parent interrupt ok");
      report.assertToBe(
        true,
        String(parentResult[0].content).includes("interrupted"),
        "parent interrupt content"
      );

      const outcome = await pending;
      report.assertToBe(true, outcome.cancelled, "child turn cancelled");
      report.assertToBe("aborted", outcome.finishReason, "child aborted");

      const interruptTool = registry.get(
        "pstack_interrupt"
      ) as unknown as ToolExecutionLike;
      const missingContext = (await captureRejection(
        interruptTool.execute({ sessionId: childSessionId }, {})
      )) as Record<string, any>;
      report.assertToBe(
        workflow.WorkflowValidationError.name,
        missingContext?.constructor?.name,
        "pstack_interrupt requires the caller session"
      );
      report.assertToBe(
        400,
        missingContext?.code,
        "missing caller session code 400"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          childSessionId,
          stranger: strangerResult[0],
          parent: parentResult[0],
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - an explicit route equal to the active provider and model reaches the child",
    async () => {
      const report = newReport();
      const llm = await libMockLlm();
      const active = await libService<{
        provider: string;
        modelName: string;
      }>("harness-llm");
      const parent = await sessions.createSession({
        title: "explicit route parent",
      });
      llm.enqueue({ text: "routed child reply", finishReason: "stop" });

      const result = await subagents.delegate(parent.sessionId, {
        description: "explicit route child",
        prompt: "Use the explicit route",
        agent: "general",
        provider: active.provider,
        model: active.modelName,
      });

      report.assertToEqual(
        { provider: active.provider, model: active.modelName },
        result.route,
        "result route"
      );
      const child = await sessions.getSession(result.childSessionId);
      report.assertToBe(
        active.modelName,
        child.model,
        "child session carries the explicit model"
      );
      report.assertToBe("routed child reply", result.content, "child content");
      report.assertToBe(false, result.cancelled, "child completed");

      const start = (await sessions.history(parent.sessionId)).find(
        (event) => event.type === "workflow/subagent/start"
      );
      report.assertToEqual(
        { provider: active.provider, model: active.modelName },
        (start?.payload as Record<string, any>)?.route,
        "start event route"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { result, child },
      });
    }
  );
});
