import "reflect-metadata";
import { mkdir, readdir, readFile, rename, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FileUploadService } from "../../../../plugins/files/src/backend/services/FileUploadService";
import {
  FilesConflictError,
  FilesForbiddenError,
  FilesTooLargeError,
} from "../../../../plugins/files/src/shared/errors";
import { testWorkspace, type TestWorkspace } from "./content-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function* bytes(...chunks: string[]): AsyncGenerator<Buffer> {
  for (const chunk of chunks) yield Buffer.from(chunk);
}

describe("workspace file upload", () => {
  let ws: TestWorkspace;
  const service = new FileUploadService();
  const file = (name: string) => join(ws.root, name);
  const upload = (path: string, body = bytes("data"), replace?: string) =>
    service.upload(ws.id, path, replace, body);

  beforeEach(async () => {
    ws = await testWorkspace();
    service.configure();
  });
  afterEach(() => ws.dispose());

  it("C56 upload writes whole files only", async () => {
    expect(await upload("a/b/c.bin")).toEqual({ path: "a/b/c.bin", size: 4 });
    expect(await readFile(file("a/b/c.bin"), "utf8")).toBe("data");

    async function* stops(): AsyncGenerator<Buffer> {
      yield Buffer.from("half");
      throw new Error("aborted");
    }
    await expect(upload("a/half", stops())).rejects.toThrow("aborted");
    service.configure({ maxBytes: 4 });
    await expect(upload("a/big", bytes("data", "x"))).rejects.toBeInstanceOf(FilesTooLargeError);
    service.configure();

    await expect(upload("a/b/c.bin", bytes("new"), "false")).rejects.toBeInstanceOf(FilesConflictError);
    expect(await readFile(file("a/b/c.bin"), "utf8")).toBe("data");
    await upload("a/b/c.bin", bytes("new"));
    expect(await readFile(file("a/b/c.bin"), "utf8")).toBe("new");
    expect((await readdir(file("a"))).sort()).toEqual(["b"]);
    expect(await readdir(file("a/b"))).toEqual(["c.bin"]);
  });

  it("C51 operations stay in the folder that was proved: upload", async () => {
    await mkdir(file("dir"));
    await writeFile(join(ws.outside, "a"), "outside");
    await symlink(ws.outside, file("out"));
    await expect(upload("out/x")).rejects.toBeInstanceOf(FilesForbiddenError);
    await expect(upload("out/new/x")).rejects.toBeInstanceOf(FilesForbiddenError);

    service.configure({
      afterOpen: async () => {
        service.configure();
        await rename(file("dir"), file("moved"));
        await symlink(ws.outside, file("dir"));
      },
    });
    // The swap happens after the root folder opens: `dir` now leads outside.
    await expect(upload("dir/x")).rejects.toBeInstanceOf(FilesForbiddenError);
    expect(await readdir(ws.outside)).toEqual(["a"]);
  });

  it("C51 operations stay in the folder that was proved: upload swapped mid way", async () => {
    await mkdir(file("dir"));
    let opened = 0;
    service.configure({
      afterOpen: async () => {
        // The second open is the folder that receives the bytes.
        if (++opened !== 2) return;
        await rename(file("dir"), file("moved"));
        await symlink(ws.outside, file("dir"));
      },
    });
    await upload("dir/x");
    expect(await readdir(ws.outside)).toEqual([]);
    expect(await readdir(file("moved"))).toEqual(["x"]);
  });
});
