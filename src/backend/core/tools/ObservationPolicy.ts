import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EventBus } from "../events/EventBus";
import type { MaybeContextualArg } from "@decaf-ts/core";
import {
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  type ToolPipelineContext,
  type ToolPostExecutionContext,
} from "./pipeline";

/**
 * @description How the policy treats one path named by an edit-family call
 * @summary `observe` requires a prior authoritative read of an existing file;
 * `create` requires the file to be absent (or freshly observed if it exists);
 * `optional` applies the observed rule only when the path already exists (move
 * destinations).
 * @typedef PatchTargetMode
 * @category Tools
 */
export type PatchTargetMode = "observe" | "create" | "optional";

/**
 * @description One path an edit-family call would touch
 * @interface ObservationTarget
 * @category Tools
 */
export interface ObservationTarget {
  path: string;
  mode: PatchTargetMode;
}

/**
 * @description Extracts the paths an `apply_patch`-style call mutates
 * @summary Lets the policy reason about multi-file patches without importing a
 * parser. Returning an empty array disables the guard for that call.
 * @typedef PatchTargetResolver
 * @category Tools
 */
export type PatchTargetResolver = (input: string) => ObservationTarget[];

/**
 * @description Recorded observation of one file for one owner
 * @interface ObservationRecord
 * @category Tools
 */
export interface ObservationRecord {
  /** Content hash of the file at observation time. */
  version: string;
  /** Wall-clock observation time in milliseconds. */
  observedAt: number;
}

/**
 * @description Structured reason an edit was refused
 * @interface ObservationFailure
 * @category Tools
 */
export interface ObservationFailure {
  ok: false;
  code: "FS_NOT_OBSERVED" | "FS_STALE_VERSION" | "FS_NOT_FOUND";
  path: string;
  message: string;
}

/**
 * @description Configuration for {@link ObservationPolicy}
 * @interface ObservationPolicyOptions
 * @property {string} workspaceRoot - confinement root used to resolve relative tool paths.
 * @property {Array} [readTools] - tools whose successful result records a fresh observation.
 * @property {Array} [editTools] - tools that require a prior observation and a fresh version.
 * @property {Array} [writeTools] - tools that overwrite content and refresh an observation after success.
 * @category Tools
 */
export interface ObservationPolicyOptions {
  // Confinement root used to resolve relative tool paths.
  workspaceRoot: string;
  // Tools whose successful result records a fresh observation.
  readTools?: readonly string[];
  // Tools that require a prior observation and a fresh version.
  editTools?: readonly string[];
  // Tools that overwrite content and refresh an observation after success.
  writeTools?: readonly string[];
  /** The multi-file patch tool name. */
  patchTool?: string;
  /** Path extractor for the patch tool. */
  patchTargetResolver?: PatchTargetResolver;
  /** Injectable clock for deterministic tests. */
  clock?: () => number;
}

const DEFAULT_OWNER = "__harness_default__";
const DEFAULT_READ_TOOLS = ["fs_read"];
const DEFAULT_EDIT_TOOLS = ["fs_edit", "str_replace"];
const DEFAULT_WRITE_TOOLS = ["fs_write"];
const DEFAULT_PATCH_TOOL = "apply_patch";

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

/**
 * @description Observed-state policy enforcing read-before-edit and staleness
 * @summary Keeps a workspace-scoped ledger of file content versions recorded on
 * successful reads. A later edit of an unread file is refused with
 * `FS_NOT_OBSERVED`; an edit of a file whose content changed since it was last
 * observed is refused with `FS_STALE_VERSION`. The guard runs on the
 * `tools/pre-execute` bail channel and the capture hook on the
 * `tools/post-execute` serial channel, so it can be wired ahead of the approval
 * guard.
 *
 * The ledger is workspace-scoped rather than per-session because the harness
 * `tools/post-execute` payload does not carry the owning session id; keying by
 * session would let a read fail to satisfy its own edit. Owner arguments are
 * accepted for API stability and future attribution but do not partition state.
 * @class ObservationPolicy
 * @category Tools
 * @example
 * ```typescript
 * const policy = new ObservationPolicy({ workspaceRoot: "/repo" });
 * policy.register(bus, context);
 * ```
 */
