/**
 * @description Default environment variables inherited by child processes
 * @summary Only runtime essentials are forwarded. Every other variable in the
 * harness process environment, including configured secrets such as
 * `HARNESS__LLM__API_KEY`, is withheld so command output cannot leak it into
 * the session log or SSE frames. Callers that need more may pass an
 * `envAllowlist` to the shell or explicit entries to
 * {@link childEnvironment}.
 * @const DEFAULT_SHELL_ENV_ALLOWLIST
 * @category Tools
 */
export const DEFAULT_SHELL_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TMP",
  "TEMP",
  "LANG",
  "LANGUAGE",
  "LC_ALL",
  "LC_CTYPE",
  "LC_MESSAGES",
  "TZ",
  "TERM",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "APPDATA",
  "LOCALAPPDATA",
  "USERPROFILE",
];

/**
 * @description Inputs that select the source environment and the allowlist
 * @interface ChildEnvironmentOptions
 * @category Tools
 */
export interface ChildEnvironmentOptions {
  /** Environment the allowed values are copied from; defaults to `process.env`. */
  source?: NodeJS.ProcessEnv;
  /** Names allowed through; defaults to {@link DEFAULT_SHELL_ENV_ALLOWLIST}. */
  allowlist?: readonly string[];
}

function applyOverrides(
  result: NodeJS.ProcessEnv,
  overrides: NodeJS.ProcessEnv
): void {
  for (const [key, value] of Object.entries(overrides)) {
    const upper = key.toUpperCase();
    for (const existing of Object.keys(result)) {
      if (existing !== key && existing.toUpperCase() === upper) delete result[existing];
    }
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
}

/**
 * @description Environment of a child process the harness starts
 * @summary Copies from the source environment only the names of the allowlist
 * (matched case-insensitively) and then applies the explicit entries of the
 * caller, which replace an entry of the same name on any platform. An explicit
 * `undefined` removes an entry. This is the one place that builds the
 * environment of every command the model, a session or a workspace can start:
 * `shell`, `bash_persistent`, `pty`, `job_create`, `POST /jobs` and the
 * packaged job runner.
 * @param {NodeJS.ProcessEnv} [overrides={}] - explicit entries of the caller,
 * such as the secret answers of the session.
 * @param {ChildEnvironmentOptions} [options={}] - source environment and
 * allowlist.
 * @returns {NodeJS.ProcessEnv} the allowed runtime essentials plus the
 * explicit entries.
 * @function childEnvironment
 * @category Tools
 */
export function childEnvironment(
  overrides: NodeJS.ProcessEnv = {},
  options: ChildEnvironmentOptions = {}
): NodeJS.ProcessEnv {
  const source = options.source ?? process.env;
  const allowlist = options.allowlist ?? DEFAULT_SHELL_ENV_ALLOWLIST;
  const allowed = new Set(allowlist.map((key) => key.toUpperCase()));
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (allowed.has(key.toUpperCase())) result[key] = value;
  }
  applyOverrides(result, overrides);
  return result;
}

/**
 * @description Environment for a runner that spreads what it receives over the
 * environment of the server
 * @summary `@decaf-ts/integrations` `createCommandSpec` starts the process with
 * `{ ...process.env, ...env }`. Every name of the source environment the
 * caller did not give is named with `undefined` so `spawn` leaves it out; a
 * caller that gives no environment gets {@link childEnvironment} (the
 * allowlist), never the whole environment. Names are matched
 * case-insensitively, as Windows does.
 * @param {NodeJS.ProcessEnv} [overrides] - the whole environment of the command;
 * omitted means the allowlist of {@link childEnvironment}.
 * @param {ChildEnvironmentOptions} [options={}] - source environment and
 * allowlist.
 * @returns {NodeJS.ProcessEnv} the isolated environment handed to the runner.
 * @function isolatedEnvironment
 * @category Tools
 */
export function isolatedEnvironment(
  overrides?: NodeJS.ProcessEnv,
  options: ChildEnvironmentOptions = {}
): NodeJS.ProcessEnv {
  const source = options.source ?? process.env;
  const given = overrides ?? childEnvironment(undefined, options);
  const result: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(source)) result[key] = undefined;
  applyOverrides(result, given);
  return result;
}
