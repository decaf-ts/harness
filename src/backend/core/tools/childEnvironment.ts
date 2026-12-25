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
  /**
   * Platform whose name rules apply: names are compared case-insensitively
   * only on `win32`, and exactly elsewhere; defaults to `process.platform`.
   */
  platform?: NodeJS.Platform;
}

function applyOverrides(
  result: NodeJS.ProcessEnv,
  overrides: NodeJS.ProcessEnv,
  foldCase: boolean
): void {
  for (const [key, value] of Object.entries(overrides)) {
    if (foldCase) {
      const upper = key.toUpperCase();
      for (const existing of Object.keys(result)) {
        if (existing !== key && existing.toUpperCase() === upper) delete result[existing];
      }
    }
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
}

/**
 * @description Environment of a child process the harness starts
 * @summary Copies from the source environment only the names of the allowlist
 * and then applies the explicit entries of the caller. Names are compared
 * case-insensitively on Windows and exactly on every other platform, as each
 * platform does. An explicit entry replaces the entry of the same name; an
 * explicit `undefined` removes that entry (on Windows, also another case of
 * it), so the returned map never carries an `undefined` value. This is the one
 * place that builds the environment of every command the model, a session or a
 * workspace can start: `shell`, `bash_persistent`, `pty`, `job_create`,
 * `POST /jobs`, the packaged job runner and an agent terminal.
 * @param {NodeJS.ProcessEnv} [overrides={}] - explicit entries of the caller,
 * such as the secret answers of the session.
 * @param {ChildEnvironmentOptions} [options={}] - source environment,
 * allowlist and name-comparison platform.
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
  const foldCase = (options.platform ?? process.platform) === "win32";
  const allowed = foldCase
    ? new Set(allowlist.map((key) => key.toUpperCase()))
    : new Set(allowlist);
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    const keep = foldCase ? allowed.has(key.toUpperCase()) : allowed.has(key);
    if (keep) result[key] = value;
  }
  applyOverrides(result, overrides, foldCase);
  return result;
}

/**
 * @description Environment for a runner that spreads what it receives over the
 * environment of the server
 * @summary `@decaf-ts/integrations` `createCommandSpec` starts the process with
 * `{ ...process.env, ...env }`. Every name of the source environment the
 * caller did not give is therefore named with `undefined` in the returned map
 * (names are compared exactly, or case-insensitively on Windows); a caller
 * that gives no environment gets {@link childEnvironment} (the allowlist),
 * never the whole environment. Node's `spawn`, and so the packaged job runner,
 * drops a name whose value is `undefined` and the job does not see it. The
 * packaged PTY (`PtySessionService` of `@decaf-ts/integrations`) starts from
 * its own allowlist of `process.env` and spreads the map over it, so a source
 * name that is missing from the map (not named `undefined`) is added back from
 * the server environment; a name present as `undefined` is dropped by its
 * `spawn`. `node-pty` turns every entry into `KEY=value` text, so an
 * `undefined` value reaches that child as the text `"undefined"`; never hand
 * this map to a PTY (agent terminals use {@link childEnvironment}, whose result
 * holds no `undefined`).
 * @param {NodeJS.ProcessEnv} [overrides] - the whole environment of the command;
 * omitted means the allowlist of {@link childEnvironment}.
 * @param {ChildEnvironmentOptions} [options={}] - source environment,
 * allowlist and name-comparison platform.
 * @returns {NodeJS.ProcessEnv} the isolated environment handed to the runner.
 * @function isolatedEnvironment
 * @category Tools
 */
export function isolatedEnvironment(
  overrides?: NodeJS.ProcessEnv,
  options: ChildEnvironmentOptions = {}
): NodeJS.ProcessEnv {
  const source = options.source ?? process.env;
  const foldCase = (options.platform ?? process.platform) === "win32";
  const given = overrides ?? childEnvironment(undefined, options);
  const result: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(source)) result[key] = undefined;
  applyOverrides(result, given, foldCase);
  return result;
}

/**
 * @description The builders a plugin receives to start a command
 * @summary Given as `BundleContext.commandEnvironment`: a built plugin cannot
 * import core by value, and a second copy of the allowlist would drift from
 * this one. It carries the two builders and nothing else.
 * @interface CommandEnvironment
 * @category Tools
 */
export interface CommandEnvironment {
  /** For Node's `spawn` and for a PTY: {@link childEnvironment}. */
  readonly childEnvironment: typeof childEnvironment;
  /** For a runner that spreads what it receives over `process.env`: {@link isolatedEnvironment}. */
  readonly isolatedEnvironment: typeof isolatedEnvironment;
}

/**
 * @description The one {@link CommandEnvironment} handed to every plugin
 * @const commandEnvironment
 * @category Tools
 */
export const commandEnvironment: CommandEnvironment = Object.freeze({
  childEnvironment,
  isolatedEnvironment,
});
