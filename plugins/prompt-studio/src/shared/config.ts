import { Environment } from "@decaf-ts/logging";

/** Completions a server runs at once when the operator sets no value. */
export const PROMPT_STUDIO_DEFAULT_RUNS_AT_ONCE = 4;

/** Bubblewrap program a code evaluator runs under when neither setting names one. */
export const PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_PROGRAM = "bwrap";

/** Code evaluator sandbox processes one server runs at once when the operator sets no value. */
export const PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_AT_ONCE = 4;

/**
 * @description Environment shape of the Prompt Studio operator configuration
 * @summary Grouped under `promptStudio`, so nested `PROMPT_STUDIO__...`
 * variables override the defaults: `PROMPT_STUDIO__RUNS_AT_ONCE` is how many
 * completion calls one server runs at once (a whole number of at least 1);
 * `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` names the sandbox executable (empty
 * falls back to `SANDBOX_BWRAP__PROGRAM`, then `bwrap`) and
 * `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` is how many sandbox processes one
 * server runs at once (a whole number of at least 1). The `sandboxBwrap` group
 * reads the packaged Bubblewrap executable the desktop shell sets.
 * @interface PromptStudioEnvironmentShape
 * @category Plugins
 */
export interface PromptStudioEnvironmentShape {
  promptStudio: {
    /** Completion calls one server runs at once (`PROMPT_STUDIO__RUNS_AT_ONCE`). */
    runsAtOnce: number;
    /** Sandbox executable of code evaluators (`PROMPT_STUDIO__CODE_SANDBOX_PROGRAM`). */
    codeSandboxProgram: string;
    /** Code evaluator sandbox processes one server runs at once (`PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE`). */
    codeSandboxAtOnce: number;
  };
  sandboxBwrap: {
    /** Packaged Bubblewrap executable (`SANDBOX_BWRAP__PROGRAM`). */
    program: string;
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
    promptStudio: {
      runsAtOnce: PROMPT_STUDIO_DEFAULT_RUNS_AT_ONCE,
      codeSandboxProgram: "",
      codeSandboxAtOnce: PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_AT_ONCE,
    },
    sandboxBwrap: { program: "" },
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


/**
 * @description Sandbox executable of the Prompt Studio code evaluator
 * @summary An explicit value wins; otherwise `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM`
 * when non-empty, then `SANDBOX_BWRAP__PROGRAM` (set by the desktop shell to
 * its packaged Bubblewrap), falling back to `bwrap`.
 * @param {unknown} [value] - explicit program override, when given.
 * @return {string} the executable name or absolute path to run.
 */
export function promptStudioCodeSandboxProgram(value?: unknown): string {
  const explicit = typeof value === "string" ? value.trim() : "";
  if (explicit.length) return explicit;
  const configured = PromptStudioEnvironment.promptStudio.codeSandboxProgram;
  if (typeof configured === "string" && configured.trim().length) {
    return configured.trim();
  }
  const packaged = PromptStudioEnvironment.sandboxBwrap.program;
  if (typeof packaged === "string" && packaged.trim().length) {
    return packaged.trim();
  }
  return PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_PROGRAM;
}

/**
 * @description Code evaluator sandbox processes one server runs at once
 * @param {unknown} [value] - configured value; defaults to
 * `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE` of the accumulated environment.
 * @return {number} a whole number of at least 1; the default when the value is
 * missing or outside that range.
 */
export function promptStudioCodeSandboxAtOnce(value?: unknown): number {
  const candidate =
    value !== undefined
      ? value
      : PromptStudioEnvironment.promptStudio.codeSandboxAtOnce;
  const number =
    typeof candidate === "string" && candidate.trim().length
      ? Number(candidate)
      : candidate;
  return typeof number === "number" &&
    Number.isInteger(number) &&
    number >= 1
    ? number
    : PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_AT_ONCE;
}
