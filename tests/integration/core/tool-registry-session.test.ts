import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { registerBuiltinTools } from "../../../src/backend/core/tools/builtin";
import { toolCall } from "../../unit/core/tools/support";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: tool registry, fixture workspace and RAM session log", () => {
  const reporter = installReporter("integration-tool-registry");

  let workspaceRoot: string;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let disposeBuiltins: (() => void) | undefined;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-int-tools-");
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-int-tools-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    disposeBuiltins = registerBuiltinTools(registry, {
      workspaceRoot,
      allowedCommands: ["node"],
      webFetchAllowlist: [],
    });
  });

  afterEach(async () => {
    disposeBuiltins?.();
    disposeBuiltins = undefined;
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - fs_write, fs_read and a real shell batch land their results on the session log",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "integration" });

      const results = await registry.execute(session.sessionId, [
        toolCall("call-write", "fs_write", {
          path: "docs/hello.txt",
          content: "integration hello",
        }),
        toolCall("call-read", "fs_read", { path: "docs/hello.txt" }),
        toolCall("call-shell", "shell", {
          argv: [
            "node",
            "-e",
            "process.stdout.write('integration-shell')",
          ],
        }),
      ]);

      report.assertToBe(3, results.length, "result count");
      report.assertToBe(false, results[0].isError, "fs_write isError");
      report.assertToContain(results[0].content, "Wrote", "fs_write content");
      report.assertToContain(
        results[1].content,
        "1|integration hello",
        "fs_read content"
      );
      report.assertToContain(
        results[2].content,
        "integration-shell",
        "shell content"
      );
      report.assertToContain(results[2].content, "exit code: 0", "shell exit");

      const onDisk = await readFile(
        join(workspaceRoot, "docs", "hello.txt"),
        "utf8"
      );
      report.assertToBe("integration hello", onDisk, "file on disk");

      const history = await sessions.history(session.sessionId);
      report.assertToBe(3, history.length, "history length");
      report.assertToEqual(
        ["tool/result", "tool/result", "tool/result"],
        history.map((event) => event.type),
        "history types"
      );
      report.assertToEqual(
        ["fs_write", "fs_read", "shell"],
        history.map((event) => (event.payload as any).call.name),
        "history call names"
      );
      for (const event of history) {
        const payload = event.payload as Record<string, any>;
        report.assertToBeDefined(payload.call, "payload call");
        report.assertToBeDefined(payload.result, "payload result");
        report.assertToBe("tool", payload.message?.role, "payload message role");
      }

      const messages = await sessions.deriveMessages(session.sessionId);
      report.assertToEqual(
        ["call-write", "call-read", "call-shell"],
        messages.map((message) => message.id),
        "derived message ids"
      );
      report.assertToEqual(
        ["tool", "tool", "tool"],
        messages.map((message) => message.role),
        "derived message roles"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { results: results.map((entry) => entry.content) },
      });
    }
  );
});
