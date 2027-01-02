import type { LockOwner } from "../persistence/lockOwner";
import type { HarnessHomeEnvOptions } from "./locations";
import type { HarnessHomeReason } from "../../../shared/home";

/** Error the record carries when a copy or a start step failed. */
export interface HarnessHomeLastError {
  /** Reason code the screen turns into its text. */
  readonly code: HarnessHomeReason;
  /** Folder or file the reason names. */
  readonly path?: string;
  readonly at: number;
}

/** Roots the choice was checked against, stored with it for the start. */
export interface HarnessHomeChecks {
  readonly allowedRoots: readonly string[];
  readonly workspaces: readonly string[];
  readonly serverRoot: string;
  readonly persistenceRoot: string;
}

/** Stored choice, kept outside the folder itself in the OS config folder. */
export interface HarnessHomeConfig {
  readonly version: number;
  /** Chosen folder (next to use, or the folder in use once active). */
  readonly home?: string;
  /** Folder last activated after a verified copy. */
  readonly active?: string;
  /** Staging folder of a copy in flight; removed by the next start. */
  readonly staging?: string;
  /** Earlier folders of this record, kept as safety copies. */
  readonly history?: readonly string[];
  /** Roots the current choice was checked against. */
  readonly checks?: HarnessHomeChecks;
  /** Reason of the last failed start step, when there was one. */
  readonly lastError?: HarnessHomeLastError;
}

/** Test seams and environment overrides of the owner. */
export interface HarnessHomeOptions extends HarnessHomeEnvOptions {
  /** Allowed root folders (defaults to the workspace registry's or cwd/home/tmp). */
  readonly allowedRoots?: readonly string[];
  /** Registered workspace roots (defaults to the workspace registry's list). */
  readonly workspaces?: readonly string[];
  /** Root folder of the server (defaults to the runtime context or cwd). */
  readonly serverRoot?: string;
  /** Persistence root folder (defaults to the runtime context or `./.harness/data`). */
  readonly persistenceRoot?: string;
  /** Bounded wait for the record lock, in ms (defaults to {@link HARNESS_HOME_LOCK_WAIT_MS}). */
  readonly lockWaitMs?: number;
  /** Called right before the staging folder is renamed into place (tests). */
  readonly beforeCommit?: () => void | Promise<void>;
  /** Called after the switch and before the final record write (tests). */
  readonly afterSwitch?: () => void | Promise<void>;
  /** Called after each copied entry (tests and diagnostics). */
  readonly onProgress?: (entry: string) => void;
  /** Warning sink (defaults to a no-op). */
  readonly warn?: (message: string) => void;
  /**
   * Whether to ask `harness-workspace-registry` for allowed roots and
   * workspaces. The start skips it: the service graph is not booted yet and
   * resolving it would boot an adapter before persistence. A choice stores its
   * checks, and the start reuses them.
   */
  readonly useRegistry?: boolean;
}

export interface RegistryLike {
  list(...args: unknown[]): Promise<Array<{ path?: string }>>;
  allowedRootPaths?(): Promise<string[]>;
}

/** Context the booted server gives the owner for choices made at runtime. */
export interface HarnessHomeRuntimeContext {
  readonly serverRoot?: string;
  readonly persistenceRoot?: string;
}

/** One running server using a folder of the harness home. */
export interface HarnessHomeLease {
  readonly home: string;
  release(): Promise<void>;
}

export interface LeaseEntry {
  readonly home: string;
  readonly owner: LockOwner;
}

/** Normalized context of one validation. */
export interface HarnessHomeValidationContext extends HarnessHomeChecks {
  readonly active: string;
  readonly defaultHome: string;
  readonly configDir: string;
  readonly history: readonly string[];
}

export interface ActiveFolderChecks {
  readonly file: string;
  readonly defaultCanonical: string;
  readonly history: readonly string[];
  readonly context: HarnessHomeValidationContext;
}

export interface RecordLayout {
  readonly defaultCanonical: string;
  readonly configDirCanonical: string;
  readonly active: string;
  readonly desired: string;
  readonly history: string[];
  readonly checks: HarnessHomeChecks;
}

export interface TreeEntry {
  readonly path: string;
  readonly type: "file" | "directory" | "symlink";
  readonly mode: number;
  readonly size?: number;
  readonly sha256?: string;
  readonly link?: string;
}

export interface CopyRun {
  readonly sourceRoot: string;
  readonly targetRoot: string;
  readonly options?: HarnessHomeOptions;
  warnedSpecial: boolean;
}
