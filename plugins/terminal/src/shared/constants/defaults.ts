/**
 * @description Default terminal plugin settings
 * @summary Single source of the terminal defaults: `TerminalSettings` starts from these values and
 * the server environment (`TerminalEnvironment`) accumulates them, so `TERMINAL__*` variables
 * override them only on the server. Questions and approvals are enabled with a five-minute timeout
 * and the web surface is enabled.
 * @const TERMINAL_DEFAULTS
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const TERMINAL_DEFAULTS = {
  questions: { enabled: true, timeoutMs: 300_000 },
  approval: { enabled: true, timeoutMs: 300_000 },
  surface: { enabled: true },
};
