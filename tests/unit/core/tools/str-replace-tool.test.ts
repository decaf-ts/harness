import "reflect-metadata";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { FileSystemError } from "../../../../src/backend/core/tools/FileSystemService";
import { FsEditTool } from "../../../../src/backend/core/tools/builtin/fs.tool";
import { StrReplaceTool } from "../../../../src/backend/core/tools/builtin/str-replace.tool";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "./support";
import { describe, beforeEach, afterEach } from "vitest";

describe("str_replace and fs_edit over a real fixture workspace", () => {
  const reporter = installReporter("unit-str-replace-edit");
  let workspaceRoot: string;
  let context: ToolExecutionContext;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-str-replace-");
    context = {
      sessionId: "str-replace-session",
      workspaceRoot,
      workingDirectory: join(workspaceRoot, ".harness/sessions/str-replace-session"),
    };
  });

  afterEach(async () => {
    await removeDir(workspaceRoot);
  });

  async function readText(path: string): Promise<string> {
    return readFile(join(workspaceRoot, path), "utf8");
  }

  async function writeText(path: string, content: string): Promise<void> {
    await writeFile(join(workspaceRoot, path), content, "utf8");
  }

  void itReportsOnFailure(
    "STEP 1 - str_replace replaces exactly one unique match and reports count",
    async () => {
      const report = newReport();
      await writeText("sample.txt", "alpha beta gamma");
      const tool = new StrReplaceTool({ workspaceRoot });

      const output = await tool.execute(
        { path: "sample.txt", old_str: "beta", new_str: "BETA" },
        context
      );

      report.assertToBe(false, Boolean(output.isError), "not an error");
      report.assertToContain(
        output.content,
        "Replaced 1 occurrence(s)",
        "success content"
      );
      report.assertToContain(output.content, "sample.txt", "relative path");
      report.assertToBe(1, output.meta?.replacements, "replacements meta");
      report.assertToBe(1, output.meta?.occurrences, "occurrences meta");
      report.assertToBe(
        "alpha BETA gamma",
        await readText("sample.txt"),
        "file content changed exactly once"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { content: output.content, replacements: output.meta?.replacements },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - str_replace missing match is a structured failure and writes nothing",
    async () => {
      const report = newReport();
      const before = "alpha beta gamma";
      await writeText("sample.txt", before);
      const tool = new StrReplaceTool({ workspaceRoot });

      const output = await tool.execute(
        { path: "sample.txt", old_str: "zzz", new_str: "X" },
        context
      );

      report.assertToBe(true, output.isError, "isError");
      report.assertToBe("StrReplaceError", output.error?.name, "error name");
      report.assertToBe("FS_EDIT_NOT_FOUND", output.error?.code, "error code");
      report.assertToBe(0, output.meta?.replacements, "replacements 0");
      report.assertToBe(0, output.meta?.occurrences, "occurrences 0");
      report.assertToBe(before, await readText("sample.txt"), "file unchanged");

      await submitReport(reporter, report, {
        status: 200,
        data: { error: output.error, meta: output.meta },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - str_replace ambiguous match reports occurrences, writes nothing, and replace_all replaces all",
    async () => {
      const report = newReport();
      const before = "foo bar foo baz foo";
      await writeText("sample.txt", before);
      const tool = new StrReplaceTool({ workspaceRoot });

      const ambiguous = await tool.execute(
        { path: "sample.txt", old_str: "foo", new_str: "qux" },
        context
      );
      report.assertToBe(true, ambiguous.isError, "ambiguous isError");
      report.assertToBe("StrReplaceError", ambiguous.error?.name, "ambiguous error name");
      report.assertToBe("FS_AMBIGUOUS_EDIT", ambiguous.error?.code, "ambiguous code");
      report.assertToBe(3, ambiguous.meta?.replacements, "ambiguous replacement count");
      report.assertToBe(3, ambiguous.meta?.occurrences, "ambiguous occurrences");
      report.assertToBe(before, await readText("sample.txt"), "unchanged after ambiguous");

      const replaceAll = await tool.execute(
        {
          path: "sample.txt",
          old_str: "foo",
          new_str: "qux",
          replace_all: true,
        },
        context
      );
      report.assertToBe(false, Boolean(replaceAll.isError), "replace_all isError");
      report.assertToBe(3, replaceAll.meta?.replacements, "replace_all count");
      report.assertToBe(3, replaceAll.meta?.occurrences, "replace_all occurrences");
      report.assertToBe(
        "qux bar qux baz qux",
        await readText("sample.txt"),
        "all occurrences replaced"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { ambiguous: ambiguous.meta, replaceAll: replaceAll.meta },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - str_replace with empty old_str returns FS_EDIT_EMPTY and writes nothing",
    async () => {
      const report = newReport();
      const before = "unchanged content";
      await writeText("sample.txt", before);
      const tool = new StrReplaceTool({ workspaceRoot });

      const output = await tool.execute(
        { path: "sample.txt", old_str: "", new_str: "X" },
        context
      );
      report.assertToBe(true, output.isError, "isError");
      report.assertToBe("FS_EDIT_EMPTY", output.error?.code, "empty code");
      report.assertToBe(0, output.meta?.replacements, "replacements 0");
      report.assertToBe(before, await readText("sample.txt"), "file unchanged");

      await submitReport(reporter, report, {
        status: 200,
        data: { error: output.error },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - fs_edit replaces exactly one unique match and reports count",
    async () => {
      const report = newReport();
      await writeText("sample.txt", "alpha beta gamma");
      const tool = new FsEditTool({ workspaceRoot });

      const output = await tool.execute(
        { path: "sample.txt", old_string: "gamma", new_string: "GAMMA" },
        context
      );
      report.assertToBe(false, Boolean(output.isError), "not an error");
      report.assertToContain(
        output.content,
        "Replaced 1 occurrence(s)",
        "success content"
      );
      report.assertToBe(1, output.meta?.replacements, "replacements meta");
      report.assertToBe(1, output.meta?.occurrences, "occurrences meta");
      report.assertToBe(
        "alpha beta GAMMA",
        await readText("sample.txt"),
        "file content changed exactly once"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { content: output.content },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - fs_edit missing match is a structured FileSystemEditError and writes nothing",
    async () => {
      const report = newReport();
      const before = "alpha beta gamma";
      await writeText("sample.txt", before);
      const tool = new FsEditTool({ workspaceRoot });

      const output = await tool.execute(
        { path: "sample.txt", old_string: "zzz", new_string: "X" },
        context
      );
      report.assertToBe(true, output.isError, "isError");
      report.assertToBe(
        "FileSystemEditError",
        output.error?.name,
        "error name"
      );
      report.assertToBe("FS_EDIT_NOT_FOUND", output.error?.code, "error code");
      report.assertToBe(0, output.meta?.replacements, "replacements 0");
      report.assertToBe(before, await readText("sample.txt"), "file unchanged");

      await submitReport(reporter, report, {
        status: 200,
        data: { error: output.error },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - fs_edit ambiguous match reports occurrences, writes nothing, and replace_all replaces all",
    async () => {
      const report = newReport();
      const before = "foo bar foo baz foo";
      await writeText("sample.txt", before);
      const tool = new FsEditTool({ workspaceRoot });

      const ambiguous = await tool.execute(
        { path: "sample.txt", old_string: "foo", new_string: "qux" },
        context
      );
      report.assertToBe(true, ambiguous.isError, "ambiguous isError");
      report.assertToBe(
        "FileSystemEditError",
        ambiguous.error?.name,
        "ambiguous error name"
      );
      report.assertToBe(
        "FS_AMBIGUOUS_EDIT",
        ambiguous.error?.code,
        "ambiguous code"
      );
      report.assertToBe(
        3,
        ambiguous.meta?.replacements,
        "ambiguous replacement count"
      );
      report.assertToBe(before, await readText("sample.txt"), "unchanged after ambiguous");

      const replaceAll = await tool.execute(
        {
          path: "sample.txt",
          old_string: "foo",
          new_string: "qux",
          replace_all: true,
        },
        context
      );
      report.assertToBe(false, Boolean(replaceAll.isError), "replace_all isError");
      report.assertToBe(3, replaceAll.meta?.replacements, "replace_all count");
      report.assertToBe(
        "qux bar qux baz qux",
        await readText("sample.txt"),
        "all occurrences replaced"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { ambiguous: ambiguous.meta, replaceAll: replaceAll.meta },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - fs_edit enforces binary, read-size and write-size bounds",
    async () => {
      const report = newReport();
      await writeFile(
        join(workspaceRoot, "binary.bin"),
        Buffer.from([0x61, 0x00, 0x62])
      );
      const binaryError = await captureRejection(
        new FsEditTool({ workspaceRoot }).execute(
          { path: "binary.bin", old_string: "a", new_string: "b" },
          context
        )
      );
      report.assertToBe(
        "FS_BINARY_FILE",
        (binaryError as FileSystemError).fsCode,
        "binary edit fsCode"
      );

      await writeText("large.txt", "0123456789ABCDEF");
      const largeError = await captureRejection(
        new FsEditTool({ workspaceRoot, maxReadBytes: 10 }).execute(
          { path: "large.txt", old_string: "0123", new_string: "X" },
          context
        )
      );
      report.assertToBe(
        "FS_READ_TOO_LARGE",
        (largeError as FileSystemError).fsCode,
        "oversized edit fsCode"
      );

      await writeText("grow.txt", "aa");
      const growError = await captureRejection(
        new FsEditTool({ workspaceRoot, maxWriteBytes: 5 }).execute(
          { path: "grow.txt", old_string: "aa", new_string: "aaaaaaaa" },
          context
        )
      );
      report.assertToBe(
        "FS_WRITE_TOO_LARGE",
        (growError as FileSystemError).fsCode,
        "edit write bound fsCode"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
