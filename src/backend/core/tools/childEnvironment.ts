import { isInternalEnvironmentName } from "../../../shared/environment";

/**
 * @description Default pieces of environment variable names hidden from commands
 * @summary A server variable whose name contains one of these pieces, ignoring
 * case, is not copied into the environment of a child process. The user can
 * edit the list in Settings > General; an empty list hides nothing except the
 * internal names of the harness.
 * @const DEFAULT_COMMAND_ENV_FILTER
 * @category Tools
 */
export const DEFAULT_COMMAND_ENV_FILTER: readonly string[] = [
  "KEY",
  "PASSWORD",
  "SECRET",
  "TOKEN",
];

export { isInternalEnvironmentName } from "../../../shared/environment";

/** The filter the builder uses right now; the settings service updates it on every save or refresh. */
let configuredFilter: readonly string[] = DEFAULT_COMMAND_ENV_FILTER;

/** Reads and applies the stored filter before a command; registered by the core plugin. */
let refreshFilter: (() => Promise<void>) | undefined;

/**
 * @description Read the filter the builder uses right now
 * @return {readonly string[]} the active pieces of names; an empty list filters nothing.
 * @function commandEnvironmentFilter
 * @category Tools
 */
export function commandEnvironmentFilter(): readonly string[] {
  return configuredFilter;
}

/**
 * @description Set the filter the builder uses for the next command
 * @summary `undefined` restores {@link DEFAULT_COMMAND_ENV_FILTER}; an empty
 * list stays empty and filters nothing. A saved change takes effect on the next
 * call, without a restart.
 * @param {readonly string[] | undefined} filter - pieces of names to hide, or `undefined`.
 * @return {void}
 * @function configureCommandEnvironmentFilter
 * @category Tools
 */
export function configureCommandEnvironmentFilter(
  filter: readonly string[] | undefined
): void {
  configuredFilter = filter === undefined ? DEFAULT_COMMAND_ENV_FILTER : [...filter];
}

/**
 * @description Register the source that rereads the stored filter before a command
 * @summary Called by the core plugin when it owns the settings row; `undefined`
 * clears it. The source applies its value through
 * {@link configureCommandEnvironmentFilter}. Only one source is registered.
 * @param {function(): Promise<void>} [refresh] - rereads and applies the stored filter.
 * @return {void}
 * @function configureCommandEnvironmentFilterRefresh
 * @category Tools
 */
export function configureCommandEnvironmentFilterRefresh(
  refresh?: () => Promise<void>
): void {
  refreshFilter = refresh;
}

/**
 * @description Reread the stored filter through the registered source
 * @summary Called when a command starts (one cheap read per tool batch and
 * job start), so a filter saved by another server reaches the next command
 * without an observer. A read failure keeps the current filter; commands are
 * never taken down by the settings row.
 * @return {Promise<void>} resolves once the refresh ran.
 * @function refreshCommandEnvironmentFilter
 * @category Tools
 */
export async function refreshCommandEnvironmentFilter(): Promise<void> {
  if (!refreshFilter) return;
  try {
    await refreshFilter();
  } catch {
    // Keep the last filter known; settings unavailability does not stop a command.
  }
}

/**
 * @description Inputs that select the source environment and the filter
 * @interface ChildEnvironmentOptions
 * @category Tools
 */
export interface ChildEnvironmentOptions {
  /** Environment the values are copied from; defaults to `process.env`. */
  source?: NodeJS.ProcessEnv;
  /** Pieces of names hidden from the copy; defaults to the configured filter. */
  filter?: readonly string[];
  /**
   * Explicit names allowed from the source; when given, only these names are
   * copied (and names matching the filter or internal to the harness stay out).
   */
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
 * @summary Copies every name of the source environment except the internal
 * names of the harness and the names matching the filter (a piece of the name,
 * ignoring case), then applies the explicit entries of the caller. An explicit
 * `allowlist` restricts the source names to that list. Names are compared
 * case-insensitively on Windows and exactly on every other platform for the
 * allowlist and the overrides; the filter always ignores case. An explicit
 * entry replaces the entry of the same name and survives the filter (the secret
 * answers of the session, for example); an explicit `undefined` removes that
 * entry (on Windows, also another case of it), so the returned map never
 * carries an `undefined` value. This is the one place that builds the
 * environment of every command the model, a session or a workspace can start:
 * `shell`, `bash_persistent`, `pty`, `job_create`, `POST /jobs`, the packaged
 * job runner and an agent terminal. It holds in every preset because every
 * mode starts commands through this one builder.
 * @param {NodeJS.ProcessEnv} [overrides={}] - explicit entries of the caller,
 * such as the secret answers of the session.
 * @param {ChildEnvironmentOptions} [options={}] - source environment, filter,
 * explicit allowlist and name-comparison platform.
 * @returns {NodeJS.ProcessEnv} the filtered server environment plus the
 * explicit entries.
 * @function childEnvironment
 * @category Tools
 */
export function childEnvironment(
  overrides: NodeJS.ProcessEnv = {},
  options: ChildEnvironmentOptions = {}
): NodeJS.ProcessEnv {
  const source = options.source ?? process.env;
  const foldCase = (options.platform ?? process.platform) === "win32";
  const filter = (options.filter ?? commandEnvironmentFilter())
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  const allowlist = options.allowlist
    ? new Set(
        foldCase
          ? options.allowlist.map((key) => key.toUpperCase())
          : options.allowlist
      )
    : undefined;
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (isInternalEnvironmentName(key)) continue;
    const lower = key.toLowerCase();
    if (filter.some((entry) => lower.includes(entry))) continue;
    if (allowlist) {
      const keep = foldCase ? allowlist.has(key.toUpperCase()) : allowlist.has(key);
      if (!keep) continue;
    }
    result[key] = value;
  }
  applyOverrides(result, overrides, foldCase);
  return result;
}

