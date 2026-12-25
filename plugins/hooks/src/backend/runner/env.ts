/**
 * @module harness-hooks/backend/runner/env
 * @description Door 5 hook process environment.
 * @summary Builds the environment of a hook through the host command builder:
 * every server variable except the internal names of the harness and the
 * configured command filter, with the provided variables (`CLAUDE_PROJECT_DIR`,
 * `CLAUDE_PLUGIN_ROOT`, `HARNESS_SESSION_ID`) and accepted passthrough names as
 * explicit entries. Without a builder no server variable is copied (fail
 * closed).
 */
import { acceptedPassthroughNames } from "../../shared/settings.js";

/** Builder of the host command environment (structural subset). */
export type HookEnvironmentBuilder = (
  overrides?: Record<string, string | undefined>,
  options?: { source?: Record<string, string | undefined> }
) => Record<string, string | undefined>;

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
  /** Host command environment builder from the plugin context. */
  childEnvironment?: HookEnvironmentBuilder;
}

/**
 * @description Build the environment for one hook process
 * @summary Calls the host command builder with the provided variables and
 * accepted passthrough names as explicit entries, so normal server variables
 * pass by the same rule as commands; without the builder only the explicit
 * entries are kept.
 * @param {HookEnvironmentInput} input - session, passthrough and directory values.
 * @return {NodeJS.ProcessEnv} the environment handed to the subprocess service.
 * @function buildHookEnv
 * @category Hooks
 */
export function buildHookEnv(input: HookEnvironmentInput): NodeJS.ProcessEnv {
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
  if (input.childEnvironment) {
    return input.childEnvironment(overrides, { source: base }) as NodeJS.ProcessEnv;
  }
  return overrides;
}
