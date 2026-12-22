/**
 * @module harness-hooks/backend/runner/env
 * @description Door 5 hook process environment.
 * @summary Builds the only environment a hook process receives: the fixed
 * allowlist, the provided variables (`CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT`,
 * `HARNESS_SESSION_ID`) and accepted user passthrough names. Every other name
 * present in the server environment is set to `undefined` so `ProcessManager`'s
 * `{ ...process.env, ...env }` merge removes it; denied names are refused even
 * when listed.
 */
import {
  HOOK_ENV_ALLOWLIST,
  acceptedPassthroughNames,
} from "../../shared/settings.js";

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
  /** Base environment to copy allowed values from; defaults to `process.env`. */
  baseEnv?: NodeJS.ProcessEnv;
}

/**
 * @description Build the door 5 environment for one hook process
 * @summary Copies the fixed allowlist values, the provided variables and valid
 * passthrough names, and explicitly sets every other base-environment name to
 * `undefined`. Passthrough names matching the denylist are refused even when
 * listed.
 * @param {HookEnvironmentInput} input - session, passthrough and directory values.
 * @return {NodeJS.ProcessEnv} the environment object handed to the subprocess service.
 * @function buildHookEnv
 * @category Hooks
 */
export function buildHookEnv(input: HookEnvironmentInput): NodeJS.ProcessEnv {
  const base = input.baseEnv ?? process.env;
  const allowed = new Set(HOOK_ENV_ALLOWLIST);
  const passthrough = acceptedPassthroughNames(input.passthrough);
  const passthroughSet = new Set(passthrough);
  const provided: Record<string, string> = {
    HARNESS_SESSION_ID: input.sessionId,
  };
  if (input.projectDir !== undefined && input.projectDir.length > 0) {
    provided["CLAUDE_PROJECT_DIR"] = input.projectDir;
  }
  if (input.pluginRoot !== undefined && input.pluginRoot.length > 0) {
    provided["CLAUDE_PLUGIN_ROOT"] = input.pluginRoot;
  }
  const env: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(base)) {
    if (
      !allowed.has(key) &&
      !passthroughSet.has(key) &&
      !(key in provided)
    ) {
      env[key] = undefined;
    }
  }
  for (const key of allowed) {
    const value = base[key];
    if (value !== undefined) env[key] = value;
  }
  for (const key of passthrough) {
    const value = base[key];
    if (value !== undefined) env[key] = value;
  }
  for (const [key, value] of Object.entries(provided)) {
    env[key] = value;
  }
  return env;
}
