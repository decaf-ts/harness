/**
 * @description Default terminal plugin settings
 * @summary Single source of the terminal defaults: `TerminalSettings` starts from these values and
 * the server environment (`TerminalEnvironment`) accumulates them, so `TERMINAL__*` variables
 * override them only on the server. Questions and approvals are enabled with a five-minute timeout
 * and the web surface is enabled. `live` holds the limits of the live terminal surface: at most three
 * user terminals per session, a 30 s reconnect grace, a 1 MiB transcript, a 80x24 default grid
 * clamped to 2..1024 and a 12 px font clamped to 10..20.
 * @const TERMINAL_DEFAULTS
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const TERMINAL_DEFAULTS = {
  questions: { enabled: true, timeoutMs: 300_000 },
  approval: { enabled: true, timeoutMs: 300_000 },
  surface: { enabled: true },
  live: {
    maxPerSession: 3,
    graceMs: 30_000,
    transcriptBytes: 1 << 20,
    cols: { default: 80, min: 2, max: 1024 },
    rows: { default: 24, min: 2, max: 1024 },
    fontSize: { default: 12, min: 10, max: 20 },
  },
};
