/**
 * @module harness-agents/shared/settings
 * @description Limits, defaults and operator ceilings of the agents plugin settings.
 * @summary The one table of the bounds of each setting, the default of every field, and the
 * ceiling the operator may lower through the environment variables of the harness.
 */

/** Fixed id of the one settings row. */
export const AGENTS_SETTINGS_ID = "agents";

/**
 * @description Bounds, default and operator ceiling of one number of the settings
 * @summary `max` is the ceiling while the environment sets none; `ceilingEnv` names the
 * variable of the operator that lowers it.
 * @interface AgentSettingLimit
 * @category Agents
 */
export interface AgentSettingLimit {
  readonly min: number;
  readonly max: number;
  readonly fallback: number;
  readonly ceilingEnv?: string;
}

/**
 * @description Every number the agents plugin settings hold
 * @summary `maxDepth`, `maxChildren`, `maxSteps`, `maxTokens` and `maxOutputTokens` feed
 * the team run; `testCalls` and `testSpend` feed the test bench, each minute for an agent.
 * @const AGENTS_SETTINGS_LIMITS
 * @category Agents
 */
export const AGENTS_SETTINGS_LIMITS = {
  maxDepth: { min: 1, max: 3, fallback: 1, ceilingEnv: "HARNESS__AGENTIC__MAX_DEPTH" },
  maxChildren: { min: 1, max: 12, fallback: 6, ceilingEnv: "HARNESS__AGENTIC__MAX_CHILDREN" },
  maxSteps: { min: 1, max: 8, fallback: 4, ceilingEnv: "HARNESS__AGENTIC__MAX_STEPS" },
  maxTokens: { min: 1_000, max: 100_000, fallback: 24_000, ceilingEnv: "HARNESS__AGENTIC__MAX_TOKENS" },
  maxOutputTokens: {
    min: 1,
    max: 4_096,
    fallback: 1_024,
    ceilingEnv: "HARNESS__AGENTIC__MAX_OUTPUT_TOKENS_PER_CALL",
  },
  testCalls: { min: 1, max: 300, fallback: 30 },
  testSpend: { min: 0.01, max: 100, fallback: 5 },
} as const satisfies Record<string, AgentSettingLimit>;

/** One field of {@link AGENTS_SETTINGS_LIMITS}. */
export type AgentsSettingField = keyof typeof AGENTS_SETTINGS_LIMITS;

/** The fields the settings hold, in the order of the table. */
export const AGENTS_SETTINGS_FIELDS = Object.keys(AGENTS_SETTINGS_LIMITS) as AgentsSettingField[];

/**
 * @description Default of every field, with the fixed id of the only row
 * @summary While the row does not exist, these values are what the team run and the test
 * bench use.
 * @const DEFAULT_AGENTS_SETTINGS
 * @category Agents
 */
export const DEFAULT_AGENTS_SETTINGS = {
  id: AGENTS_SETTINGS_ID,
  maxDepth: 1,
  maxChildren: 6,
  maxSteps: 4,
  maxTokens: 24_000,
  maxOutputTokens: 1_024,
  testCalls: 30,
  testSpend: 5,
};

/**
 * @description Positive number of an operator environment variable
 * @summary Reads the runtime environment without importing a Node module, so the table and
 * the same rule work on both sides of a plugin.
 * @param {string} name - the variable name.
 * @param {number} fallback - the value while the variable is unset or not a positive number.
 * @return {number} the configured ceiling.
 * @function agentsEnvCeiling
 * @category Agents
 */
function agentsEnvCeiling(name: string, fallback: number): number {
  const runtime = (
    globalThis as typeof globalThis & { process?: { env?: Record<string, string | undefined> } }
  ).process;
  const parsed = Number(runtime?.env?.[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * @description Highest value a setting accepts
 * @summary The ceiling of the operator environment when it names one, else the maximum of
 * the table.
 * @param {AgentsSettingField} field - the setting.
 * @return {number} the ceiling of the setting.
 * @function agentsSettingCeiling
 * @category Agents
 */
export function agentsSettingCeiling(field: AgentsSettingField): number {
  const limit: AgentSettingLimit = AGENTS_SETTINGS_LIMITS[field];
  return limit.ceilingEnv ? agentsEnvCeiling(limit.ceilingEnv, limit.max) : limit.max;
}
