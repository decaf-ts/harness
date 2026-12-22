import { Service } from "@decaf-ts/core";
import type { TerminalKind } from "../../shared/live";

/** Terminal type passed to every spawned shell. */
export const TERMINAL_ENV_TERM = "xterm-256color";

/** Colour capability advertised to every spawned shell. */
export const TERMINAL_ENV_COLORTERM = "truecolor";

/**
 * @description Whether an environment variable belongs to the harness configuration
 * @summary Matches names with a double underscore after the first word (the
 * `Environment.accumulate` groups such as `HARNESS__LLM__API_KEY` or
 * `TERMINAL__LIVE__GRACE_MS`) plus the encryption key variables, so configured
 * credentials never reach a terminal program.
 * @param {string} name - environment variable name.
 * @returns {boolean} `true` when the variable must not be forwarded.
 * @function isHarnessConfigurationVariable
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function isHarnessConfigurationVariable(name: string): boolean {
  return /^[A-Za-z0-9]+__/.test(name) || name === "ENCRYPTION_KEY";
}

/** Names that announce a secret. */
const SECRET_NAME =
  /(^|_)(API_KEY|TOKEN|SECRET|CREDENTIALS)$|(^|_)SECRET_|PASSWORD|CONNECTION_?STRING|(^|_)DSN$|^ENCRYPTION_KEY$|^HARNESS_/i;

/** A URL that carries a password, as database and broker connection strings do. */
const URL_WITH_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/\s@]*:[^/\s@]+@/i;

/** Connection variables that may carry their password outside the URL form. */
const CONNECTION_NAME = /(^|_)(DATABASE|DB|REDIS|MONGO|AMQP)_(URL|URI)$/i;

/**
 * Shortest value treated as a secret when it shows up under another name, so
 * that a switch such as `true` does not remove unrelated variables.
 */
const SECRET_VALUE_MIN = 8;

/**
 * @description Whether an environment variable holds a secret of the server
 * @summary True by name for keys, tokens, secrets, passwords, credentials,
 * connection strings and the harness's own variables, and by value for a URL
 * that carries a password.
 * @param {string} name - environment variable name.
 * @param {string} value - environment variable value.
 * @returns {boolean} `true` when the variable must not be forwarded.
 * @function isSecretVariable
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function isSecretVariable(name: string, value: string): boolean {
  return (
    SECRET_NAME.test(name) ||
    CONNECTION_NAME.test(name) ||
    URL_WITH_PASSWORD.test(value)
  );
}

/**
 * @description The variables the configuration names as credentials, right now
 * @summary Asked of the model service at each start of a shell.
 * @param {NodeJS.ProcessEnv} env - environment holding the configuration.
 * @returns {Set<string> | undefined} the names, `undefined` when there is no one to ask.
 * @function credentialVariableNames
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function credentialVariableNames(env: NodeJS.ProcessEnv): Set<string> | undefined {
  try {
    const names = Service.get<any>("harness-llm")?.credentialEnvNames(env);
    return names && new Set<string>(names);
  } catch {
    // No model service in this process.
    return undefined;
  }
}

/**
 * @description Build the environment handed to a terminal program
 * @summary Starts from the server environment. A terminal of the agent drops every harness
 * configuration variable and every secret ({@link isSecretVariable}). A terminal of the user
 * drops only the harness's own variables and the model providers' keys, so the user's own tokens
 * work as in any terminal. In both, a dropped secret is also removed under another name. Undefined
 * entries are removed, `TERM=xterm-256color` and `COLORTERM=truecolor` are forced and explicit
 * overrides are applied last.
 * @param {NodeJS.ProcessEnv} [source] - source environment; defaults to `process.env`.
 * @param {NodeJS.ProcessEnv} [overrides] - extra variables applied after scrubbing.
 * @param {TerminalKind} [kind] - whose terminal; the agent's, the wider filter, by default.
 * @returns {NodeJS.ProcessEnv} the scrubbed environment.
 * @function buildTerminalEnvironment
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function buildTerminalEnvironment(
  source: NodeJS.ProcessEnv = process.env,
  overrides: NodeJS.ProcessEnv = {},
  kind: TerminalKind = "agent"
): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  const secrets = new Set<string>();
  const credentials = credentialVariableNames(source);
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    const named = !!credentials?.has(key);
    const secret = named || isSecretVariable(key, value);
    const own = isHarnessConfigurationVariable(key) || /^HARNESS_/i.test(key);
    // Without the list of names, the user's shell gets the wider filter too.
    const dropped = named || own || ((kind === "agent" || !credentials) && secret);
    if (!dropped) result[key] = value;
    else if (secret && value.length >= SECRET_VALUE_MIN) secrets.add(value);
  }
  for (const [key, value] of Object.entries(result)) {
    if (secrets.has(value as string)) delete result[key];
  }
  result.TERM = TERMINAL_ENV_TERM;
  result.COLORTERM = TERMINAL_ENV_COLORTERM;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return result;
}
