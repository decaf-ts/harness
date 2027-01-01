import { Environment } from "@decaf-ts/logging";

/** Completions a server runs at once when the operator sets no value. */
export const PROMPT_STUDIO_DEFAULT_RUNS_AT_ONCE = 4;

/**
 * @description Environment shape of the Prompt Studio operator configuration
 * @summary Grouped under `promptStudio`, so nested `PROMPT_STUDIO__...`
 * variables override the defaults: `PROMPT_STUDIO__RUNS_AT_ONCE` is how many
 * completion calls one server runs at once (a whole number of at least 1).
 * @interface PromptStudioEnvironmentShape
 * @category Plugins
 */
export interface PromptStudioEnvironmentShape {
  promptStudio: {
    /** Completion calls one server runs at once (`PROMPT_STUDIO__RUNS_AT_ONCE`). */
    runsAtOnce: number;
  };
}

/**
 * @description Accumulated `promptStudio` environment group
 * @summary Declares the `PROMPT_STUDIO__*` variables of the operator and their
 * defaults. A value that is not a whole number of at least 1 falls back to the
 * default.
 * @const PromptStudioEnvironment
 * @category Plugins
 */
export const PromptStudioEnvironment =
  Environment.accumulate<PromptStudioEnvironmentShape>({
    promptStudio: { runsAtOnce: PROMPT_STUDIO_DEFAULT_RUNS_AT_ONCE },
  });

/**
 * @description Completion calls one server runs at once, from the operator configuration
 * @param {unknown} [value] - configured value; defaults to
 * `PROMPT_STUDIO__RUNS_AT_ONCE` of the accumulated environment.
 * @return {number} a whole number of at least 1; the default when the value is
 * missing or outside that range.
 */
export function promptStudioRunsAtOnce(
  value: unknown = PromptStudioEnvironment.promptStudio.runsAtOnce
): number {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1
    ? value
    : PROMPT_STUDIO_DEFAULT_RUNS_AT_ONCE;
}
