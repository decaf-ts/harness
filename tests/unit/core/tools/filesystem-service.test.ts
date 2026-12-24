import "reflect-metadata";
import {
  chmod,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  DEFAULT_FILE_SYSTEM_LIMITS,
  FileSystemError,
  FileSystemService,
} from "../../../../src/backend/core/tools/FileSystemService";
import {
  FsListTool,
  FsMetaTool,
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
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("FileSystemService over a real fixture workspace", () => {
  const reporter = installReporter("unit-filesystem-service");
  let workspaceRoot: string;
  let context: ToolExecutionContext;
  const extraDirs: string[] = [];

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-fs-service-");
    context = {
      sessionId: "fs-service-session",
      workspaceRoot,
      workingDirectory: join(workspaceRoot, ".harness/sessions/fs-service-session"),
    };
  });

  afterEach(async () => {
    while (extraDirs.length) await removeDir(extraDirs.pop()!);
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - default limit clamps to maxReadLines and flags truncatedByLines",
    async () => {
      const report = newReport();
      const service = new FileSystemService({ workspaceRoot, maxReadLines: 2 });
      await writeFile(join(workspaceRoot, "many.txt"), "a\nb\nc\nd", "utf8");

      const defaulted = await service.read("many.txt");
      report.assertToBe(2, defaulted.lines.length, "default window line count");
      report.assertToBe(true, defaulted.truncatedByLines, "truncatedByLines");
      report.assertToBe(false, defaulted.truncatedByBytes, "not truncatedByBytes");
      report.assertToBe(false, defaulted.truncatedByLineLength, "not byLineLength");
      report.assertToBe(true, defaulted.truncated, "truncated OR flag");
      report.assertToBe(4, defaulted.totalLines, "totalLines");

      const overLimit = await service.read("many.txt", { limit: 50 });
      report.assertToBe(
        2,
        overLimit.lines.length,
        "limit above maxReadLines is clamped"
      );

      const offset = await service.read("many.txt", { offset: 2, limit: 1 });
      report.assertToBe(2, offset.offset, "offset preserved");
      report.assertToBe(1, offset.lines.length, "offset window length");
      report.assertToBe(3, offset.lines[0].number, "1-based line number");
      report.assertToBe("c", offset.lines[0].text, "offset line text");
      report.assertToBe(true, offset.truncatedByLines, "offset still truncates");

      await submitReport(reporter, report, {
        status: 200,
        data: { totalLines: defaulted.totalLines },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a file larger than maxReadBytes reports truncatedByBytes and a real totalBytes",
    async () => {
      const report = newReport();
      const content = "0123456789ABCDEF";
      await writeFile(join(workspaceRoot, "big.txt"), content, "utf8");
      const service = new FileSystemService({ workspaceRoot, maxReadBytes: 10 });

      const result = await service.read("big.txt");
      report.assertToBe(true, result.truncatedByBytes, "truncatedByBytes");
      report.assertToBe(false, result.truncatedByLines, "not truncatedByLines");
      report.assertToBe(Buffer.byteLength(content, "utf8"), result.totalBytes, "totalBytes is real size");
      report.assertToBe(true, result.truncated, "truncated OR flag");
      report.assertToBe(true, Buffer.byteLength(result.text, "utf8") <= 10, "text capped to maxReadBytes");
      report.assertToBe(false, result.text.includes("ABCDEF"), "tail omitted");

      await submitReport(reporter, report, {
        status: 200,
        data: { totalBytes: result.totalBytes, text: result.text },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - an over-long line is clamped and flags truncatedByLineLength",
    async () => {
      const report = newReport();
      await writeFile(
        join(workspaceRoot, "long.txt"),
        "abcdefghij\nshort",
        "utf8"
      );
      const service = new FileSystemService({ workspaceRoot, maxLineLength: 5 });

      const result = await service.read("long.txt");
      report.assertToBe(true, result.truncatedByLineLength, "truncatedByLineLength");
      report.assertToBe(5, result.lines[0].text.length, "clamped line length");
      report.assertToBe("abcde", result.lines[0].text, "clamped line text");
      report.assertToBe("short", result.lines[1].text, "short line untouched");
      report.assertToBe(true, result.truncated, "truncated OR flag");

      await submitReport(reporter, report, {
        status: 200,
        data: { firstLine: result.lines[0].text },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - NUL-byte files are rejected on read and flagged in meta",
    async () => {
      const report = newReport();
      const binaryPath = join(workspaceRoot, "binary.bin");
      await writeFile(binaryPath, Buffer.from([0x68, 0x69, 0x00, 0x21]));
      await writeFile(join(workspaceRoot, "text.txt"), "plain text", "utf8");
      await writeFile(join(workspaceRoot, "empty.txt"), "", "utf8");

      const service = new FileSystemService({ workspaceRoot });
      const readError = await captureRejection(service.read("binary.bin"));
      report.assertToBe(
        true,
        readError instanceof FileSystemError,
        "read error is FileSystemError"
      );
      report.assertToBe(
        true,
        readError instanceof HarnessError,
        "read error is HarnessError"
      );
      report.assertToBe(
        "FS_BINARY_FILE",
        (readError as FileSystemError).fsCode,
        "read fsCode"
      );

      const toolError = await captureRejection(
        new FsReadTool({ workspaceRoot }).execute(
          { path: "binary.bin" },
          context
        )
      );
      report.assertToBe(
        "FS_BINARY_FILE",
        (toolError as FileSystemError).fsCode,
        "fs_read fsCode"
      );

      const binaryMeta = await service.meta("binary.bin");
      report.assertToBe(true, binaryMeta.binary, "binary meta flag");
      const textMeta = await service.meta("text.txt");
      report.assertToBe(false, textMeta.binary, "text meta flag");
      const emptyMeta = await service.meta("empty.txt");
      report.assertToBe(false, emptyMeta.binary, "empty meta flag");

      await submitReport(reporter, report, {
        status: 200,
        data: { binaryMeta, textMeta, emptyMeta },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - parent, absolute and symlink escapes are rejected with FS_PATH_ESCAPE",
    async () => {
      const report = newReport();
      const service = new FileSystemService({ workspaceRoot });

      const lexical = await captureRejection(service.read("../escape.txt"));
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (lexical as FileSystemError).fsCode,
        "lexical fsCode"
      );
      report.assertToContain(
        (lexical as Error).message,
        "escapes the workspace root",
        "lexical message"
      );

      const absolute = await captureRejection(service.read("/etc/passwd"));
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (absolute as FileSystemError).fsCode,
        "absolute fsCode"
      );
      report.assertToContain(
        (absolute as Error).message,
        "escapes the workspace root",
        "absolute message"
      );

      const writeEscape = await captureRejection(
        service.write("../escape.txt", "nope")
      );
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (writeEscape as FileSystemError).fsCode,
        "write fsCode"
      );

      const listEscape = await captureRejection(service.list(".."));
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (listEscape as FileSystemError).fsCode,
        "list fsCode"
      );

      const outside = await tempDir("harness-fs-service-outside-");
      extraDirs.push(outside);
      await writeFile(join(outside, "secret.txt"), "outside-secret", "utf8");
      await mkdir(join(workspaceRoot, "links"), { recursive: true });
      await symlink(outside, join(workspaceRoot, "links", "escape"), "dir");

      const symlinkEscape = await captureRejection(
        service.read("links/escape/secret.txt")
      );
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (symlinkEscape as FileSystemError).fsCode,
        "symlink fsCode"
      );
      report.assertToContain(
        (symlinkEscape as Error).message,
        "resolves outside the workspace root",
        "symlink message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - list returns sorted relative entries up to depth and is bounded",
    async () => {
      const report = newReport();
      const service = new FileSystemService({ workspaceRoot });
      await service.write("a.txt", "a");
      await service.write("bdir/c.txt", "c");
      await service.write("bdir/sub/d.txt", "d");
      await service.write("e.txt", "e");

      const depthOne = await service.list(".");
      report.assertToBe(1, depthOne.depth, "default depth");
      report.assertToBe(false, depthOne.truncated, "not truncated");
      report.assertToEqual(
        ["a.txt", "bdir", "e.txt"],
        depthOne.entries.map((entry) => entry.name),
        "depth 1 names sorted"
      );
      report.assertToBe(
        "directory",
        depthOne.entries.find((entry) => entry.name === "bdir")?.type,
        "directory type"
      );

      const depthTwo = await service.list(".", { depth: 2 });
      report.assertToEqual(
        ["a.txt", "bdir", "bdir/c.txt", "bdir/sub", "e.txt"],
        depthTwo.entries.map((entry) => entry.relativePath),
        "depth 2 relative paths in order"
      );
      report.assertToBe(
        "directory",
        depthTwo.entries.find((entry) => entry.name === "sub")?.type,
        "nested directory type"
      );

      const clampedLow = await service.list(".", { depth: 0 });
      report.assertToBe(1, clampedLow.depth, "depth clamped to 1");
      const clampedHigh = await service.list(".", { depth: 99 });
      report.assertToBe(8, clampedHigh.depth, "depth clamped to 8");

      const bounded = new FileSystemService({
        workspaceRoot,
        maxListEntries: 2,
      });
      const truncated = await bounded.list(".", { depth: 2 });
      report.assertToBe(2, truncated.entries.length, "bounded entry count");
      report.assertToBe(true, truncated.truncated, "bounded truncated flag");

      const listTool = new FsListTool({ workspaceRoot });
      const toolOutput = await listTool.execute(
        { path: ".", depth: 1 },
        context
      );
      report.assertToContain(toolOutput.content, "f\ta.txt", "fs_list file marker");
      report.assertToContain(toolOutput.content, "d\tbdir", "fs_list dir marker");
      report.assertToBe(3, toolOutput.meta?.entries, "fs_list entry count");
      report.assertToBe(false, toolOutput.meta?.truncated, "fs_list truncated");

      await submitReport(reporter, report, {
        status: 200,
        data: { depthOne: depthOne.entries, depthTwo: depthTwo.entries },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - meta reports type, size and binary for files and directories",
    async () => {
      const report = newReport();
      const service = new FileSystemService({ workspaceRoot });
      await service.write("a.txt", "abc");
      await service.write("bdir/c.txt", "c");

      const fileMeta = await service.meta("a.txt");
      report.assertToBe("file", fileMeta.type, "file type");
      report.assertToBe(3, fileMeta.size, "file size");
      report.assertToBe(false, fileMeta.binary, "file binary");
      report.assertToBe("a.txt", fileMeta.relativePath, "file relative path");

      const dirMeta = await service.meta("bdir");
      report.assertToBe("directory", dirMeta.type, "directory type");
      report.assertToBe(null, dirMeta.binary, "directory binary null");

      const metaTool = new FsMetaTool({ workspaceRoot });
      const toolOutput = await metaTool.execute({ path: "a.txt" }, context);
      const parsed = JSON.parse(toolOutput.content);
      report.assertToBe("file", parsed.type, "fs_meta JSON type");
      report.assertToBe(3, parsed.size, "fs_meta JSON size");
      report.assertToBe(false, parsed.binary, "fs_meta JSON binary");
      report.assertToBe(false, toolOutput.meta?.binary, "fs_meta meta binary");

      await submitReport(reporter, report, {
        status: 200,
        data: { fileMeta, dirMeta },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - content above maxWriteBytes is rejected with FS_WRITE_TOO_LARGE",
    async () => {
      const report = newReport();
      const service = new FileSystemService({ workspaceRoot, maxWriteBytes: 5 });
      const serviceError = await captureRejection(
        service.write("big.txt", "123456")
      );
      report.assertToBe(
        "FS_WRITE_TOO_LARGE",
        (serviceError as FileSystemError).fsCode,
        "service write fsCode"
      );
      report.assertToBe(
        true,
        serviceError instanceof HarnessError,
        "service write is HarnessError"
      );

      const tool = new FsWriteTool({ workspaceRoot, maxWriteBytes: 5 });
      const toolError = await captureRejection(
        tool.execute({ path: "big2.txt", content: "123456" }, context)
      );
      report.assertToBe(
        "FS_WRITE_TOO_LARGE",
        (toolError as FileSystemError).fsCode,
        "fs_write fsCode"
      );

      const ok = await service.write("ok.txt", "12345");
      report.assertToBe(5, ok.bytes, "within-limit write succeeds");

      await submitReport(reporter, report, {
        status: 200,
        data: { bytes: ok.bytes },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - exported default limits match the documented values",
    async () => {
      const report = newReport();
      report.assertToBe(
        1_048_576,
        DEFAULT_FILE_SYSTEM_LIMITS.maxReadBytes,
        "maxReadBytes default"
      );
      report.assertToBe(
        1_048_576,
        DEFAULT_FILE_SYSTEM_LIMITS.maxWriteBytes,
        "maxWriteBytes default"
      );
      report.assertToBe(2_000, DEFAULT_FILE_SYSTEM_LIMITS.maxReadLines, "maxReadLines default");
      report.assertToBe(2_000, DEFAULT_FILE_SYSTEM_LIMITS.maxLineLength, "maxLineLength default");
      report.assertToBe(1_000, DEFAULT_FILE_SYSTEM_LIMITS.maxListEntries, "maxListEntries default");
      report.assertToBe(8_192, DEFAULT_FILE_SYSTEM_LIMITS.binaryProbeBytes, "binaryProbeBytes default");

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 10 - readBytes enforces maxBytes on the opened file handle",
    async () => {
      const report = newReport();
      await writeFile(join(workspaceRoot, "bytes.bin"), Buffer.from([1, 2, 3, 4, 5, 6]));
      await mkdir(join(workspaceRoot, "bytes-dir"), { recursive: true });
      const service = new FileSystemService({ workspaceRoot, maxReadBytes: 4 });

      const tooLarge = await captureRejection(service.readBytes("bytes.bin"));
      report.assertToBe(
        "FS_FILE_TOO_LARGE",
        (tooLarge as FileSystemError).fsCode,
        "service maxBytes fsCode"
      );
      report.assertToBe(413, (tooLarge as FileSystemError).code, "service maxBytes status");
      report.assertToBe(4, (tooLarge as FileSystemError).details.limit, "service limit detail");

      const stricter = await captureRejection(
        service.readBytes("bytes.bin", { maxBytes: 2 })
      );
      report.assertToBe(
        "FS_FILE_TOO_LARGE",
        (stricter as FileSystemError).fsCode,
        "option maxBytes fsCode"
      );
      report.assertToBe(2, (stricter as FileSystemError).details.limit, "option limit detail");

      const exact = await service.readBytes("bytes.bin", { maxBytes: 6 });
      report.assertToBe(6, exact.size, "exact size");
      report.assertToBe(6, exact.bytes.length, "exact byte length");
      report.assertToEqual(
        [1, 2, 3, 4, 5, 6],
        Array.from(exact.bytes),
        "raw bytes content"
      );
      report.assertToBe("bytes.bin", exact.relativePath, "relative path");

      const directory = await captureRejection(service.readBytes("bytes-dir"));
      report.assertToBe(
        "FS_NOT_FILE",
        (directory as FileSystemError).fsCode,
        "directory fsCode"
      );
      report.assertToBe(400, (directory as FileSystemError).code, "directory status");

      const escape = await captureRejection(service.readBytes("../escape.png"));
      report.assertToBe(
        "FS_PATH_ESCAPE",
        (escape as FileSystemError).fsCode,
        "escape fsCode"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { size: exact.size },
      });
    }
  );

  it.each(["read", "readBytes", "meta", "list"] as const)(
    "%s refuses a parent folder swapped for a link just after resolving",
    async (reader) => {
      const outside = await tempDir("harness-fs-outside-");
      extraDirs.push(outside);
      const parent = join(workspaceRoot, "pdir");
      for (const base of [parent, outside]) {
        await mkdir(join(base, "sub"), { recursive: true });
        await writeFile(join(base, "target.txt"), "content", "utf8");
      }
      const service = new FileSystemService({
        workspaceRoot: await realpath(workspaceRoot),
      });
      const seam = service as unknown as {
        resolveExisting(requested: string): Promise<string>;
      };
      const resolveExisting = seam.resolveExisting.bind(service);
      seam.resolveExisting = async (requested) => {
        const resolved = await resolveExisting(requested);
        await rename(parent, `${parent}-moved`);
        await symlink(outside, parent);
        return resolved;
      };

      const failure = await captureRejection(
        service[reader](reader === "list" ? "pdir/sub" : "pdir/target.txt")
      );
      expect((failure as FileSystemError).fsCode).toBe("FS_PATH_ESCAPE");
    }
  );

  /** A workspace and an outside folder that hold the same tree. */
  async function swappable() {
    const outside = await tempDir("harness-fs-outside-");
    extraDirs.push(outside);
    const root = await realpath(workspaceRoot);
    const parent = join(root, "pdir");
    for (const base of [parent, outside]) {
      await mkdir(base, { recursive: true });
      await writeFile(join(base, "target.txt"), "before", "utf8");
    }
    const swap = async () => {
      await rename(parent, `${parent}-moved`);
      await symlink(outside, parent);
    };
    const service = new FileSystemService({ workspaceRoot: root });
    return { outside, parent, swap, service };
  }

  const writers = {
    write: (service: FileSystemService) =>
      service.write("pdir/target.txt", "after"),
    newFolder: (service: FileSystemService) =>
      service.write("pdir/fresh/new.txt", "after"),
    edit: (service: FileSystemService) =>
      service.edit("pdir/target.txt", { oldText: "before", newText: "after" }),
  };

  async function expectUntouched(outside: string) {
    expect(await readdir(outside)).toEqual(["target.txt"]);
    expect(await readFile(join(outside, "target.txt"), "utf8")).toBe("before");
  }

  it.each(["write", "newFolder", "edit"] as const)(
    "%s refuses a parent folder swapped for a link before it is opened",
    async (writer) => {
      const { outside, swap, service } = await swappable();
      const seam = service as unknown as {
        openInside(canonical: string, requested: string): Promise<unknown>;
      };
      const openInside = seam.openInside.bind(service);
      let swapped = false;
      seam.openInside = async (canonical, requested) => {
        if (!swapped) {
          swapped = true;
          await swap();
        }
        return openInside(canonical, requested);
      };

      const failure = await captureRejection(writers[writer](service));
      expect((failure as FileSystemError).fsCode).toBe("FS_PATH_ESCAPE");
      await expectUntouched(outside);
    }
  );

  // needs /proc: the handle of the proven folder is what is written through
  (process.platform === "linux" ? it : it.skip).each([
    "write",
    "newFolder",
    "edit",
  ] as const)(
    "%s stays in the proven parent folder when it is swapped afterwards",
    async (writer) => {
      const { outside, parent, swap, service } = await swappable();
      const seam = service as unknown as {
        openInside(
          canonical: string,
          requested: string
        ): Promise<{ handle: unknown }>;
      };
      const openInside = seam.openInside.bind(service);
      let swapped = false;
      seam.openInside = async (canonical, requested) => {
        const opened = await openInside(canonical, requested);
        if (!swapped && canonical === parent) {
          swapped = true;
          await swap();
        }
        return opened;
      };

      await writers[writer](service);
      expect(swapped).toBe(true);
      await expectUntouched(outside);
      const written = writer === "newFolder" ? "fresh/new.txt" : "target.txt";
      expect(await readFile(join(`${parent}-moved`, written), "utf8")).toBe(
        "after"
      );
    }
  );

  it("write and edit keep the file mode, CRLF and no temporary file", async () => {
    const service = new FileSystemService({ workspaceRoot });
    const file = join(workspaceRoot, "run.sh");
    await writeFile(file, "one\r\ntwo\r\n", "utf8");
    await chmod(file, 0o750);

    await service.edit("run.sh", { oldText: "two", newText: "three" });
    expect(await readFile(file, "utf8")).toBe("one\r\nthree\r\n");
    expect((await stat(file)).mode & 0o777).toBe(0o750);

    await service.write("run.sh", "four\r\n");
    expect((await stat(file)).mode & 0o777).toBe(0o750);
    expect(await readdir(workspaceRoot)).toEqual(["run.sh"]);
  });
});
