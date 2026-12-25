import type { TerminalEnvironmentBuilder } from "../../shared/contracts";
import type { TerminalKind } from "../../shared/live";

/** Terminal type passed to every spawned shell. */
export const TERMINAL_ENV_TERM = "xterm-256color";

/** Colour capability advertised to every spawned shell. */
export const TERMINAL_ENV_COLORTERM = "truecolor";

/**
 * @description Explicit variables handed to the builder of an agent terminal
 * @summary Forces `TERM=xterm-256color` and `COLORTERM=truecolor`, then applies the caller's
 * overrides last, as the user filter also does.
 * @param {NodeJS.ProcessEnv} [overrides={}] - extra variables applied after the terminal variables.
 * @returns {NodeJS.ProcessEnv} the explicit entries of the terminal environment.
 * @function terminalEnvironmentOverrides
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function terminalEnvironmentOverrides(
  overrides: NodeJS.ProcessEnv = {}
): NodeJS.ProcessEnv {
  return {
    TERM: TERMINAL_ENV_TERM,
    COLORTERM: TERMINAL_ENV_COLORTERM,
    ...overrides,
  };
}

/**
 * @description Whether an environment variable belongs to the harness configuration
 * @summary Matches names with a double underscore after the first word (the
 * `Environment.accumulate` groups such as `HARNESS__LLM__API_KEY` or
 * `TERMINAL__LIVE__GRACE_MS`), every name that starts with `HARNESS_`, and the
 * encryption key variables. These internal names never reach a terminal.
 * @param {string} name - environment variable name.
 * @returns {boolean} `true` when the variable must not be forwarded.
 * @function isHarnessConfigurationVariable
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function isHarnessConfigurationVariable(name: string): boolean {
  const upper = name.toUpperCase();
  return /^[A-Z0-9]+__/.test(upper) || upper.startsWith("HARNESS_") || upper === "ENCRYPTION_KEY";
}

/**
 * @description Build the environment handed to a terminal program
 * @summary A terminal of the agent uses the host's core builder
 * (`BundleContext.commandEnvironment`, passed as `childEnvironment`) with an
 * empty filter, so it receives the whole server environment minus the internal
 * names of the harness; `TERM=xterm-256color` and `COLORTERM=truecolor` are
 * forced and the overrides are applied last. Without the builder wired an
 * agent terminal gets no source variable at all, only those explicit entries.
 * A terminal of the user receives the whole server environment minus the
 * internal names of the harness, with `TERM` and `COLORTERM` forced and the
 * overrides applied last. Undefined entries are removed in both kinds.
 * @param {NodeJS.ProcessEnv} [source] - source environment; defaults to `process.env`.
 * @param {NodeJS.ProcessEnv} [overrides] - extra variables applied after the copy.
 * @param {TerminalKind} [kind] - whose terminal; the agent's by default.
 * @param {TerminalEnvironmentBuilder} [childEnvironment] - the core builder for an agent terminal.
 * @returns {NodeJS.ProcessEnv} the terminal environment.
 * @function buildTerminalEnvironment
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function buildTerminalEnvironment(
  source: NodeJS.ProcessEnv = process.env,
  overrides: NodeJS.ProcessEnv = {},
  kind: TerminalKind = "agent",
  childEnvironment?: TerminalEnvironmentBuilder
): NodeJS.ProcessEnv {
  if (kind === "agent") {
    const explicit = terminalEnvironmentOverrides(overrides);
    if (childEnvironment) {
      return childEnvironment(explicit, { source, filter: [] });
    }
    // Fail closed: without the core builder no server variable reaches the agent.
    const result: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(explicit)) {
      if (value !== undefined) result[key] = value;
    }
    return result;
  }
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (!isHarnessConfigurationVariable(key)) result[key] = value;
  }
  result.TERM = TERMINAL_ENV_TERM;
  result.COLORTERM = TERMINAL_ENV_COLORTERM;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return result;
}
