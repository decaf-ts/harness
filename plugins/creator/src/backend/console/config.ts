import { LoggedEnvironment } from "@decaf-ts/logging";

/**
 * @description Configuration for the creator console pipeline.
 * @summary Groups the enable flag, sandbox locations, and the file/snapshot
 * limits that bound hashing, copying, and secret scanning.
 * @interface CreatorConsoleSettings
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorConsoleSettings {
  /** Whether the console mounts; also overridable via `CREATOR__CONSOLE__ENABLED`. */
  enabled: boolean;
  /** Sandbox root directory; an empty string falls back to the OS temp dir. */
  sandboxRoot: string;
  /** Comma-separated (or array) allowlist of local source roots. */
  sourceRoots: string;
  /** Maximum number of files hashed from a tree. */
  maxFiles: number;
  /** Maximum bytes per file before hashing degrades to `unhashed:<size>`. */
  maxFileBytes: number;
  /** Maximum total bytes copied into a snapshot or backup. */
  maxSnapshotBytes: number;
}

/**
 * @description Shape of the accumulated creator environment group.
 * @interface CreatorEnvironmentShape
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorEnvironmentShape {
  /** Nested `creator` group holding the console settings. */
  creator: {
    /** Console settings resolved from the environment. */
    console: CreatorConsoleSettings;
  };
}

/**
 * @description Accumulated creator environment with console defaults.
 * @summary Reads the nested `CREATOR__CONSOLE__*` variables and applies the
 * documented defaults: enabled, OS-temp sandbox, no extra source roots,
 * 2000-file/2 MB/50 MB limits.
 * @type {CreatorEnvironmentShape}
 * @const CreatorEnvironment
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CreatorEnvironment =
  LoggedEnvironment.accumulate<CreatorEnvironmentShape>({
    creator: {
      console: {
        enabled: true,
        sandboxRoot: "",
        sourceRoots: "",
        maxFiles: 2000,
        maxFileBytes: 2_000_000,
        maxSnapshotBytes: 50_000_000,
      },
    },
  });

/**
 * @description Resolves whether the creator console should mount.
 * @summary The `CREATOR__CONSOLE__ENABLED` variable wins when set to any
 * non-empty value (`false` disables, anything else enables); otherwise the
 * accumulated `CreatorEnvironment` flag is used.
 * @param {NodeJS.ProcessEnv} [environment] Environment source, defaults to `process.env`.
 * @return {boolean} `true` when the console is enabled.
 * @function resolveCreatorConsoleEnabled
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function resolveCreatorConsoleEnabled(
  environment: NodeJS.ProcessEnv = process.env
): boolean {
  const raw = environment.CREATOR__CONSOLE__ENABLED;
  if (typeof raw === "string" && raw.trim().length) {
    return raw.trim().toLowerCase() !== "false";
  }
  return CreatorEnvironment.creator.console.enabled !== false;
}