export class ObservationPolicy {
  private readonly ledger = new Map<string, ObservationRecord>();
  private readonly workspaceRoot: string;
  private readonly readTools: readonly string[];
  private readonly editTools: readonly string[];
  private readonly writeTools: readonly string[];
  private readonly patchTool: string;
  private readonly patchTargetResolver: PatchTargetResolver | undefined;
  private readonly clock: () => number;

  constructor(options: ObservationPolicyOptions) {
    this.workspaceRoot = resolve(options.workspaceRoot);
    this.readTools = options.readTools ?? DEFAULT_READ_TOOLS;
    this.editTools = options.editTools ?? DEFAULT_EDIT_TOOLS;
    this.writeTools = options.writeTools ?? DEFAULT_WRITE_TOOLS;
    this.patchTool = options.patchTool ?? DEFAULT_PATCH_TOOL;
    this.patchTargetResolver = options.patchTargetResolver;
    this.clock = options.clock ?? (() => Date.now());
  }

  /**
   * @description Hash file content into a stable version token
   * @param {string} content - the file content.
   * @returns {string} a SHA-256 hex digest.
   */
  static versionOf(content: string): string {
    return createHash("sha256").update(content, "utf8").digest("hex");
  }

  /**
   * @description Record an authoritative observation
   * @param {string} owner - accepted for API stability; state is workspace-scoped.
   * @param {string} absolutePath - the resolved absolute path.
   * @param {string} version - the observed content version.
   * @return {void}
   */
  record(owner: string, absolutePath: string, version: string): void {
    this.ledger.set(resolve(absolutePath), {
      version,
      observedAt: this.clock(),
    });
  }

  /**
   * @description Read the recorded version for a path, if any
   * @param {string} owner - accepted for API stability; state is workspace-scoped.
   * @param {string} absolutePath - the resolved path.
   * @returns {string | undefined} the recorded version.
   */
  observedVersion(owner: string, absolutePath: string): string | undefined {
    return this.ledger.get(resolve(absolutePath))?.version;
  }

  /**
   * @description Drop one observation
   * @param {string} owner - accepted for API stability; state is workspace-scoped.
   * @param {string} absolutePath - the resolved path.
   * @return {void}
   */
  forget(owner: string, absolutePath: string): void {
    this.ledger.delete(resolve(absolutePath));
  }

  /**
   * @description Drop every observation
   * @return {void}
   */
  clear(): void {
    this.ledger.clear();
  }

