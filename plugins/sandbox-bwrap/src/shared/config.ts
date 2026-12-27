import { Environment } from "@decaf-ts/logging";
import { BWRAP_PROGRAM } from "./contracts";

/**
 * @description Environment shape consumed by the sandbox-bwrap plugin
 * @summary Grouped under `sandboxBwrap` so `SANDBOX_BWRAP__PROGRAM` overrides
 * the default through `Environment.accumulate`. `program` is the executable
 * name or absolute path used for the availability probe and for every
 * confined command.
 * @interface SandboxBwrapEnvironmentShape
 * @category Plugins
 */
export interface SandboxBwrapEnvironmentShape {
  /** Sandbox-bwrap plugin settings. */
  sandboxBwrap: {
    /** Bubblewrap executable name or absolute path; defaults to `bwrap`. */
    program: string;
  };
}

/**
 * @description Accumulated process environment for the sandbox-bwrap plugin
 * @summary Built from the defaults below with `Environment.accumulate`, so
 * `SANDBOX_BWRAP__PROGRAM` overrides the configured program at read time.
 * @const SandboxBwrapEnvironment
 * @type {SandboxBwrapEnvironmentShape}
 * @category Plugins
 * @example
 * ```typescript
 * import { SandboxBwrapEnvironment } from "@decaf-ts/harness-sandbox-bwrap";
 *
 * console.log(SandboxBwrapEnvironment.sandboxBwrap.program); // "bwrap" by default
 * ```
 */
export const SandboxBwrapEnvironment =
  Environment.accumulate<SandboxBwrapEnvironmentShape>({
    sandboxBwrap: {
      program: BWRAP_PROGRAM,
    },
  });

/**
 * @description Resolve the Bubblewrap executable for one provider
 * @summary An explicit, non-empty configured value wins; otherwise the value
 * from `SANDBOX_BWRAP__PROGRAM` is used when non-empty, falling back to
 * {@link BWRAP_PROGRAM} when the setting is empty or absent.
 * @param {string} [configured] - explicit program override, when given.
 * @return {string} the executable name or absolute path to run.
 * @function resolveBwrapProgram
 * @category Plugins
 */
export function resolveBwrapProgram(configured?: string): string {
  const explicit = typeof configured === "string" ? configured.trim() : "";
  if (explicit.length > 0) return explicit;
  const env = SandboxBwrapEnvironment.sandboxBwrap.program;
  const fromEnv = typeof env === "string" ? env.trim() : "";
  return fromEnv.length > 0 ? fromEnv : BWRAP_PROGRAM;
}
