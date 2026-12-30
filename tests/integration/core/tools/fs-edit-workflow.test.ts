import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  FsEditTool,
  FsListTool,
  FsMetaTool,
  FsReadTool,
  FsWriteTool,
} from "../../../../src/backend/core/tools/builtin/fs.tool";
import { StrReplaceTool } from "../../../../src/backend/core/tools/builtin/str-replace.tool";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
  toolCall,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: filesystem tools and str_replace through a real ToolRegistry", () => {
  const reporter = installReporter("integration-fs-edit-workflow");
  let workspaceRoot: string;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let disposers: Array<() => void> = [];

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-int-fs-edit-");
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-int-fs-edit-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    disposers = [
      registry.register(new FsWriteTool({ workspaceRoot })),
      registry.register(new FsReadTool({ workspaceRoot })),
      registry.register(new FsListTool({ workspaceRoot })),
      registry.register(new FsMetaTool({ workspaceRoot })),
      registry.register(new FsEditTool({ workspaceRoot })),
      registry.register(new StrReplaceTool({ workspaceRoot })),
    ];
  });

  afterEach(async () => {
    while (disposers.length) disposers.pop()!();
    disposers = [];
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - write -> bounded read -> list -> meta -> str_replace -> re-read reflects the edit",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "fs-edit-workflow" });
      const original = "line one\nline two\nline three";

      const written = (
        await registry.execute(session.sessionId, [
          toolCall("c-write", "fs_write", {
            path: "docs/plan.txt",
            content: original,
          }),
        ])
      )[0];
      report.assertToBe(false, written.isError, "fs_write isError");
      report.assertToBe(
        "docs/plan.txt",
        written.meta?.relativePath,
        "fs_write relativePath"
      );

      const read = (
        await registry.execute(session.sessionId, [
          toolCall("c-read", "fs_read", { path: "docs/plan.txt", limit: 2 }),
        ])
      )[0];
      report.assertToBe(false, read.isError, "fs_read isError");
      report.assertToContain(read.content, "1|line one", "fs_read first line");
      report.assertToContain(read.content, "2|line two", "fs_read second line");
      report.assertToBe(true, read.meta?.truncatedByLines, "fs_read truncatedByLines");
      report.assertToBe(2, read.meta?.lines, "fs_read selected lines");

      const listed = (
        await registry.execute(session.sessionId, [
          toolCall("c-list", "fs_list", { path: "docs", depth: 1 }),
        ])
      )[0];
      report.assertToBe(false, listed.isError, "fs_list isError");
      report.assertToContain(listed.content, "f\tdocs/plan.txt", "fs_list content");
      report.assertToBe(1, listed.meta?.entries, "fs_list entries");

      const meta = (
        await registry.execute(session.sessionId, [
          toolCall("c-meta", "fs_meta", { path: "docs/plan.txt" }),
        ])
      )[0];
      report.assertToBe(false, meta.isError, "fs_meta isError");
      report.assertToBe("file", meta.meta?.type, "fs_meta type");
      report.assertToBe(false, meta.meta?.binary, "fs_meta binary");
      report.assertToBe(
        Buffer.byteLength(original, "utf8"),
        meta.meta?.size,
        "fs_meta size"
      );

      const replaced = (
        await registry.execute(session.sessionId, [
          toolCall("c-replace", "str_replace", {
            path: "docs/plan.txt",
            old_str: "line two",
            new_str: "line 2",
          }),
        ])
      )[0];
      report.assertToBe(false, replaced.isError, "str_replace isError");
      report.assertToContain(
        replaced.content,
        "Replaced 1 occurrence(s)",
        "str_replace content"
      );
      report.assertToBe(1, replaced.meta?.replacements, "str_replace replacements");

      const reRead = (
        await registry.execute(session.sessionId, [
          toolCall("c-reread", "fs_read", { path: "docs/plan.txt" }),
        ])
      )[0];
      report.assertToContain(reRead.content, "2|line 2", "edited line reflected");
      report.assertToContain(reRead.content, "3|line three", "third line intact");

      const onDisk = await readFile(
        join(workspaceRoot, "docs", "plan.txt"),
        "utf8"
      );
      report.assertToBe("line one\nline 2\nline three", onDisk, "edited bytes on disk");

      await submitReport(reporter, report, { status: 200, data: { onDisk } });
    }
  );

  void itReportsOnFailure(
    "four edits of one file in one message stay all four, 20 of 20 times",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "many-edits" });
      registry.configure({
        guardMode: "auto",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 4,
      });
      await mkdir(join(workspaceRoot, "many"), { recursive: true });
      let right = 0;
      const wrong: string[] = [];
      for (let index = 0; index < 20; index += 1) {
        const tool = index % 2 === 0 ? "str_replace" : "fs_edit";
        const path = `many/file-${index}.txt`;
        const lines = ["aaa", "bbb", "ccc", "ddd"];
        await writeFile(join(workspaceRoot, path), lines.join("\n"), "utf8");
        const toolArgs = (old: string, next: string) =>
          tool === "str_replace"
            ? { path, old_str: old, new_str: next }
            : { path, old_string: old, new_string: next };
        const results = await registry.execute(
          session.sessionId,
          lines.map((line, lineIndex) =>
            toolCall(`edit-${index}-${lineIndex}`, tool, toolArgs(line, line.toUpperCase()))
          )
        );
        const failed = results.filter((result) => result.isError);
        const text = await readFile(join(workspaceRoot, path), "utf8");
        if (failed.length === 0 && text === "AAA\nBBB\nCCC\nDDD") right += 1;
        else wrong.push(`${tool}:${index}:${failed.length}:${text}`);
      }
      report.assertToBe(20, right, "all twenty files kept all four edits");
      report.assertToEqual([], wrong, "wrong files");
      await submitReport(reporter, report, {
        status: 200,
        data: { right, wrong },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - missing and ambiguous str_replace leave the file unchanged through the registry",
    async () => {
      const report = newReport();
      const session = await sessions.createSession({ title: "fs-edit-failures" });
      const original = "foo bar foo";

      const written = (
        await registry.execute(session.sessionId, [
          toolCall("c-write", "fs_write", {
            path: "docs/dup.txt",
            content: original,
          }),
        ])
      )[0];
      report.assertToBe(false, written.isError, "seed write isError");
      const before = await readFile(
        join(workspaceRoot, "docs", "dup.txt"),
        "utf8"
      );

      const missing = (
        await registry.execute(session.sessionId, [
          toolCall("c-missing", "str_replace", {
            path: "docs/dup.txt",
            old_str: "nothere",
            new_str: "X",
          }),
        ])
      )[0];
      report.assertToBe(true, missing.isError, "missing isError");
      report.assertToBe("StrReplaceError", missing.error?.name, "missing error name");
      report.assertToBe("FS_EDIT_NOT_FOUND", missing.error?.code, "missing error code");
      report.assertToBe(0, missing.meta?.replacements, "missing replacements 0");
      report.assertToBe(
        before,
        await readFile(join(workspaceRoot, "docs", "dup.txt"), "utf8"),
        "unchanged after missing"
      );

      const ambiguous = (
        await registry.execute(session.sessionId, [
          toolCall("c-ambiguous", "str_replace", {
            path: "docs/dup.txt",
            old_str: "foo",
            new_str: "qux",
          }),
        ])
      )[0];
      report.assertToBe(true, ambiguous.isError, "ambiguous isError");
      report.assertToBe(
        "StrReplaceError",
        ambiguous.error?.name,
        "ambiguous error name"
      );
      report.assertToBe(
        "FS_AMBIGUOUS_EDIT",
        ambiguous.error?.code,
        "ambiguous error code"
      );
      report.assertToBe(2, ambiguous.meta?.replacements, "ambiguous replacement count");
      report.assertToBe(
        before,
        await readFile(join(workspaceRoot, "docs", "dup.txt"), "utf8"),
        "unchanged after ambiguous"
      );

      const replaceAll = (
        await registry.execute(session.sessionId, [
          toolCall("c-replace-all", "str_replace", {
            path: "docs/dup.txt",
            old_str: "foo",
            new_str: "qux",
            replace_all: true,
          }),
        ])
      )[0];
      report.assertToBe(false, replaceAll.isError, "replace_all isError");
      report.assertToBe(2, replaceAll.meta?.replacements, "replace_all count");
      report.assertToBe(
        "qux bar qux",
        await readFile(join(workspaceRoot, "docs", "dup.txt"), "utf8"),
        "replace_all written"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
