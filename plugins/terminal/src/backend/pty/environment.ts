import type {
  TerminalEnvironmentBuilder,
  TerminalWholeEnvironmentBuilder,
} from "../../shared/contracts";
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

function explicitOnly(explicit: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(explicit)) {
    if (value !== undefined) result[key] = value;
  }
  return result;
}

/**
 * @description Build the environment handed to a terminal program
 * @summary Both kinds take the whole server environment minus the internal
 * names of the harness from the host builders received through
 * `BundleContext.commandEnvironment`: an agent terminal calls the filtered
 * builder with an empty filter and adds the explicit entries of its session;
 * a terminal of the user calls `environmentWithoutInternalNames`, so the
 * editable command filter does not apply. `TERM=xterm-256color` and
 * `COLORTERM=truecolor` are forced and the overrides are applied last. Without
 * the builder wired a terminal gets no source variable at all, only those
 * explicit entries. Undefined entries are removed.
 * @param {NodeJS.ProcessEnv} [source] - source environment; defaults to `process.env`.
 * @param {NodeJS.ProcessEnv} [overrides] - extra variables applied after the copy.
 * @param {TerminalKind} [kind] - whose terminal; the agent's by default.
 * @param {TerminalEnvironmentBuilder} [childEnvironment] - the host builder for an agent terminal.
 * @param {TerminalWholeEnvironmentBuilder} [environmentWithoutInternalNames] - the host builder for a user terminal.
 * @returns {NodeJS.ProcessEnv} the terminal environment.
 * @function buildTerminalEnvironment
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function buildTerminalEnvironment(
  source: NodeJS.ProcessEnv = process.env,
  overrides: NodeJS.ProcessEnv = {},
  kind: TerminalKind = "agent",
  childEnvironment?: TerminalEnvironmentBuilder,
  environmentWithoutInternalNames?: TerminalWholeEnvironmentBuilder
): NodeJS.ProcessEnv {
  const explicit = terminalEnvironmentOverrides(overrides);
  if (kind === "agent") {
    if (!childEnvironment) return explicitOnly(explicit);
    return childEnvironment(explicit, { source, filter: [] });
  }
  if (environmentWithoutInternalNames) {
    return environmentWithoutInternalNames(explicit, { source });
  }
  if (childEnvironment) {
    return childEnvironment(explicit, { source, filter: [] });
  }
  return explicitOnly(explicit);
}
