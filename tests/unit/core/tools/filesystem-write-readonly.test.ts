import "reflect-metadata";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FileSystemService } from "../../../../src/backend/core/tools/FileSystemService";
import { removeDir, tempDir } from "./support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("FileSystemService write on a read-only file", () => {
  let root: string;
  let service: FileSystemService;

  beforeEach(async () => {
    root = await tempDir("harness-write-readonly-");
    await mkdir(root, { recursive: true });
    service = new FileSystemService({ workspaceRoot: root });
  });

  afterEach(async () => {
    await chmod(join(root, "readonly.txt"), 0o644).catch(() => undefined);
    await removeDir(root);
  });

  it("refuses a 0444 file and leaves its content unchanged", async () => {
    const file = join(root, "readonly.txt");
    await writeFile(file, "old", "utf8");
    await chmod(file, 0o444);

    await expect(service.write("readonly.txt", "new")).rejects.toMatchObject({
      fsCode: "FS_PERMISSION_DENIED",
      code: 403,
    });
    expect(await readFile(file, "utf8")).toBe("old");
  });

  it("still writes a writable file", async () => {
    const file = join(root, "readonly.txt");
    await writeFile(file, "old", "utf8");
    await chmod(file, 0o644);

    await service.write("readonly.txt", "new");
    expect(await readFile(file, "utf8")).toBe("new");
  });
});
