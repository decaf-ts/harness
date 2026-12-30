import "reflect-metadata";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileSystemService } from "../../../../src/backend/core/tools/FileSystemService";
import { describe, it, expect, afterAll, vi } from "vitest";

/** The mode each temporary file had before `write` set its final one. */
const mockModesBeforeChmod: number[] = [];

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    chmod: async (path: string, mode: number) => {
      mockModesBeforeChmod.push((await actual.stat(path)).mode & 0o777);
      return actual.chmod(path, mode);
    },
  };
});

describe("FileSystemService temporary file", () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-temp-mode-"));

  afterAll(() => rmSync(workspaceRoot, { recursive: true, force: true }));

  it("is never more readable than the 0600 file it replaces", async () => {
    const file = join(workspaceRoot, "secret.txt");
    writeFileSync(file, "old");
    chmodSync(file, 0o600);

    await new FileSystemService({ workspaceRoot }).write("secret.txt", "new");

    expect(mockModesBeforeChmod).toEqual([0o600]);
  });
});
