import { LoggedEnvironment } from "@decaf-ts/logging";

/**
 * @description Environment shape consumed by the terminal plugin
 * @summary Grouped under `terminal` so the block can be merged into the process
 * environment with `LoggedEnvironment.accumulate`. `questions` and `approval`
 * gate their capabilities and carry the wait timeout in milliseconds; `surface`
 * gates the web controller registration.
 * @interface TerminalEnvironmentShape
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalEnvironmentShape {
  /** Terminal plugin settings. */
  terminal: {
    /** Model-facing user-question settings. */
    questions: {
      /** Whether the `ask_user_question` tool and its provider seat are registered. */
      enabled: boolean;
      /** Question wait timeout in milliseconds; `0` disables the timer. */
      timeoutMs: number;
    };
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
  };
}

/**
 * @description Accumulated process environment for the terminal plugin
 * @summary Built from the defaults below through
 * `LoggedEnvironment.accumulate`, so nested `terminal__...` variables override
 * them. Questions and approvals are enabled with a five-minute timeout and the
 * web surface is enabled.
 * @const TerminalEnvironment
 * @type {TerminalEnvironmentShape}
 * @category Plugins
 * @memberOf module:harness-terminal
 * @example
 * ```typescript
 * import { TerminalEnvironment } from "@decaf-ts/harness-terminal";
 *
 * const { questions, approval, surface } = TerminalEnvironment.terminal;
 * console.log(questions.timeoutMs, approval.enabled, surface.enabled);
 * ```
 */
export const TerminalEnvironment =
  LoggedEnvironment.accumulate<TerminalEnvironmentShape>({
    terminal: {
      questions: {
        enabled: true,
        timeoutMs: 300_000,
      },
      approval: {
        enabled: true,
        timeoutMs: 300_000,
      },
      surface: {
        enabled: true,
      },
    },
  });
