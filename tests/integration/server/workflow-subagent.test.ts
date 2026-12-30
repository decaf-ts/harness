import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  toolCall,
} from "../../unit/core/tools/support";
import {
  bootHarnessFromLib,
  libMockLlm,
  libService,
  libSessions,
  WORKFLOW_PLUGIN,
  type LibSessionsService,
  type LibToolRegistry,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-subagent-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

interface SubagentService {
  delegate(
    parentSessionId: string,
    request: Record<string, any>
  ): Promise<Record<string, any>>;
}

interface ReadonlyService {
  isReadonly(sessionId: string): boolean;
  restrictedToolNames(): string[];
  markReadonly(sessionId: string): void;
}

interface PromptService {
  assemble(context?: Record<string, any>): Promise<{
    system: string;
    tools: Array<{ name: string }>;
    sections: Array<{ name: string; text: string }>;
  }>;
}

describe("harness server integration: workflow subagent delegation and read-only child toolset", () => {
  const reporter = installReporter("integration-server-workflow-subagent");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let sessions: LibSessionsService;
  let subagents: SubagentService;
  let readonly: ReadonlyService;
  let prompts: PromptService;
  let parentSessionId = "";
  let childResult: Record<string, any> = {};

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1958-workflow-subagent" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    sessions = await libSessions();
    subagents = await libService<SubagentService>("harness-workflow-subagents");
    readonly = await libService<ReadonlyService>("harness-workflow-readonly");
    prompts = await libService<PromptService>("harness-prompts");
    const parent = await sessions.createSession({ title: "workflow parent" });
    parentSessionId = parent.sessionId;
    const llm = await libMockLlm();
    llm.enqueue({ text: "workflow child reply", finishReason: "stop" });
    childResult = await subagents.delegate(parentSessionId, {
      description: "readonly evidence child",
      prompt: "Gather evidence without writing",
      agent: "readonly",
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - one readonly child runs in a distinct session and records start/end events on the parent",
    async () => {
      const report = newReport();

      report.assertToBeDefined(childResult.childSessionId, "child session id");
      report.assertToBe("readonly", childResult.agent, "child agent kind");
      report.assertToBe(false, childResult.cancelled, "child not cancelled");
      report.assertToBe("stop", childResult.finishReason, "child finish reason");
      report.assertToBeGreaterThan(0, childResult.steps, "child steps");
      report.assertToBe(
        false,
        childResult.childSessionId === parentSessionId,
        "child session is distinct from the parent"
      );

      const child = await sessions.getSession(childResult.childSessionId);
      report.assertToBe("readonly evidence child", child.title, "child title");
      report.assertToBe(
        childResult.route.model,
        child.model,
        "child session model"
      );

      const history = await sessions.history(parentSessionId);
      const types = history.map((event) => event.type);
      report.assertToBe(
        true,
        types.includes("workflow/subagent/start"),
        "parent start event"
      );
      report.assertToBe(
        true,
        types.includes("workflow/subagent/end"),
        "parent end event"
      );
      const start = history.find(
        (event) => event.type === "workflow/subagent/start"
      );
      const end = history.find(
        (event) => event.type === "workflow/subagent/end"
      );
      report.assertToBe(
        childResult.childSessionId,
        (start?.payload as Record<string, any>)?.childSessionId,
        "start event child id"
      );
      report.assertToBe(
        "readonly",
        (start?.payload as Record<string, any>)?.agent,
        "start event agent"
      );
      report.assertToBe(1, (start?.payload as Record<string, any>)?.depth, "start depth");
      report.assertToBe(
        childResult.childSessionId,
        (end?.payload as Record<string, any>)?.childSessionId,
        "end event child id"
      );
      report.assertToBe(
        "stop",
        (end?.payload as Record<string, any>)?.finishReason,
        "end finish reason"
      );

      report.assertToBe(
        true,
        readonly.isReadonly(childResult.childSessionId),
        "child session marked read-only"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { childResult, child, history: types },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the read-only child toolset excludes fs_write, shell and every pstack_* tool",
    async () => {
      const report = newReport();
      const restricted = readonly.restrictedToolNames();
      report.assertToBe(true, restricted.includes("fs_read"), "fs_read offered");
      report.assertToBe(false, restricted.includes("fs_write"), "fs_write withheld");
      report.assertToBe(false, restricted.includes("shell"), "shell withheld");
      for (const tool of [
        "pstack_models",
        "pstack_roles",
        "pstack_subagent",
        "pstack_interrupt",
      ]) {
        report.assertToBe(false, restricted.includes(tool), `${tool} withheld`);
      }

      const assembly = await prompts.assemble({
        sessionId: childResult.childSessionId,
        toolNames: restricted,
      });
      const offered = assembly.tools.map((tool) => tool.name);
      report.assertToBe(true, offered.includes("fs_read"), "assembled fs_read");
      report.assertToBe(false, offered.includes("fs_write"), "assembled fs_write absent");
      report.assertToBe(false, offered.includes("shell"), "assembled shell absent");
      report.assertToBe(
        false,
        offered.some((name) => name.startsWith("pstack_")),
        "assembled pstack tools absent"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { restricted, offered },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a non-active provider route and an over-cap maxDepth are rejected with 400 through the tool pipeline",
    async () => {
      const report = newReport();
      const registry = await libService<LibToolRegistry>("harness-tools");

      const results = await registry.execute(parentSessionId, [
        toolCall("call-bad-provider", "pstack_subagent", {
          description: "bad provider",
          prompt: "should not run",
          provider: "other",
          model: "other-model",
        }),
        toolCall("call-bad-depth", "pstack_subagent", {
          description: "bad depth",
          prompt: "should not run",
          maxDepth: 5,
        }),
      ]);
      report.assertToBe(2, results.length, "two results");
      report.assertToBe(true, results[0].isError, "non-active provider is an error");
      report.assertToBe(
        "400",
        results[0].error?.code,
        "non-active provider code 400"
      );
      report.assertToContain(
        String(results[0].error?.message),
        "not the active harness provider",
        "non-active provider message"
      );
      report.assertToBe(true, results[1].isError, "over-cap depth is an error");
      report.assertToBe("400", results[1].error?.code, "over-cap depth code 400");
      report.assertToContain(
        String(results[1].error?.message),
        "exceeds the delegation limit",
        "over-cap depth message"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { results },
      });
    }
  );

  it("the delegated child text is returned to the parent", () => {
    expect(childResult.content).toBe("workflow child reply");
  });
});
