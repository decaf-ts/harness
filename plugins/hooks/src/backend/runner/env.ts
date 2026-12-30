/**
 * @module harness-hooks/backend/runner/env
 * @description Door 5 hook process environment.
 * @summary Builds the environment of a hook through the host command builders:
 * every server variable except the internal names of the harness and the
 * configured command filter, with the provided variables (`CLAUDE_PROJECT_DIR`,
 * `CLAUDE_PLUGIN_ROOT`, `HARNESS_SESSION_ID`) and accepted passthrough names as
 * explicit entries. The runner spreads the map over `process.env`, so the host
 * isolated builder is used to put every withheld name back as `undefined`
 * (dropped by `spawn`). Without both builders no server variable reaches the
 * child, only a tombstone per source name plus the explicit entries.
 */
import { acceptedPassthroughNames } from "../../shared/settings.js";

/** Builder of the host command environment (structural subset). */
export type HookEnvironmentBuilder = (
  overrides?: Record<string, string | undefined>,
  options?: { source?: Record<string, string | undefined> }
) => Record<string, string | undefined>;

/** Builder that spreads a whole environment over `process.env` with `undefined` tombstones. */
export type HookIsolatedEnvironmentBuilder = HookEnvironmentBuilder;

/** Inputs used to build one hook process environment. */
export interface HookEnvironmentInput {
  /** Owning session id exported as `HARNESS_SESSION_ID`. */
  sessionId: string;
  /** User-configured passthrough names (accepted and denied are re-checked). */
  passthrough?: ReadonlyArray<string>;
  /** Project directory exported as `CLAUDE_PROJECT_DIR`. */
  projectDir?: string;
  /** Plugin root exported as `CLAUDE_PLUGIN_ROOT` when non-empty. */
  pluginRoot?: string;
  /** Base environment to copy values from; defaults to `process.env`. */
  baseEnv?: NodeJS.ProcessEnv;
  /** Host filtered environment builder from the plugin context. */
  childEnvironment?: HookEnvironmentBuilder;
  /** Host isolated environment builder from the plugin context. */
  isolatedEnvironment?: HookIsolatedEnvironmentBuilder;
}

function explicitOverrides(input: HookEnvironmentInput): Record<string, string> {
  const base = input.baseEnv ?? process.env;
  const passthrough = acceptedPassthroughNames(input.passthrough);
  const overrides: Record<string, string> = {
    HARNESS_SESSION_ID: input.sessionId,
  };
  if (input.projectDir !== undefined && input.projectDir.length > 0) {
    overrides["CLAUDE_PROJECT_DIR"] = input.projectDir;
  }
  if (input.pluginRoot !== undefined && input.pluginRoot.length > 0) {
    overrides["CLAUDE_PLUGIN_ROOT"] = input.pluginRoot;
  }
  for (const name of passthrough) {
    const value = base[name];
    if (value !== undefined) overrides[name] = value;
  }
  return overrides;
}

/** Fail closed: every source name becomes a tombstone, then the explicit entries win. */
function isolatedOverrides(
  base: NodeJS.ProcessEnv,
  overrides: Record<string, string>
): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(base)) result[key] = undefined;
  for (const [key, value] of Object.entries(overrides)) result[key] = value;
  return result;
}

/**
 * @description Build the environment for one hook process
 * @summary Calls the host filtered builder for the allowed server variables and
 * then the host isolated builder so withheld names are `undefined` tombstones
 * over the runner's `process.env` spread. Without both builders only the
 * explicit entries are kept, with a tombstone for every source name.
 * @param {HookEnvironmentInput} input - session, passthrough and directory values.
 * @return {NodeJS.ProcessEnv} the environment handed to the subprocess service.
 * @function buildHookEnv
 * @category Hooks
 */
export function buildHookEnv(input: HookEnvironmentInput): NodeJS.ProcessEnv {
  const base = input.baseEnv ?? process.env;
  const overrides = explicitOverrides(input);
  if (input.childEnvironment && input.isolatedEnvironment) {
    return input.isolatedEnvironment(
      input.childEnvironment(overrides, { source: base }),
      { source: base }
    ) as NodeJS.ProcessEnv;
  }
  return isolatedOverrides(base, overrides);
}
