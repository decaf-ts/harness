import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import type { ModlensImage } from "../../shared/contracts.js";

const EXT_BY_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/heif": ".heif",
};

function extensionFor(image: ModlensImage): string {
  return EXT_BY_MIME[image.mimeType] ?? extname(image.source) ?? ".img";
}

async function removeWorkdir(workdir: string): Promise<void> {
  try {
    await rm(workdir, {
      recursive: true,
      force: true,
      maxRetries: 1,
      retryDelay: 500,
    });
  } catch {
    void 0;
  }
}

/**
 * @description Run an agent CLI against a throwaway copy of the image
 * @summary Creates a fresh temporary directory, writes the image bytes as a
 * real 0600 file (never a hardlink to the source), runs the callback with the
 * file path and workdir, and always removes the directory afterwards. This
 * keeps agent CLIs scoped to the image and nothing else in the workspace.
 * @param {ModlensImage} image - image to isolate.
 * @param {Function} run - callback that runs the agent.
 * @returns {Promise<T>} the callback result.
 * @function withIsolatedImage
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { withIsolatedImage } from "@decaf-ts/harness-modlens";
 *
 * const output = await withIsolatedImage(image, async (path, cwd) =>
 *   runCli(path, cwd)
 * );
 * ```
 */
export async function withIsolatedImage<T>(
  image: ModlensImage,
  run: (imagePath: string, workdir: string) => Promise<T>
): Promise<T> {
  const workdir = await mkdtemp(join(tmpdir(), "decaf-modlens-work-"));
  try {
    const imagePath = join(workdir, `image${extensionFor(image)}`);
    await writeFile(imagePath, image.bytes, { mode: 0o600 });
    await chmod(imagePath, 0o600);
    return await run(imagePath, workdir);
  } finally {
    await removeWorkdir(workdir);
  }
}
