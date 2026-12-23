import { closeSync, openSync, readSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";

/** Most that is read of the project instructions, over all their files. */
export const CLAUDE_MD_MAX_BYTES = 64 * 1024;

/** The real path of a file, when it is inside the folder. */
function inside(folder: string, file: string): string | undefined {
  try {
    const real = realpathSync(file);
    const path = relative(realpathSync(folder), real);
    return path && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)
      ? real
      : undefined;
  } catch {
    return undefined;
  }
}

/** At most `max` bytes of a file; `undefined` when it cannot be read. */
function head(file: string, max: number): string | undefined {
  let descriptor: number | undefined;
  try {
    descriptor = openSync(file, "r");
    const buffer = Buffer.alloc(max);
    let size = 0;
    let read = 0;
    do {
      read = readSync(descriptor, buffer, size, max - size, size);
      size += read;
    } while (read > 0 && size < max);
    return buffer.subarray(0, size).toString("utf8");
  } catch {
    return undefined;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

/**
 * @description The instructions a workspace gives, read by the harness
 * @summary For an isolated `claude`, which loads no settings source and so no `CLAUDE.md`: loading
 * the project source would also load its permission rules and hooks. Reads `CLAUDE.md` and
 * `.claude/CLAUDE.md`, up to {@link CLAUDE_MD_MAX_BYTES} in all, and only what resolves inside the
 * workspace, so a link cannot bring a file from outside it.
 * @param {string} cwd - folder of the workspace.
 * @return {string | undefined} the text under its heading, `undefined` when there is none.
 * @function readProjectInstructions
 * @category Providers
 */
export function readProjectInstructions(cwd: string): string | undefined {
  const parts: string[] = [];
  const read = new Set<string>();
  let left = CLAUDE_MD_MAX_BYTES;
  for (const file of [join(cwd, "CLAUDE.md"), join(cwd, ".claude", "CLAUDE.md")]) {
    const real = inside(cwd, file);
    if (!real || read.has(real) || left <= 0) continue;
    read.add(real);
    const text = head(real, left)?.trim();
    if (!text) continue;
    parts.push(text);
    left -= Buffer.byteLength(text);
  }
  return parts.length
    ? ["## Workspace project instructions (CLAUDE.md)", ...parts].join("\n\n")
    : undefined;
}