/**
 * @description Inputs that select the source environment for a whole copy
 * @interface EnvironmentWithoutInternalNamesOptions
 * @category Tools
 */
export interface EnvironmentWithoutInternalNamesOptions {
  /** Environment the values are copied from; defaults to `process.env`. */
  source?: NodeJS.ProcessEnv;
  /**
   * Platform whose name rules apply; defaults to `process.platform`. Names are
   * compared exactly on every platform for the override of an internal name.
   */
  platform?: NodeJS.Platform;
}

/**
 * @description Copy the whole source environment minus the harness internal names
 * @summary Used by the terminal tabs of the user and of the agent, which receive
 * every server variable except the internal names of the harness (`HARNESS_*`,
 * the known configuration groups, `ENCRYPTION_KEY`). The editable command filter
 * does not apply here. Explicit entries are applied last and survive the internal
 * rule; an explicit `undefined` removes that entry.
 * @param {NodeJS.ProcessEnv} [overrides={}] - explicit entries applied last.
 * @param {EnvironmentWithoutInternalNamesOptions} [options={}] - source environment and platform.
 * @returns {NodeJS.ProcessEnv} the copied environment plus the explicit entries.
 * @function environmentWithoutInternalNames
 * @category Tools
 */
export function environmentWithoutInternalNames(
  overrides: NodeJS.ProcessEnv = {},
  options: EnvironmentWithoutInternalNamesOptions = {}
): NodeJS.ProcessEnv {
  return childEnvironment(overrides, {
    ...(options.source !== undefined ? { source: options.source } : {}),
    ...(options.platform !== undefined ? { platform: options.platform } : {}),
    filter: [],
  });
}

/**
 * @description Environment for a runner that spreads what it receives over the
 * environment of the server
 * @summary `@decaf-ts/integrations` `createCommandSpec` starts the process with
 * `{ ...process.env, ...env }`. Every name of the source environment the
 * caller did not give is therefore named with `undefined` in the returned map
 * (names are compared exactly, or case-insensitively on Windows); a caller
 * that gives no environment gets {@link childEnvironment} (the filter),
 * never the whole environment. Node's `spawn`, and so the packaged job runner,
 * drops a name whose value is `undefined` and the job does not see it. The
 * packaged PTY (`PtySessionService` of `@decaf-ts/integrations`) starts from
 * its own allowlist of `process.env` and spreads the map over it, so a source
 * name that is missing from the map (not named `undefined`) is added back from
 * the server environment; a name present as `undefined` is dropped by its
 * `spawn`. Every name must therefore reach it through the map, as
 * `isolatedEnvironment(childEnvironment(...))` does. `node-pty` turns every
 * entry into `KEY=value` text, so an `undefined` value reaches that child as
 * the text `"undefined"`; never hand this map to a PTY (agent terminals use
 * {@link childEnvironment}, whose result holds no `undefined`).
 * @param {NodeJS.ProcessEnv} [overrides] - the whole environment of the command;
 * omitted means the filtered environment of {@link childEnvironment}.
 * @param {ChildEnvironmentOptions} [options={}] - source environment, filter,
 * explicit allowlist and name-comparison platform.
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
 * import core by value, and a second copy of the filter would drift from this
 * one. It carries the two builders, the filter configuration and nothing else.
 * @interface CommandEnvironment
 * @category Tools
 */
export interface CommandEnvironment {
  /** For Node's `spawn` and for a PTY: {@link childEnvironment}. */
  readonly childEnvironment: typeof childEnvironment;
  /** For a terminal that takes every server variable minus internal names: {@link environmentWithoutInternalNames}. */
  readonly environmentWithoutInternalNames: typeof environmentWithoutInternalNames;
  /** For a runner that spreads what it receives over `process.env`: {@link isolatedEnvironment}. */
  readonly isolatedEnvironment: typeof isolatedEnvironment;
  /** Rereads the stored filter before a command: {@link refreshCommandEnvironmentFilter}. */
  readonly refreshFilter: typeof refreshCommandEnvironmentFilter;
  /** Applies the editable filter to the next commands: {@link configureCommandEnvironmentFilter}. */
  readonly configureFilter: typeof configureCommandEnvironmentFilter;
  /** Connects the stored-filter source: {@link configureCommandEnvironmentFilterRefresh}. */
  readonly configureFilterRefresh: typeof configureCommandEnvironmentFilterRefresh;
}

/**
 * @description The {@link CommandEnvironment} a plugin receives
 * @summary Every plugin gets the environment builders and `refreshFilter`;
 * only the core plugin, which owns the settings row, gets `configureFilter`
 * and `configureFilterRefresh`.
 * @interface PluginCommandEnvironment
 * @category Tools
 */
export type PluginCommandEnvironment = Omit<
  CommandEnvironment,
  "configureFilter" | "configureFilterRefresh"
> & {
  readonly configureFilter?: typeof configureCommandEnvironmentFilter;
  readonly configureFilterRefresh?: typeof configureCommandEnvironmentFilterRefresh;
};

/**
 * @description The one {@link CommandEnvironment} handed to every plugin
 * @const commandEnvironment
 * @category Tools
 */
export const commandEnvironment: CommandEnvironment = Object.freeze({
  childEnvironment,
  environmentWithoutInternalNames,
  isolatedEnvironment,
  refreshFilter: refreshCommandEnvironmentFilter,
  configureFilter: configureCommandEnvironmentFilter,
  configureFilterRefresh: configureCommandEnvironmentFilterRefresh,
});
