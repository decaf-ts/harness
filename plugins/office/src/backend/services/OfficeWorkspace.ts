/**
 * @module harness-office/backend/services/OfficeWorkspace
 * @summary Bounded, containment-checked workspace reads for the office tools.
 * @description The office engine never resolves a workspace path. The tool
 * reads the source here, after a lexical and real-path containment check, and
 * hands only bounded bytes to the sandbox. A symlink that escapes the workspace
 * fails as a structured {@link OfficeSandboxError}.
 */
import { isAbsolute, relative, resolve, sep } from "node:path";
import { promises as fs } from "node:fs";
import type { OfficeImageInputExtension, OfficeSource } from "../../shared/contracts";
import {
  OfficeInputTooLargeError,
  OfficeSandboxError,
  OfficeValidationError,
} from "../../shared/errors";
import { extensionOf } from "../../shared/formats";

function isContained(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function toRelative(root: string, target: string): string {
  return relative(root, target).split(sep).join("/");
}

/**
 * @description Resolve a caller-supplied path inside one workspace root.
 * @param {string} root - workspace containment root.
 * @param {string} input - absolute or workspace-relative path.
 * @returns {Promise<string>} the canonical, contained absolute path.
 * @throws {OfficeSandboxError} when the path escapes the workspace.
 * @throws {OfficeValidationError} when the path is empty.
 * @function resolveWorkspacePath
 */
async function resolveWorkspacePath(
  root: string,
  input: string
): Promise<string> {
  if (typeof input !== "string" || input.trim() === "") {
    throw new OfficeValidationError("an office input path is required");
  }
  const absolute = isAbsolute(input) ? resolve(input) : resolve(root, input);
  if (!isContained(root, absolute)) {
    throw new OfficeSandboxError(
      `refusing to read "${input}": the path is outside the workspace`,
      "sandbox-denied"
    );
  }
  let canonicalRoot: string;
  try {
    canonicalRoot = await fs.realpath(root);
  } catch {
    canonicalRoot = root;
  }
  let canonical: string;
  try {
    canonical = await fs.realpath(absolute);
  } catch {
    throw new OfficeValidationError(`cannot read "${input}": not found`);
  }
  if (!isContained(canonicalRoot, canonical)) {
    throw new OfficeSandboxError(
      `refusing to read "${input}": the resolved path escapes the workspace`,
      "sandbox-denied"
    );
  }
  return canonical;
}

/**
 * @description Bounded workspace reader for the office tools.
 * @class OfficeWorkspace
 */
export class OfficeWorkspace {
  private readonly root: string;
  private canonicalRoot?: Promise<string>;

  /**
   * @param {string} root - workspace containment root.
   */
  constructor(root: string) {
    if (typeof root !== "string" || root.trim() === "") {
      throw new OfficeValidationError("the office workspace root is required");
    }
    this.root = resolve(root);
  }

  /**
   * @description Read one bounded source file.
   * @param {string} input - absolute or workspace-relative path.
   * @param {number} maxBytes - maximum accepted source bytes.
   * @param {AbortSignal} [signal] - caller cancellation.
   * @returns {Promise<OfficeSource>} canonical path, relative path, extension and bytes.
   * @throws {OfficeValidationError} when the path is not a regular file.
   * @throws {OfficeInputTooLargeError} when the source exceeds `maxBytes`.
   * @throws {OfficeSandboxError} when the path escapes the workspace.
   * @throws {OfficeCancelledError} when `signal` aborts.
   */
  async read(
    input: string,
    maxBytes: number,
    signal?: AbortSignal
  ): Promise<OfficeSource> {
    signal?.throwIfAborted();
    const canonical = await resolveWorkspacePath(this.root, input);
    const info = await fs.stat(canonical);
    if (!info.isFile()) {
      throw new OfficeValidationError(
        `cannot read "${input}": not a regular file`
      );
    }
    if (info.size > maxBytes) {
      throw new OfficeInputTooLargeError(
        `cannot read "${input}": the source is ${info.size} bytes, above the ${maxBytes}-byte limit`
      );
    }
    const bytes = new Uint8Array(
      await fs.readFile(canonical, { signal })
    );
    if (bytes.byteLength > maxBytes) {
      throw new OfficeInputTooLargeError(
        `cannot read "${input}": the source is ${bytes.byteLength} bytes, above the ${maxBytes}-byte limit`
      );
    }
    if (bytes.byteLength === 0) {
      throw new OfficeValidationError(
        `cannot read "${input}": the source is empty`
      );
    }
    const extension = extensionOf(canonical);
    const canonicalRoot = await this.canonical();
    return {
      path: canonical,
      relative: toRelative(canonicalRoot, canonical),
      extension: extension as OfficeImageInputExtension,
      bytes,
    };
  }

  private canonical(): Promise<string> {
    if (!this.canonicalRoot) {
      this.canonicalRoot = fs.realpath(this.root).catch(() => this.root);
    }
    return this.canonicalRoot;
  }
}
