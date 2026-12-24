import "reflect-metadata";
import { lstat, mkdir, readdir, readFile, rename, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FileMutationService } from "../../../../plugins/files/src/backend/services/FileMutationService";
import {
  FilesConflictError,
  FilesForbiddenError,
  FilesValidationError,
} from "../../../../plugins/files/src/shared/errors";
import { testWorkspace, type TestWorkspace } from "./content-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("workspace file mutations", () => {
  let ws: TestWorkspace;
  const service = new FileMutationService();
  const file = (name: string) => join(ws.root, name);

  beforeEach(async () => {
    ws = await testWorkspace();
    service.configure();
  });
  afterEach(() => ws.dispose());

  it("C54 mutations act on the entry and never on a link target", async () => {
    await mkdir(file("src"));
    await writeFile(file("src/a"), "a");
    await writeFile(file("b"), "b");
    await writeFile(join(ws.outside, "keep"), "keep");
    await symlink(ws.outside, file("out"));
    await symlink(ws.outside, file("src/nested-out"));

    expect(await service.create(ws.id, { path: "src/new", kind: "file" })).toEqual({
      path: "src/new",
      kind: "file",
    });
    await service.create(ws.id, { path: "dir", kind: "directory" });
    await expect(service.create(ws.id, { path: "b", kind: "file" })).rejects.toBeInstanceOf(FilesConflictError);
    await expect(service.create(ws.id, { path: "out/x", kind: "file" })).rejects.toBeInstanceOf(FilesForbiddenError);

    for (const path of ["a\\b", "src/", "src/.", "src/..", "a\0"]) {
      await expect(service.create(ws.id, { path, kind: "file" })).rejects.toBeInstanceOf(FilesValidationError);
    }
    await expect(service.rename(ws.id, { path: "b", name: "src" })).rejects.toBeInstanceOf(FilesConflictError);
    expect(await readFile(file("b"), "utf8")).toBe("b");
    expect(await service.rename(ws.id, { path: "src/a", name: "c" })).toEqual({ path: "src/c" });
    for (const name of ["", ".", "..", "a/b", "a\\b", "a\0"]) {
      await expect(service.rename(ws.id, { path: "b", name })).rejects.toBeInstanceOf(FilesValidationError);
    }
    await expect(service.rename(ws.id, { path: ".", name: "x" })).rejects.toBeInstanceOf(FilesValidationError);
    await expect(service.remove(ws.id, { path: "." })).rejects.toBeInstanceOf(FilesValidationError);
    await expect(service.remove(ws.id, { path: "b", extra: "x" })).rejects.toBeInstanceOf(FilesValidationError);

    await service.rename(ws.id, { path: "out", name: "out2" });
    expect((await lstat(file("out2"))).isSymbolicLink()).toBe(true);
    await service.remove(ws.id, { path: "out2" });
    await service.remove(ws.id, { path: "src" });
    expect((await readdir(ws.root)).sort()).toEqual(["b", "dir"]);
    expect(await readdir(ws.outside)).toEqual(["keep"]);
  });

  it("C51 operations stay in the folder that was proved: create rename delete", async () => {
    await mkdir(file("dir"));
    await writeFile(file("dir/a"), "inside");
    await writeFile(join(ws.outside, "a"), "outside");
    let swapped = false;
    const swap = async () => {
      if (swapped) return;
      swapped = true;
      await rename(file("dir"), file("moved"));
      await symlink(ws.outside, file("dir"));
    };
    service.configure({ afterOpen: swap });
    await service.create(ws.id, { path: "dir/new", kind: "file" });
    expect(await readdir(ws.outside)).toEqual(["a"]);

    for (const operation of [
      () => service.rename(ws.id, { path: "dir/a", name: "z" }),
      () => service.remove(ws.id, { path: "dir/a" }),
      () => service.create(ws.id, { path: "dir/x", kind: "file" }),
    ]) {
      service.configure({ openedPath: async () => null });
      // `dir` already points outside: refused before any work.
      await expect(operation()).rejects.toBeInstanceOf(FilesForbiddenError);
    }
    expect(await readFile(join(ws.outside, "a"), "utf8")).toBe("outside");
    expect(await readdir(ws.outside)).toEqual(["a"]);
  });
});
