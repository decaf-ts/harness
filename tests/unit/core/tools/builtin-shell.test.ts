import "reflect-metadata";
import { join } from "node:path";
import { realpath } from "node:fs/promises";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { ShellTool } from "../../../../src/backend/core/tools/builtin/shell.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { HarnessError } from "../../../../src/shared/errors";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "./support";
import { describe, beforeEach, afterEach } from "vitest";

describe("built-in shell tool over a real fixture workspace", () => {
  const reporter = installReporter("unit-tool-shell");
  let workspaceRoot: string;
  let sessionDirectory: string;
  let context: ToolExecutionContext;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-shell-");
    sessionDirectory = join(
      workspaceRoot,
      ".harness",
      "sessions",
      "shell-session"
    );
    context = {
      sessionId: "shell-session",
      workspaceRoot,
      workingDirectory: sessionDirectory,
    };
  });

  afterEach(async () => {
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - shell runs a real node subprocess in the per-session working directory",
    async () => {
      const report = newReport();
      const tool = new ShellTool({
        workspaceRoot,
        allowedCommands: ["node"],
      });

      const output = await tool.execute(
        { argv: ["node", "-e", "process.stdout.write(process.cwd())"] },
        context
      );
      const resolvedCwd = await realpath(sessionDirectory);

      report.assertToContain(output.content, "exit code: 0", "exit code");
      report.assertToBe(resolvedCwd, output.meta?.cwd, "working directory");
      report.assertToContain(
        output.content,
        resolvedCwd,
        "subprocess cwd output"
      );
      report.assertToBe(false, Boolean(output.isError), "isError");

      await submitReport(reporter, report, {
        status: 200,
        data: { cwd: output.meta?.cwd },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - shell rejects non-allowlisted executables and non-bare command names",
    async () => {
      const report = newReport();
      const tool = new ShellTool({
        workspaceRoot,
        allowedCommands: ["node"],
      });

      const notAllowed = await captureRejection(
        tool.execute({ argv: ["rm", "-rf", "data"] }, context)
      );
      const notBare = await captureRejection(
        tool.execute({ argv: ["/usr/bin/node", "-v"] }, context)
      );

      report.assertToBe(
        true,
        notAllowed instanceof HarnessError,
        "non-allowlisted is HarnessError"
      );
      report.assertToContain(
        (notAllowed as Error).message,
        "not in the configured argv allowlist",
        "non-allowlisted message"
      );
      report.assertToBe(
        true,
        notBare instanceof HarnessError,
        "non-bare is HarnessError"
      );
      report.assertToContain(
        (notBare as Error).message,
        "must be a bare executable name",
        "non-bare message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - shell rejects path-escaping arguments",
    async () => {
      const report = newReport();
      const tool = new ShellTool({
        workspaceRoot,
        allowedCommands: ["node"],
      });

      const parentEscape = await captureRejection(
        tool.execute({ argv: ["node", "../escape.js"] }, context)
      );
      const absoluteEscape = await captureRejection(
        tool.execute({ argv: ["node", "/etc/passwd"] }, context)
      );

      report.assertToBe(
        true,
        parentEscape instanceof HarnessError,
        "parent escape is HarnessError"
      );
      report.assertToContain(
        (parentEscape as Error).message,
        "must stay inside the workspace root",
        "parent escape message"
      );
      report.assertToBe(
        true,
        absoluteEscape instanceof HarnessError,
        "absolute escape is HarnessError"
      );
      report.assertToContain(
        (absoluteEscape as Error).message,
        "must stay inside the workspace root",
        "absolute escape message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - shell reports a non-zero exit in the content without marking isError",
    async () => {
      const report = newReport();
      const tool = new ShellTool({
        workspaceRoot,
        allowedCommands: ["node"],
      });

      const output = await tool.execute(
        { argv: ["node", "-e", "process.exit(3)"] },
        context
      );

      report.assertToContain(output.content, "exit code: 3", "exit code");
      report.assertToBe(3, output.meta?.code, "reported code");
      report.assertToBe(false, Boolean(output.isError), "isError");

      await submitReport(reporter, report, {
        status: 200,
        data: { content: output.content },
      });
    }
  );
});
