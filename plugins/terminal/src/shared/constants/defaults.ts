import { DEFAULT_TERMINAL_SETTINGS } from "../settings";

/**
 * @description Shape and defaults of the terminal environment
 * @summary The server environment (`TerminalEnvironment`) accumulates these values, so `TERMINAL__*`
 * variables override them only on the server. The ones that are also settings come from
 * {@link DEFAULT_TERMINAL_SETTINGS}. Questions and approvals are enabled with a five-minute timeout
 * and the web surface is enabled. `live` holds the limits of the live terminal surface: at most three
 * user terminals per session, a 30 s reconnect grace, a 1 MiB transcript, a 80x24 default grid
 * clamped to 2..1024 and a 12 px font clamped to 10..20.
 * @const TERMINAL_DEFAULTS
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const TERMINAL_DEFAULTS = {
  questions: {
    enabled: DEFAULT_TERMINAL_SETTINGS.questionsEnabled,
    timeoutMs: DEFAULT_TERMINAL_SETTINGS.questionTimeoutMs,
  },
  approval: {
    enabled: DEFAULT_TERMINAL_SETTINGS.approvalEnabled,
    timeoutMs: DEFAULT_TERMINAL_SETTINGS.approvalTimeoutMs,
  },
  surface: { enabled: DEFAULT_TERMINAL_SETTINGS.surfaceEnabled },
  live: {
    maxPerSession: 3,
    graceMs: 30_000,
    transcriptBytes: 1 << 20,
    cols: { default: 80, min: 2, max: 1024 },
    rows: { default: 24, min: 2, max: 1024 },
    fontSize: { default: DEFAULT_TERMINAL_SETTINGS.fontSize, min: 10, max: 20 },
  },
};
