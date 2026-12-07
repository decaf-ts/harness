import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { DeliverableError } from "./errors";

/**
 * Absolute and workspace-relative coordinates for a referenced path.
 *
 * @interface ResolvedDeliverablePath
 * @category Deliverables
 */
export interface ResolvedDeliverablePath {
  absolutePath: string;
  relativePath: string;
}

function toPosix(path: string): string {
  return sep === "/" ? path : path.split(sep).join("/");
}

function assertWithin(
  root: string,
  target: string,
  input: string
): void {
  const rel = relative(root, target);
  if (
    rel === ".." ||
    rel.startsWith(`..${sep}`) ||
    isAbsolute(rel)
  ) {
    throw new DeliverableError(
      `Deliverable path "${input}" escapes the workspace root`,
      "DELIVERABLE_OUTSIDE_WORKSPACE"
    );
  }
}

/**
 * @description Resolve a delivered path against a workspace root
 * @summary Rejects empty input, `..` traversal, and symlink escapes by
 * re-checking the realpath of both the root and the target. A missing file is
 * not itself an error here: the caller (for example `present`) decides whether
 * absence is a {@link DeliverableMissingReferenceError}. When the target is
 * missing, the non-real absolute path is returned so the caller can snapshot it
 * and report the structured missing-reference error.
 * @param {string} workspaceRoot - the containment root.
 * @param {string} input - the caller-supplied path, absolute or relative.
 * @returns {Promise<ResolvedDeliverablePath>} the resolved coordinates.
 * @throws {DeliverableError} when the path is empty, escapes the root, or the
 * root cannot be resolved.
 * @function resolveDeliverablePath
 * @category Deliverables
 */
export async function resolveDeliverablePath(
  workspaceRoot: string,
  input: string
): Promise<ResolvedDeliverablePath> {
  if (typeof input !== "string" || input.trim().length === 0) {
    throw new DeliverableError(
      "A deliverable path is required",
      "DELIVERABLE_INVALID_ARGUMENT"
    );
  }
  const root = resolve(workspaceRoot);
  const requested = resolve(root, input.trim());
  assertWithin(root, requested, input);

  let absolutePath = requested;
  let realRoot: string;
  try {
    realRoot = await realpath(root);
  } catch {
    throw new DeliverableError(
      `Workspace root "${workspaceRoot}" cannot be resolved`,
      "DELIVERABLE_INVALID_ARGUMENT"
    );
  }

  try {
    absolutePath = await realpath(requested);
    assertWithin(realRoot, absolutePath, input);
  } catch (error) {
    if (error instanceof DeliverableError) throw error;
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT" && code !== "ENOTDIR") {
      throw new DeliverableError(
        `Deliverable path "${input}" cannot be resolved: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "DELIVERABLE_INVALID_ARGUMENT"
      );
    }
    // The file is missing; keep the non-real path so the caller can snapshot it
    // and raise the structured missing-reference error.
  }

  return {
    absolutePath,
    relativePath: toPosix(relative(root, absolutePath)),
  };
}
