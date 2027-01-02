import { createHash, randomBytes } from "node:crypto";
import { createReadStream, constants as fsConstants } from "node:fs";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readdir,
  readlink,
  rm,
  stat,
  symlink,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isSameOrInside } from "../workspace/paths";
import { HarnessHomeError } from "./errors";
import { errorMessage, statKind } from "./context";
import type { CopyRun, HarnessHomeOptions, TreeEntry } from "./interfaces";

function skipSpecial(run: CopyRun, path: string): void {
  if (run.warnedSpecial) return;
  run.warnedSpecial = true;
  run.options?.warn?.(
    `Skipping special entry "${path}" (socket, FIFO or device); it has no content to copy`
  );
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

/** Link target after the move: links into the source point into the target. */
function rewrittenLink(
  sourceRoot: string,
  targetRoot: string,
  linkPath: string,
  link: string
): string {
  const resolved = resolve(dirname(linkPath), link);
  if (!isAbsolute(link) || !isSameOrInside(sourceRoot, resolved)) return link;
  const rel = relative(sourceRoot, resolved);
  return rel ? join(targetRoot, rel) : targetRoot;
}

/** Ordered manifest of a folder tree: every entry, with the attributes the copy must keep. */
async function manifest(run: CopyRun, root: string): Promise<TreeEntry[]> {
  const entries: TreeEntry[] = [];
  const walk = async (folder: string, relativePath: string): Promise<void> => {
    const names = (await readdir(folder)).sort();
    for (const name of names) {
      const path = join(folder, name);
      const rel = relativePath ? join(relativePath, name) : name;
      const info = await lstat(path);
      const mode = info.mode & 0o7777;
      if (info.isSymbolicLink()) {
        entries.push({ path: rel, type: "symlink", mode, link: await readlink(path) });
      } else if (info.isDirectory()) {
        entries.push({ path: rel, type: "directory", mode });
        await walk(path, rel);
      } else if (info.isFile()) {
        entries.push({
          path: rel,
          type: "file",
          mode,
          size: info.size,
          sha256: await sha256Of(path),
        });
      } else {
        skipSpecial(run, path);
      }
    }
  };
  await walk(root, "");
  return entries;
}

/** Manifest of the source as the copy must look at the target. */
function expectedManifest(
  entries: TreeEntry[],
  run: CopyRun
): TreeEntry[] {
  return entries.map((entry) =>
    entry.type === "symlink" && entry.link !== undefined
      ? {
          ...entry,
          link: rewrittenLink(
            run.sourceRoot,
            run.targetRoot,
            join(run.sourceRoot, entry.path),
            entry.link
          ),
        }
      : entry
  );
}

async function copyTree(
  run: CopyRun,
  source: string,
  destination: string,
  relativePath: string
): Promise<void> {
  const names = (await readdir(source)).sort();
  for (const name of names) {
    const from = join(source, name);
    const to = join(destination, name);
    const rel = relativePath ? join(relativePath, name) : name;
    const info = await lstat(from);
    run.options?.onProgress?.(rel);
    if (info.isSymbolicLink()) {
      const link = await readlink(from);
      await symlink(
        rewrittenLink(run.sourceRoot, run.targetRoot, from, link),
        to
      );
    } else if (info.isDirectory()) {
      await mkdir(to, { mode: 0o700 });
      await copyTree(run, from, to, rel);
      await chmod(to, info.mode & 0o7777);
    } else if (info.isFile()) {
      await copyFile(from, to, fsConstants.COPYFILE_EXCL);
      await chmod(to, info.mode & 0o7777);
    } else {
      skipSpecial(run, from);
    }
  }
}

function sameManifest(left: TreeEntry[], right: TreeEntry[]): string | undefined {
  const size = Math.max(left.length, right.length);
  for (let index = 0; index < size; index += 1) {
    const a = left[index];
    const b = right[index];
    if (!a || !b || JSON.stringify(a) !== JSON.stringify(b)) {
      return a?.path ?? b?.path ?? `${index}`;
    }
  }
  return undefined;
}

export function stagingPathFor(target: string): string {
  return join(
    dirname(target),
    `.${basename(target)}.harness-copy-${process.pid}-${randomBytes(4).toString("hex")}`
  );
}

export function isRecordedStaging(staging: string, target: string): boolean {
  const folder = resolve(staging);
  return (
    dirname(folder) === dirname(resolve(target)) &&
    basename(folder).startsWith(`.${basename(resolve(target))}.harness-copy-`)
  );
}
/** Copy the source (or an empty folder when the source is missing) into the staging path and verify it. */
export async function copyIntoStaging(
  sourcePath: string,
  targetPath: string,
  staging: string,
  options?: HarnessHomeOptions
): Promise<void> {
  const run: CopyRun = {
    sourceRoot: sourcePath,
    targetRoot: targetPath,
    options,
    warnedSpecial: false,
  };
  const sourceKind = await statKind(sourcePath);
  if (sourceKind === "other" || sourceKind === "dangling") {
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      sourceKind === "dangling"
        ? `The folder in use "${sourcePath}" is a dangling symbolic link`
        : `The folder in use "${sourcePath}" is not a folder`
    );
  }
  if (sourceKind === "error") {
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `Could not read "${sourcePath}"`
    );
  }
  await mkdir(dirname(targetPath), { recursive: true, mode: 0o700 });
  await mkdir(staging, { mode: 0o700 });
  try {
    let sourceMode = 0o700;
    if (sourceKind === "directory") {
      sourceMode = (await stat(sourcePath)).mode & 0o7777;
      await copyTree(run, sourcePath, staging, "");
    }
    await chmod(staging, sourceMode);
    const sourceEntries =
      sourceKind === "directory" ? await manifest(run, sourcePath) : [];
    const copyEntries = await manifest(run, staging);
    const mismatch = sameManifest(
      expectedManifest(sourceEntries, run),
      copyEntries
    );
    if (mismatch !== undefined) {
      throw new HarnessHomeError(
        "HARNESS_HOME_COPY_FAILED",
        `The copy of "${sourcePath}" did not match at "${mismatch}"`
      );
    }
    await options?.beforeCommit?.();
  } catch (error: unknown) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    if (error instanceof HarnessHomeError) throw error;
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `Could not copy "${sourcePath}" to "${targetPath}": ${errorMessage(error)}`
    );
  }
}
