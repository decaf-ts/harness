import "reflect-metadata";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  FsReadTool,
  FsWriteTool,
} from "../../../../src/backend/core/tools/builtin/fs.tool";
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

describe("built-in workspace file tools over a real fixture workspace", () => {
  const reporter = installReporter("unit-tool-fs");
  let workspaceRoot: string;
  let context: ToolExecutionContext;
  const extraDirs: string[] = [];

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-fs-");
    context = {
      sessionId: "fs-session",
      workspaceRoot,
      workingDirectory: join(workspaceRoot, ".harness/sessions/fs-session"),
    };
  });

  afterEach(async () => {
    while (extraDirs.length) await removeDir(extraDirs.pop()!);
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - fs_write then fs_read round-trips a nested file inside the workspace",
    async () => {
      const report = newReport();
      const writer = new FsWriteTool({ workspaceRoot });
      const reader = new FsReadTool({ workspaceRoot });

      const written = await writer.execute(
        { path: "notes/nested/a.txt", content: "hello\nworld" },
        context
      );
      const read = await reader.execute({ path: "notes/nested/a.txt" }, context);

      report.assertToContain(written.content, "Wrote", "write content");
      report.assertToBe(11, written.meta?.bytes, "written bytes");
      report.assertToContain(read.content, "1|hello", "first numbered line");
      report.assertToContain(read.content, "2|world", "second numbered line");
      report.assertToBe(11, read.meta?.bytes, "read bytes");
      report.assertToBe(2, read.meta?.lines, "read line count");

      await submitReport(reporter, report, {
        status: 200,
        data: { written: written.content, read: read.content },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - parent-directory escapes are rejected by fs_write and fs_read",
    async () => {
      const report = newReport();
      const writer = new FsWriteTool({ workspaceRoot });
      const reader = new FsReadTool({ workspaceRoot });

      const writeError = await captureRejection(
        writer.execute({ path: "../escape.txt", content: "nope" }, context)
      );
      const readError = await captureRejection(
        reader.execute({ path: "../../etc/passwd" }, context)
      );

      report.assertToBe(
        true,
        writeError instanceof HarnessError,
        "write escape is HarnessError"
      );
      report.assertToContain(
        (writeError as Error).message,
        "escapes the workspace root",
        "write escape message"
      );
      report.assertToBe(
        true,
        readError instanceof HarnessError,
        "read escape is HarnessError"
      );
      report.assertToContain(
        (readError as Error).message,
        "escapes the workspace root",
        "read escape message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - absolute paths outside the workspace are rejected",
    async () => {
      const report = newReport();
      const writer = new FsWriteTool({ workspaceRoot });
      const reader = new FsReadTool({ workspaceRoot });

      const writeError = await captureRejection(
        writer.execute({ path: "/tmp/harness-escape.txt", content: "nope" }, context)
      );
      const readError = await captureRejection(
        reader.execute({ path: "/etc/passwd" }, context)
      );

      report.assertToBe(
        true,
        writeError instanceof HarnessError,
        "absolute write is HarnessError"
      );
      report.assertToContain(
        (writeError as Error).message,
        "escapes the workspace root",
        "absolute write message"
      );
      report.assertToBe(
        true,
        readError instanceof HarnessError,
        "absolute read is HarnessError"
      );
      report.assertToContain(
        (readError as Error).message,
        "escapes the workspace root",
        "absolute read message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a symlink inside the workspace that resolves outside the root is rejected",
    async () => {
      const report = newReport();
      const outside = await tempDir("harness-fs-outside-");
      extraDirs.push(outside);
      await writeFile(join(outside, "secret.txt"), "outside-secret", "utf8");
      await mkdir(join(workspaceRoot, "links"), { recursive: true });
      await symlink(outside, join(workspaceRoot, "links", "escape"), "dir");

      const reader = new FsReadTool({ workspaceRoot });
      const error = await captureRejection(
        reader.execute({ path: "links/escape/secret.txt" }, context)
      );

      report.assertToBe(
        true,
        error instanceof HarnessError,
        "symlink escape is HarnessError"
      );
      report.assertToContain(
        (error as Error).message,
        "resolves outside the workspace root",
        "symlink escape message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
