import "reflect-metadata";
import { createHash } from "node:crypto";
import { chmod, lstat, mkdir, readdir, readFile, rename, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FileContentService } from "../../../../plugins/files/src/backend/services/FileContentService";
import { encodeText } from "../../../../plugins/files/src/backend/text-encoding";
import {
  FilesConflictError,
  FilesForbiddenError,
  FilesUnprocessableError,
  FilesUnsupportedContentError,
  FilesValidationError,
} from "../../../../plugins/files/src/shared/errors";
import type { WorkspaceFilesEncoding } from "../../../../plugins/files/src/shared/workspace-files";
import { testWorkspace, type TestWorkspace } from "./content-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const ENCODINGS: readonly WorkspaceFilesEncoding[] = [
  "utf8", "utf8-bom", "utf16le", "utf16le-bom", "utf16be", "utf16be-bom",
  "utf32le-bom", "utf32be-bom", "gbk", "gb18030",
];
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** Text each encoding is detected from. */
function sample(encoding: WorkspaceFilesEncoding, eol: string): string {
  const word = encoding === "gbk" ? "中文" : encoding === "gb18030" ? "中文😀" : encoding === "utf8" ? "é中" : "text";
  return `line ${word}${eol}second line of ${word}`;
}

describe("workspace file content", () => {
  let ws: TestWorkspace;
  const service = new FileContentService();
  const file = (name: string) => join(ws.root, name);

  beforeEach(async () => {
    ws = await testWorkspace();
    service.configure();
  });
  afterEach(() => ws.dispose());

  const read = (path: string) => service.content(ws.id, path);
  const save = (path: string, version: string, text: string) =>
    service.save(ws.id, path, version, Buffer.from(text, "utf8"));
  const leftovers = async () => (await readdir(ws.root)).filter((n) => n.endsWith(".tmp"));

  it("C48 content reads each encoding ending and kind", async () => {
    for (const encoding of ENCODINGS) {
      for (const eol of ["\n", "\r\n"]) {
        const text = sample(encoding, eol);
        const bytes = encodeText(text, encoding);
        await writeFile(file("a.txt"), bytes);
        expect(await read("a.txt")).toEqual({
          path: "a.txt",
          kind: "text",
          content: text,
          version: sha(bytes),
          encoding,
          eol: eol === "\n" ? "lf" : "crlf",
          size: bytes.length,
          writable: true,
        });
      }
    }
    await writeFile(file("mixed"), "a\r\nb\nc");
    expect((await read("mixed")).eol).toBe("mixed");
    await writeFile(file("bin"), Buffer.from([1, 0, 2, 3, 0, 0, 0, 5]));
    expect((await read("bin")).kind).toBe("binary");
    await writeFile(file("big"), Buffer.alloc(5242881, "a"));
    expect(await read("big")).toMatchObject({ kind: "too-large", version: "", size: 5242881 });
    await writeFile(file("ro"), "x");
    await chmod(file("ro"), 0o440);
    if (process.getuid?.() !== 0) expect((await read("ro")).writable).toBe(false);
    await expect(read(".")).rejects.toBeInstanceOf(FilesValidationError);
    await expect(read("../x")).rejects.toBeInstanceOf(FilesValidationError);
  });

  it("C49 save keeps encoding ending mode and link", async () => {
    for (const encoding of ENCODINGS) {
      for (const eol of ["\n", "\r\n"]) {
        const bytes = encodeText(sample(encoding, eol), encoding);
        await writeFile(file("a.txt"), bytes);
        const { content, version } = await read("a.txt");
        const saved = await save("a.txt", version, content as string);
        expect((await readFile(file("a.txt"))).equals(bytes)).toBe(true);
        expect(saved).toMatchObject({ encoding, version: sha(bytes) });
      }
    }

    // The editor sends LF; the file keeps CRLF and its mode.
    await writeFile(file("m"), "a\r\nb\r\n");
    await chmod(file("m"), 0o640);
    await save("m", (await read("m")).version, "a\nc\n");
    expect(await readFile(file("m"), "utf8")).toBe("a\r\nc\r\n");
    expect((await stat(file("m"))).mode & 0o777).toBe(0o640);

    await symlink(file("m"), file("link"));
    await save("link", (await read("link")).version, "z\n");
    expect((await lstat(file("link"))).isSymbolicLink()).toBe(true);
    expect(await readFile(file("m"), "utf8")).toBe("z\r\n");

    service.configure({
      beforeRename: () => {
        throw new Error("disk full");
      },
    });
    await expect(save("m", (await read("m")).version, "new\n")).rejects.toThrow("disk full");
    expect(await readFile(file("m"), "utf8")).toBe("z\r\n");
    expect(await leftovers()).toEqual([]);
    service.configure();

    const gbk = encodeText("中文\n", "gbk");
    await writeFile(file("g"), gbk);
    await expect(save("g", sha(gbk), "😀\n")).rejects.toBeInstanceOf(FilesUnprocessableError);
    expect((await readFile(file("g"))).equals(gbk)).toBe(true);

    const binary = Buffer.from([1, 0, 2, 3, 0, 0, 0, 5]);
    await writeFile(file("bin"), binary);
    await expect(save("bin", sha(binary), "x")).rejects.toBeInstanceOf(FilesUnsupportedContentError);
  });

  it("C50 a changed file is never overwritten", async () => {
    await writeFile(file("a"), "one\n");
    const { version } = await read("a");
    await writeFile(file("a"), "two\n");
    await expect(save("a", version, "mine\n")).rejects.toBeInstanceOf(FilesConflictError);
    expect(await readFile(file("a"), "utf8")).toBe("two\n");
    await expect(save("a", "", "mine\n")).rejects.toBeInstanceOf(FilesValidationError);

    const current = (await read("a")).version;
    const results = await Promise.allSettled([save("a", current, "x\n"), save("a", current, "y\n")]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason)
      .toBeInstanceOf(FilesConflictError);

    // Changed between the comparison and the rename.
    service.configure({ beforeRename: () => writeFile(file("a"), "other\n") });
    await expect(save("a", (await read("a")).version, "z\n")).rejects.toBeInstanceOf(FilesConflictError);
    expect(await readFile(file("a"), "utf8")).toBe("other\n");
    expect(await leftovers()).toEqual([]);
  });

  describe("C51 operations stay in the folder that was proved", () => {
    /** `dir/a` inside the workspace, `a` outside; `dir` becomes a link out. */
    async function prepare() {
      await mkdir(file("dir"));
      await writeFile(file("dir/a"), "inside\n");
      await writeFile(join(ws.outside, "a"), "outside\n");
      return async () => {
        await rename(file("dir"), file("moved"));
        await symlink(ws.outside, file("dir"));
      };
    }

    it("C51 operations stay in the folder that was proved: read and save", async () => {
      const swap = await prepare();
      const { version } = await read("dir/a");
      service.configure({ afterOpen: swap });
      await save("dir/a", version, "saved\n");
      expect(await readFile(join(ws.outside, "a"), "utf8")).toBe("outside\n");
      expect(await readFile(file("moved/a"), "utf8")).toBe("saved\n");
      expect(await readdir(ws.outside)).toEqual(["a"]);
    });

    it("C51 operations stay in the folder that was proved: without /proc", async () => {
      const swap = await prepare();
      const { version } = await read("dir/a");
      service.configure({ afterOpen: swap, openedPath: async () => null });
      await expect(save("dir/a", version, "saved\n")).rejects.toBeInstanceOf(FilesForbiddenError);
      expect(await readFile(join(ws.outside, "a"), "utf8")).toBe("outside\n");
      expect(await readdir(ws.outside)).toEqual(["a"]);
    });

    it("C51 operations stay in the folder that was proved: links out", async () => {
      await writeFile(join(ws.outside, "a"), "outside\n");
      await symlink(join(ws.outside, "a"), file("out"));
      await symlink(ws.outside, file("outdir"));
      await expect(read("out")).rejects.toBeInstanceOf(FilesForbiddenError);
      await expect(read("outdir/a")).rejects.toBeInstanceOf(FilesForbiddenError);
    });
  });
});
