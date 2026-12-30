import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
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
  libService,
  libSessions,
  WORKFLOW_PLUGIN,
  type LibSessionsService,
  type LibToolRegistry,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-readonly-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "workspace-write";

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

interface ReadonlyService {
  markReadonly(sessionId: string): void;
  isReadonly(sessionId: string): boolean;
}

describe("harness server integration: workflow read-only tool guard", () => {
  const reporter = installReporter("integration-server-workflow-readonly");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let sessions: LibSessionsService;
  let registry: LibToolRegistry;
  let readonly: ReadonlyService;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1958-workflow-readonly" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    sessions = await libSessions();
    registry = await libService<LibToolRegistry>("harness-tools");
    readonly = await libService<ReadonlyService>("harness-workflow-readonly");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - a read-only session denies fs_write and shell with READONLY_MODE and writes no file",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({
        title: "readonly guard session",
      });
      readonly.markReadonly(session.sessionId);
      report.assertToBe(
        true,
        readonly.isReadonly(session.sessionId),
        "session marked read-only"
      );

      const results = await registry.execute(session.sessionId, [
        toolCall("call-write", "fs_write", {
          path: "readonly/nope.txt",
          content: "must not land",
        }),
        toolCall("call-shell", "shell", {
          argv: ["node", "-e", "process.stdout.write('blocked')"],
        }),
      ]);
      report.assertToBe(2, results.length, "two results");
      report.assertToBe(true, results[0].isError, "fs_write is an error");
      report.assertToBe(
        "READONLY_MODE",
        results[0].error?.code,
        "fs_write denial code"
      );
      report.assertToContain(
        String(results[0].error?.message),
        "read-only",
        "fs_write denial message"
      );
      report.assertToBe(true, results[1].isError, "shell is an error");
      report.assertToBe(
        "READONLY_MODE",
        results[1].error?.code,
        "shell denial code"
      );
      report.assertToBe(
        false,
        existsSync(join(workspaceRoot, "readonly", "nope.txt")),
        "no file written by the guard"
      );

      const history = await sessions.history(session.sessionId);
      const toolResults = history.filter(
        (event) => event.type === "tool/result"
      );
      const checkpoints = history.filter(
        (event) => event.type === "session/checkpoint"
      );
      const policies = history.filter(
        (event) => event.type === "sandbox/policy"
      );
      report.assertToBe(
        2,
        toolResults.length,
        "two observable tool/result events persisted"
      );
      report.assertToEqual(
        ["tool/result", "tool/result"],
        toolResults.map((event) => event.type),
        "observable history types"
      );
      report.assertToBe(
        2,
        checkpoints.length,
        "durable session/checkpoint trace events retained"
      );
      report.assertToBe(
        2,
        policies.length,
        "durable sandbox/policy audit events retained"
      );
      report.assertToBe(
        6,
        history.length,
        "six events per two guarded tool calls (trace events are not observable results)"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { results, history: history.length },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the same fs_write succeeds for a session that was never marked read-only",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({
        title: "writable session",
      });

      const results = await registry.execute(session.sessionId, [
        toolCall("call-write", "fs_write", {
          path: "writable/ok.txt",
          content: "landed",
        }),
      ]);
      report.assertToBe(false, results[0].isError, "fs_write isError");
      report.assertToBe(
        true,
        existsSync(join(workspaceRoot, "writable", "ok.txt")),
        "file written for a writable session"
      );
      report.assertToBe(
        "landed",
        readFileSync(join(workspaceRoot, "writable", "ok.txt"), "utf8"),
        "written content"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { results },
      });
    }
  );
});