  private async versionOnDisk(
    absolutePath: string
  ): Promise<string | undefined> {
    try {
      const buffer = await readFile(absolutePath);
      return createHash("sha256").update(buffer).digest("hex");
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  }

  private async refresh(owner: string, absolutePath: string): Promise<void> {
    const version = await this.versionOnDisk(resolve(absolutePath));
    if (version === undefined) this.forget(owner, absolutePath);
    else this.record(owner, absolutePath, version);
  }

  /**
   * @description Observe a path after a successful read
   * @param {string} owner - the owner key.
   * @param {string} requestedPath - a path relative to the workspace root.
   * @returns {Promise<ObservationRecord | undefined>} the recorded observation.
   */
  async observe(
    owner: string,
    requestedPath: string
  ): Promise<ObservationRecord | undefined> {
    const absolute = resolve(this.workspaceRoot, requestedPath);
    await this.refresh(owner, absolute);
    return this.ledger.get(absolute);
  }

  /**
   * @description Evaluate an edit against the observed-state ledger
   * @param {string} owner - the owner key.
   * @param {ObservationTarget[]} targets - the paths to check.
   * @returns {Promise<ObservationFailure | { ok: true }>} the first refusal or success.
   */
  async evaluate(
    owner: string,
    targets: readonly ObservationTarget[]
  ): Promise<ObservationFailure | { ok: true }> {
    for (const target of targets) {
      if (!target.path) continue;
      const absolute = resolve(this.workspaceRoot, target.path);
      const current = await this.versionOnDisk(absolute);
      const record = this.ledger.get(absolute);
      if (target.mode === "create" && current === undefined) continue;
      if (target.mode === "optional" && current === undefined) continue;
      if (current === undefined) {
        return {
          ok: false,
          code: "FS_NOT_FOUND",
          path: target.path,
          message: `cannot edit "${target.path}": not found`,
        };
      }
      if (record === undefined) {
        return {
          ok: false,
          code: "FS_NOT_OBSERVED",
          path: target.path,
          message: `edit requires reading "${target.path}" first`,
        };
      }
      if (record.version !== current) {
        return {
          ok: false,
          code: "FS_STALE_VERSION",
          path: target.path,
          message: `cannot edit "${target.path}": file changed since it was read`,
        };
      }
    }
    return { ok: true };
  }

  /**
   * @description Evaluate targets for a session, defaulting the owner when absent
   * @param {string | undefined} sessionId - the calling session id.
   * @param {ObservationTarget[]} targets - the paths to check.
   * @returns {Promise<ObservationFailure | { ok: true }>} the verdict.
   */
  async check(
    sessionId: string | undefined,
    targets: readonly ObservationTarget[]
  ): Promise<ObservationFailure | { ok: true }> {
    return this.evaluate(sessionId ?? DEFAULT_OWNER, targets);
  }

  private targetsForCall(
    name: string,
    args: Record<string, any> | undefined
  ): ObservationTarget[] {
    if (name === this.patchTool) {
      const input = args?.input;
      if (typeof input !== "string" || !this.patchTargetResolver) return [];
      return this.patchTargetResolver(input);
    }
    if (!this.editTools.includes(name)) return [];
    const requested = args?.path;
    if (typeof requested !== "string" || requested.length === 0) return [];
    return [{ path: requested, mode: "observe" }];
  }

  /**
   * @description Pre-execute guard; refuses unread or stale edits
   * @param {ToolPipelineContext} payload - the pending tool call.
   * @returns {Promise<ToolPipelineContext | undefined>} a denial payload, or
   * `undefined` to let the call continue.
   */
  guard = async (
    payload: ToolPipelineContext
  ): Promise<ToolPipelineContext | undefined> => {
    const name = payload?.call?.name;
    if (typeof name !== "string") return undefined;
    const targets = this.targetsForCall(name, payload.call.args);
    if (targets.length === 0) return undefined;
    const owner = payload.sessionId ?? DEFAULT_OWNER;
    const verdict = await this.evaluate(owner, targets);
    if (verdict.ok) return undefined;
    return {
      ...payload,
      decision: {
        kind: "deny",
        code: verdict.code,
        reason: verdict.message,
      },
    };
  };

  /**
   * @description Post-execute capture; records reads and refreshes mutations
   * @param {ToolPostExecutionContext} payload - the completed call.
   * @returns {Promise<ToolPostExecutionContext>} the unchanged payload.
   */
  capture = async (
    payload: ToolPostExecutionContext
  ): Promise<ToolPostExecutionContext> => {
    if (payload?.result?.isError) return payload;
    const name = payload?.call?.name;
    if (typeof name !== "string") return payload;
    const owner = payload.sessionId ?? DEFAULT_OWNER;
    try {
      if (name === this.patchTool) {
        const files = payload.result.meta?.files;
        if (Array.isArray(files)) {
          for (const file of files) {
            if (typeof file?.path === "string") {
              await this.refresh(owner, file.path);
            }
            if (typeof file?.destination === "string") {
              await this.refresh(owner, file.destination);
            }
          }
        }
        return payload;
      }
      const tracked =
        this.readTools.includes(name) ||
        this.editTools.includes(name) ||
        this.writeTools.includes(name);
      if (!tracked) return payload;
      const metaPath = payload.result.meta?.path;
      const argPath = payload.call.args?.path;
      const absolute =
        typeof metaPath === "string"
          ? metaPath
          : typeof argPath === "string"
            ? resolve(this.workspaceRoot, argPath)
            : undefined;
      if (absolute) await this.refresh(owner, absolute);
    } catch {
      // Observation capture must never turn a successful tool call into a failure.
    }
    return payload;
  };

  /**
   * @description Register the guard and capture listeners on an event bus
   * @summary The guard is registered first so it runs ahead of the approval
   * guard on the `bail` channel.
   * @param {EventBus} bus - the harness event bus.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {function(): void} an idempotent disposer for both listeners.
   */
  register(
    bus: EventBus,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const disposeGuard = bus.register(
      TOOL_PRE_EXECUTE_EVENT,
      "bail",
      this.guard,
      ...args
    );
    const disposeCapture = bus.register(
      TOOL_POST_EXECUTE_EVENT,
      "serial",
      this.capture,
      ...args
    );
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      disposeCapture();
      disposeGuard();
    };
  }
}
