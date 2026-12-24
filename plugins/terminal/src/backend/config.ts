import { LoggedEnvironment } from "@decaf-ts/logging";
import { TERMINAL_DEFAULTS } from "../shared/constants";

/**
 * @description Environment shape consumed by the terminal plugin
 * @summary Grouped under `terminal` so the block can be merged into the process
 * environment with `LoggedEnvironment.accumulate`. `approval` gates the interactive
 * approval handler and carries the wait timeout in milliseconds; `surface`
 * gates the web controller registration.
 * @interface TerminalEnvironmentShape
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalEnvironmentShape {
  /** Terminal plugin settings. */
  terminal: {
    /** Interactive tool-approval settings. */
    approval: {
      /** Whether the interactive approval handler is installed. */
      enabled: boolean;
      /** Approval wait timeout in milliseconds; `0` disables the timer. */
      timeoutMs: number;
    };
    /** Web terminal surface settings. */
    surface: {
      /** Whether the `/terminal/interactions` controller is registered. */
      enabled: boolean;
    };
    /** Live terminal surface limits and defaults. */
    live: {
      /** Maximum concurrent user terminals per session; agent ones do not count. */
      maxPerSession: number;
      /** Milliseconds a lost page's terminals stay alive before closing. */
      graceMs: number;
      /** Maximum raw transcript bytes kept per terminal for replay. */
      transcriptBytes: number;
      /** Terminal grid column bounds and default. */
      cols: { default: number; min: number; max: number };
      /** Terminal grid row bounds and default. */
      rows: { default: number; min: number; max: number };
      /** Terminal font size bounds and default. */
      fontSize: { default: number; min: number; max: number };
    };
  };
}

/**
 * @description Accumulated process environment for the terminal plugin
 * @summary Built from {@link TERMINAL_DEFAULTS} through
 * `LoggedEnvironment.accumulate`, so nested `terminal__...` variables override
 * them. Approvals are enabled with a five-minute timeout and the web surface is
 * enabled.
 * @const TerminalEnvironment
 * @type {TerminalEnvironmentShape}
 * @category Plugins
 * @memberOf module:harness-terminal
 * @example
 * ```typescript
 * import { TerminalEnvironment } from "@decaf-ts/harness-terminal";
 *
 * const { approval, surface } = TerminalEnvironment.terminal;
 * console.log(approval.timeoutMs, approval.enabled, surface.enabled);
 * ```
 */
export const TerminalEnvironment =
  LoggedEnvironment.accumulate<TerminalEnvironmentShape>({
    terminal: TERMINAL_DEFAULTS,
  });
