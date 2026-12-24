import "reflect-metadata";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { indexWorkspace } from "../../../../plugins/files/src/files";
import { FilesSearchError } from "../../../../plugins/files/src/errors";
import { removeDir, tempDir } from "../../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const BASE_OPTIONS = {
  maxFiles: 5000,
  ignoreDirs: [] as string[],
  ignoreFiles: [] as Array<string | { kind: "exact" | "regex"; pattern: string; caseSensitive: boolean }>,
};

async function seedWorkspace(root: string): Promise<void> {
  await mkdir(join(root, "src", "nested"), { recursive: true });
  await mkdir(join(root, "assets"), { recursive: true });
  await writeFile(join(root, "README.md"), "root readme");
  await writeFile(join(root, "Thumbs.db"), "ignored");
  await writeFile(join(root, "notes.txt"), "notes");
  await writeFile(join(root, "src", "index.ts"), "export {}");
  await writeFile(join(root, "src", "nested", "deep.ts"), "export {}");
  await writeFile(join(root, "assets", "logo.svg"), "<svg />");
}

function relatives(files: ReadonlyArray<{ relative: string }>): string[] {
  return files.map((file) => file.relative);
}

describe("files plugin bounded workspace walk", () => {
  let root = "";

  beforeEach(async () => {
    root = await tempDir("harness-files-walk-");
    await seedWorkspace(root);
  });

  afterEach(async () => {
    await removeDir(root);
  });

  it("indexes directories and files in stable relative-path order", async () => {
    const index = await indexWorkspace(root, BASE_OPTIONS);

    expect(index.truncated).toBe(false);
    expect(relatives(index.files)).toEqual([
      "README.md",
      "Thumbs.db",
      "assets",
      "assets/logo.svg",
      "notes.txt",
      "src",
      "src/index.ts",
      "src/nested",
      "src/nested/deep.ts",
    ]);
    const kinds = new Map(index.files.map((entry) => [entry.relative, entry.kind]));
    expect(kinds.get("assets")).toBe("dir");
    expect(kinds.get("src/index.ts")).toBe("file");
    expect(index.files.find((entry) => entry.relative === "src/index.ts")?.path).toBe(
      join(root, "src", "index.ts")
    );
  });

  it("reports truncation at the maxIndexedFiles cap", async () => {
    const truncated = await indexWorkspace(root, {
      ...BASE_OPTIONS,
      maxFiles: 2,
    });

    expect(truncated.files).toHaveLength(2);
    expect(truncated.truncated).toBe(true);

    const complete = await indexWorkspace(root, {
      ...BASE_OPTIONS,
      maxFiles: 100,
    });
    expect(complete.truncated).toBe(false);
    expect(complete.files).toHaveLength(9);
  });

  it("skips ignored directories by basename at any depth", async () => {
    await mkdir(join(root, "src", "node_modules", "pkg"), { recursive: true });
    await writeFile(
      join(root, "src", "node_modules", "pkg", "index.js"),
      "module.exports = {}"
    );

    const index = await indexWorkspace(root, {
      ...BASE_OPTIONS,
      ignoreDirs: ["node_modules"],
    });

    expect(relatives(index.files)).not.toContain("src/node_modules");
    expect(relatives(index.files)).not.toContain(
      "src/node_modules/pkg/index.js"
    );
    expect(relatives(index.files)).toContain("src/index.ts");
  });

  it("applies exact filters case-insensitively and honours case-sensitive rules", async () => {
    await writeFile(join(root, "SECRET.TXT"), "hidden");

    const insensitive = await indexWorkspace(root, {
      ...BASE_OPTIONS,
      ignoreFiles: ["secret.txt"],
    });
    expect(relatives(insensitive.files)).not.toContain("SECRET.TXT");

    const sensitive = await indexWorkspace(root, {
      ...BASE_OPTIONS,
      ignoreFiles: [
        { kind: "exact", pattern: "secret.txt", caseSensitive: true },
      ],
    });
    expect(relatives(sensitive.files)).toContain("SECRET.TXT");
  });

  it("applies regex filters to file basenames", async () => {
    await writeFile(join(root, "test-one.spec.ts"), "spec");
    await writeFile(join(root, "keep.ts"), "keep");

    const index = await indexWorkspace(root, {
      ...BASE_OPTIONS,
      ignoreFiles: [
        { kind: "regex", pattern: "^(test-.*\\.spec\\.ts)$", caseSensitive: false },
      ],
    });

    expect(relatives(index.files)).not.toContain("test-one.spec.ts");
    expect(relatives(index.files)).toContain("keep.ts");
  });

  it("indexes a directory symlink but does not descend outside the root", async () => {
    const outside = await tempDir("harness-files-outside-");
    try {
      await writeFile(join(outside, "outside.txt"), "outside");
      await symlink(outside, join(root, "escape"), "dir");

      const index = await indexWorkspace(root, BASE_OPTIONS);
      const escape = index.files.find((entry) => entry.relative === "escape");

      expect(escape?.kind).toBe("dir");
      expect(relatives(index.files)).not.toContain("escape/outside.txt");
      expect(
        index.files.some((entry) => entry.relative.includes("outside.txt"))
      ).toBe(false);
    } finally {
      await removeDir(outside);
    }
  });

  it("indexes a file symlink but not a broken one twice", async () => {
    await symlink(join(root, "notes.txt"), join(root, "notes-link.txt"), "file");
    await symlink(join(root, "missing.txt"), join(root, "broken.txt"), "file");

    const index = await indexWorkspace(root, BASE_OPTIONS);

    expect(index.files.find((entry) => entry.relative === "notes-link.txt")?.kind).toBe(
      "file"
    );
    expect(index.files.some((entry) => entry.relative === "broken.txt")).toBe(false);
  });

  it("rejects an already-aborted walk", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      indexWorkspace(root, BASE_OPTIONS, controller.signal)
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("walks through a custom directory opener so an abort can interrupt an open", async () => {
    const controller = new AbortController();
    let opened = 0;

    await expect(
      indexWorkspace(
        root,
        BASE_OPTIONS,
        controller.signal,
        async () => {
          opened += 1;
          controller.abort();
          throw Object.assign(new Error("aborted"), { name: "AbortError" });
        }
      )
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(opened).toBe(1);
  });

  it("throws FilesSearchError when the root cannot be listed", async () => {
    const missing = join(root, "does-not-exist");

    await expect(indexWorkspace(missing, BASE_OPTIONS)).rejects.toBeInstanceOf(
      FilesSearchError
    );
  });
});
