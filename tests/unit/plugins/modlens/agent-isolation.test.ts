import { readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { withIsolatedImage } from "../../../../plugins/modlens/src/providers/agent-isolation";
import type { ModlensImage } from "../../../../plugins/modlens/src/contracts";
import {
  removeDir,
  tempDir,
} from "../../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]);

function image(bytes: Buffer, source: string, mimeType: string): ModlensImage {
  return { bytes, source, mimeType, kind: "local" };
}

describe("modlens agent isolation workdir", () => {
  let root = "";

  beforeEach(async () => {
    root = await tempDir("harness-modlens-isolation-");
  });

  afterEach(async () => {
    await removeDir(root);
  });

  it("writes a private, regular-file copy instead of a hardlink", async () => {
    const sourcePath = join(root, "source.png");
    await writeFile(sourcePath, PNG, { mode: 0o644 });
    const sourceStat = await stat(sourcePath);

    let observedPath = "";
    let observedWorkdir = "";
    let observedBytes = Buffer.alloc(0);
    let observedMode = 0;
    let observedIsFile = false;

    await withIsolatedImage(
      image(PNG, sourcePath, "image/png"),
      async (imagePath, workdir) => {
        observedPath = imagePath;
        observedWorkdir = workdir;
        const info = await stat(imagePath);
        observedMode = info.mode & 0o777;
        observedIsFile = info.isFile();
        observedBytes = await readFile(imagePath);
        expect(info.ino).not.toBe(sourceStat.ino);
        expect(info.nlink).toBe(1);
        expect(dirname(imagePath)).toBe(workdir);
        expect(imagePath.endsWith(".png")).toBe(true);
      }
    );

    expect(observedIsFile).toBe(true);
    expect(observedMode).toBe(0o600);
    expect(observedBytes.equals(PNG)).toBe(true);
    expect(observedPath.startsWith(observedWorkdir)).toBe(true);
  });

  it("maps each MIME type to its file extension", async () => {
    const cases: Array<[string, string]> = [
      ["image/png", ".png"],
      ["image/jpeg", ".jpg"],
      ["image/gif", ".gif"],
      ["image/webp", ".webp"],
      ["image/heic", ".heic"],
      ["image/heif", ".heif"],
    ];

    for (const [mimeType, extension] of cases) {
      await withIsolatedImage(
        image(PNG, join(root, "source.bin"), mimeType),
        async (imagePath) => {
          expect(imagePath.endsWith(extension)).toBe(true);
        }
      );
    }
  });

  it("falls back to the source extension for an unknown MIME type", async () => {
    await withIsolatedImage(
      image(PNG, join(root, "weird.tiff"), "image/tiff"),
      async (imagePath) => {
        expect(imagePath.endsWith(".tiff")).toBe(true);
      }
    );
  });

  it("removes the throwaway directory after the callback and on failure", async () => {
    let workdir = "";
    await withIsolatedImage(image(PNG, "source.png", "image/png"), async (_path, dir) => {
      workdir = dir;
      await expect(stat(dir)).resolves.toBeDefined();
    });
    await expect(stat(workdir)).rejects.toThrow();

    let failedWorkdir = "";
    await expect(
      withIsolatedImage(image(PNG, "source.png", "image/png"), async (_path, dir) => {
        failedWorkdir = dir;
        throw new Error("provider exploded");
      })
    ).rejects.toThrow("provider exploded");
    await expect(stat(failedWorkdir)).rejects.toThrow();
  });
});
