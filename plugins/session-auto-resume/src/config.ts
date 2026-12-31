import { Environment } from "@decaf-ts/logging";
import {
  SESSION_AUTO_RESUME_DESCRIPTOR,
  type SessionAutoResumePolicy,
  type SessionAutoResumePreviousRun,
} from "./contracts";

/**
 * @description Resolved configuration of the auto-resume plugin
 * @interface SessionAutoResumeConfig
 * @category Plugins
 */
export interface SessionAutoResumeConfig {
  /** What startup does after a process that settled. */
  policy: SessionAutoResumePolicy;
  /** What startup does after a process that stopped before settling. */
  unsettledPolicy: SessionAutoResumePolicy;
  /** Milliseconds a process must run to count as settled. */
  settleMs: number;
  /** Most sessions restored at the same time. */
  concurrency: number;
  /** Most undecided sessions the recovery card lists one by one. */
  selectionLimit: number;
}

/**
 * @description Environment shape consumed by the auto-resume plugin
 * @summary Grouped under `sessionAutoResume`; nested
 * `SESSION_AUTO_RESUME__...` variables override the defaults.
 * @interface SessionAutoResumeEnvironmentShape
 * @category Plugins
 */
export interface SessionAutoResumeEnvironmentShape {
  sessionAutoResume: SessionAutoResumeConfig;
}

const POLICIES: ReadonlyArray<SessionAutoResumePolicy> = [
  "resume",
  "ask",
  "off",
];

/**
 * @description Whether a value is a supported startup policy
 * @param {unknown} value - the value to test.
 * @returns {boolean} true for `resume`, `ask`, or `off`.
 * @function isSessionAutoResumePolicy
 * @category Plugins
 */
export function isSessionAutoResumePolicy(
  value: unknown
): value is SessionAutoResumePolicy {
  return (
    typeof value === "string" &&
    (POLICIES as ReadonlyArray<string>).includes(value)
  );
}

function policyOr(
  value: unknown,
  fallback: SessionAutoResumePolicy
): SessionAutoResumePolicy {
  return isSessionAutoResumePolicy(value) ? value : fallback;
}

function integerOr(value: unknown, fallback: number, minimum: number): number {
  const parsed =
    typeof value === "number" ? value : Number(value as string | undefined);
  return Number.isFinite(parsed) && parsed >= minimum
    ? Math.floor(parsed)
    : fallback;
}

/**
 * @description Normalize an arbitrary configuration into a safe one
 * @summary Invalid policies fall back to `ask` (never to automatic
 * continuation), and numeric fields are floored at their safe minimum. A
 * partial object is merged over the default descriptor values.
 * @param {Partial<SessionAutoResumeConfig>} [input] - raw configuration.
 * @returns {SessionAutoResumeConfig} the validated configuration.
 * @function normalizeSessionAutoResumeConfig
 * @category Plugins
 */
export function normalizeSessionAutoResumeConfig(
  input: Partial<SessionAutoResumeConfig> = {}
): SessionAutoResumeConfig {
  const defaults = SESSION_AUTO_RESUME_DESCRIPTOR.defaults;
  return {
    policy: policyOr(input.policy, defaults.policy),
    unsettledPolicy: policyOr(
      input.unsettledPolicy,
      defaults.unsettledPolicy
    ),
    settleMs: integerOr(input.settleMs, defaults.settleMs, 0),
    concurrency: integerOr(input.concurrency, defaults.concurrency, 1),
    selectionLimit: integerOr(
      input.selectionLimit,
      defaults.selectionLimit,
      0
    ),
  };
}

/**
 * @description Select the policy a startup scan applies to one marker
 * @summary A settled previous process uses `policy`; an unsettled one (a crash
 * loop) uses `unsettledPolicy`. A session an earlier `ask` left undecided is
 * asked again rather than auto-resumed, so an undecided session never becomes
 * automatic on a later restart.
 * @param {SessionAutoResumePreviousRun} previousRun - how the previous process ended.
 * @param {SessionAutoResumePolicy} policy - the settled-process policy.
 * @param {SessionAutoResumePolicy} unsettledPolicy - the crash-loop policy.
 * @param {boolean} awaitingDecision - whether the marker still awaits a decision.
 * @returns {SessionAutoResumePolicy} the effective policy.
 * @function selectStartupPolicy
 * @category Plugins
 */
export function selectStartupPolicy(
  previousRun: SessionAutoResumePreviousRun,
  policy: SessionAutoResumePolicy,
  unsettledPolicy: SessionAutoResumePolicy,
  awaitingDecision: boolean
): SessionAutoResumePolicy {
  const selected = previousRun === "settled" ? policy : unsettledPolicy;
  return awaitingDecision && selected === "resume" ? "ask" : selected;
}

/**
 * @description Accumulated process environment for the auto-resume plugin
 * @summary Built from the descriptor defaults through `Environment.accumulate`,
 * so nested `SESSION_AUTO_RESUME__...` variables override them. Both policies
 * default to `ask`, which never invokes the model without a user decision.
 * @const SessionAutoResumeEnvironment
 * @type {SessionAutoResumeEnvironmentShape}
 * @category Plugins
 * @example
 * ```typescript
 * import { SessionAutoResumeEnvironment } from "@decaf-ts/harness-session-auto-resume";
 *
 * console.log(SessionAutoResumeEnvironment.sessionAutoResume.policy);
 * ```
 */
export const SessionAutoResumeEnvironment =
  Environment.accumulate<SessionAutoResumeEnvironmentShape>({
    sessionAutoResume: { ...SESSION_AUTO_RESUME_DESCRIPTOR.defaults },
  });

/**
 * @description Re-read the auto-resume configuration from the current environment
 * @summary Used at plugin registration so a changed process environment is
 * honored even when the module was imported earlier.
 * @return {SessionAutoResumeConfig} the normalized configuration.
 * @function loadSessionAutoResumeConfig
 * @category Plugins
 */
export function loadSessionAutoResumeConfig(): SessionAutoResumeConfig {
  return Environment.accumulate<SessionAutoResumeEnvironmentShape>({
    sessionAutoResume: { ...SESSION_AUTO_RESUME_DESCRIPTOR.defaults },
  }).sessionAutoResume;
}
