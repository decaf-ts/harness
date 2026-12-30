import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceFiles } from "../../../../src/backend/core/workspace/WorkspaceFiles";
import { FileSystemError } from "../../../../src/backend/core/tools/FileSystemService";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("WorkspaceFiles bounded reads, lists and metadata (real workspace)", () => {
  const reporter = installReporter("unit-workspace-files");
  const dirs: string[] = [];
  let registry: WorkspaceRegistry;
  let files: WorkspaceFiles;
  let workspaceId: string;
  let root: string;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  beforeEach(async () => {
    root = await newDir("harness-workspace-files-");
    await writeFile(
      join(root, "sample.txt"),
      ["line1", "line2", "line3", "line4", "line5"].join("\n"),
      "utf8"
    );
    await writeFile(join(root, "binary.bin"), Buffer.from([0, 1, 2, 3, 4]));
    await mkdir(join(root, "dir", "sub"), { recursive: true });
    await writeFile(join(root, "dir", "a.txt"), "a", "utf8");
    await writeFile(join(root, "dir", "sub", "b.txt"), "b", "utf8");

    registry = new WorkspaceRegistry();
    await registry.initialize(
      {},
      { adapter: "ram", alias: `harness-ws-files-${randomUUID()}` }
    );
    const workspace = await registry.create({ path: root, title: "Files" });
    workspaceId = workspace.workspace.workspaceId;
    files = new WorkspaceFiles();
    files.initialize(registry, { maxReadLines: 100 });
  });

  afterEach(async () => {
    await registry.dispose();
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - read pagination is a 1-based offset/limit window with eof tracking",
    async () => {
      const report = newReport();
      const window = await files.read(workspaceId, "sample.txt", {
        offset: 2,
        limit: 2,
      });
      report.assertToBe(2, window.offset, "1-based offset is echoed");
      report.assertToBe(2, window.limit, "limit is echoed");
      report.assertToBe(2, window.lines, "two lines selected");
      report.assertToBe("line2\nline3", window.text, "window text");
      report.assertToBe(false, window.eof, "not at eof");
      report.assertToBe(5, window.totalLines, "totalLines");

      const first = await files.read(workspaceId, "sample.txt", {
        offset: 1,
        limit: 1,
      });
      report.assertToBe("line1", first.text, "offset 1 is the first line");

      const tail = await files.read(workspaceId, "sample.txt", {
        offset: 5,
        limit: 10,
      });
      report.assertToBe("line5", tail.text, "offset 5 is the last line");
      report.assertToBe(true, tail.eof, "tail reaches eof");

      const all = await files.read(workspaceId, "sample.txt");
      report.assertToBe(1, all.offset, "default offset is 1");
      report.assertToBe(5, all.lines, "default read returns all lines");

      await submitReport(reporter, report, { status: 200, data: { window } });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - byte and line bounds are honored and binary reads are rejected",
    async () => {
      const report = newReport();
      await writeFile(join(root, "big.txt"), "0123456789ABCDEF", "utf8");
      const bounded = new WorkspaceFiles();
      bounded.initialize(registry, { maxReadBytes: 10, maxReadLines: 2 });

      const big = await bounded.read(workspaceId, "big.txt");
      report.assertToBe(16, big.totalBytes, "real totalBytes");
      report.assertToBe(true, big.truncated, "byte bound truncates");
      report.assertToBe(
        true,
        Buffer.byteLength(big.text, "utf8") <= 10,
        "text capped to maxReadBytes"
      );
      report.assertToBe(false, big.text.includes("ABCDEF"), "tail omitted");

      const capped = await bounded.read(workspaceId, "sample.txt");
      report.assertToBe(2, capped.lines, "line cap honored");
      report.assertToBe(true, capped.truncated, "line cap truncates");

      const binary = await captureRejection(
        files.read(workspaceId, "binary.bin")
      );
      report.assertToBe(
        "FS_BINARY_FILE",
        (binary as FileSystemError).fsCode,
        "binary read fsCode"
      );
      report.assertToBe(415, (binary as FileSystemError).code, "binary read status");

      await submitReport(reporter, report, {
        status: 200,
        data: { big, capped },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - list honors depth then the entry cap and meta reports type/size/mtime",
    async () => {
      const report = newReport();
      const depthOne = await files.list(workspaceId, ".", 1);
      report.assertToBe(1, depthOne.depth, "depth 1");
      report.assertToBe(false, depthOne.truncated, "depth 1 is not truncated");
      report.assertToEqual(
        ["binary.bin", "dir", "sample.txt"],
        depthOne.entries.map((entry) => entry.name),
        "depth 1 sorted names"
      );
      report.assertToBe(
        "directory",
        depthOne.entries.find((entry) => entry.name === "dir")?.type,
        "directory entry type"
      );

      const depthTwo = await files.list(workspaceId, ".", 2);
      report.assertToEqual(
        ["dir/a.txt", "dir/sub"],
        depthTwo.entries
          .filter((entry) => entry.path.startsWith("dir/"))
          .map((entry) => entry.path),
        "depth 2 nested relative paths"
      );
      report.assertToBe(
        false,
        depthTwo.entries.some((entry) => entry.path === "dir/sub/b.txt"),
        "depth 2 does not descend into a level-2 directory"
      );

      const bounded = new WorkspaceFiles();
      bounded.initialize(registry, { maxListEntries: 2 });
      const truncated = await bounded.list(workspaceId, ".", 2);
      report.assertToBe(2, truncated.entries.length, "entry cap count");
      report.assertToBe(true, truncated.truncated, "entry cap truncates");

      const sampleMeta = await files.meta(workspaceId, "sample.txt");
      report.assertToBe("file", sampleMeta.type, "file meta type");
      report.assertToBe(
        Buffer.byteLength(["line1", "line2", "line3", "line4", "line5"].join("\n")),
        sampleMeta.size,
        "file meta size"
      );
      report.assertToBe(true, sampleMeta.mtimeMs > 0, "file meta mtime");

      const dirMeta = await files.meta(workspaceId, "dir");
      report.assertToBe("directory", dirMeta.type, "directory meta type");

      const missing = await captureRejection(
        files.meta(workspaceId, "missing.txt")
      );
      report.assertToBe(
        "FS_NOT_FOUND",
        (missing as FileSystemError).fsCode,
        "missing meta fsCode"
      );
      report.assertToBe(404, (missing as FileSystemError).code, "missing meta status");

      await submitReport(reporter, report, {
        status: 200,
        data: { depthOne, sampleMeta },
      });
    }
  );
});
