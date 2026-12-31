/**
 * @module harness-plugin-sdk/shared/agents
 * @description The single definitions the core and the agents plugin share: the approval modes
 * and their presets, the prefixes of the delegation tools, and the bounds, defaults and operator
 * ceilings of the agents settings.
 * @summary The harness gives them out through `src/shared/agents`; they live here because a built
 * plugin reads them and a plugin build does not resolve the harness (as `CONNECTION_TYPE`).
 */

/**
 * @description Approval preset of each mode an agent may carry
 * @summary Same names as the composer modes; the core permission presets service decides what
 * each preset allows.
 * @const AGENT_APPROVAL_MODE_PRESETS
 * @category Agents
 */
export const AGENT_APPROVAL_MODE_PRESETS = {
  agent: "ask",
  edits: "workspace-write",
  auto: "auto",
  full: "danger-full-access",
} as const;

/** One approval mode of an agent. */
export type AgentApprovalModeName = keyof typeof AGENT_APPROVAL_MODE_PRESETS;

/**
 * @description Name prefixes of the tools that delegate to another conversation
 * @summary The delegates of a team run are offered by the run itself, never by the roster a
 * screen lists.
 * @const AGENT_DELEGATION_TOOL_PREFIXES
 * @category Agents
 */
export const AGENT_DELEGATION_TOOL_PREFIXES = [
  "subagent_",
  "pstack_",
  "team_",
  "agent_delegate_",
  "task_",
  "board_task_",
] as const;

/**
 * @description Whether a tool delegates to another conversation
 * @param {string} name - the canonical tool name.
 * @return {boolean} true when the name has a delegation prefix.
 * @function isAgentDelegationToolName
 * @category Agents
 */
export function isAgentDelegationToolName(name: string): boolean {
  return AGENT_DELEGATION_TOOL_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/**
 * @description Output limit used when an agent sets none
 * @summary The default of `maxOutputTokens` of the agents plugin settings until that row exists.
 * @const AGENT_DEFAULT_MAX_OUTPUT_TOKENS
 * @category Agents
 */
export const AGENT_DEFAULT_MAX_OUTPUT_TOKENS = 1024;

/**
 * @description Environment variable that sets the output-token ceiling of one call
 * @const AGENT_OUTPUT_TOKENS_CEILING_ENV
 * @category Agents
 */
export const AGENT_OUTPUT_TOKENS_CEILING_ENV =
  "HARNESS__AGENTIC__MAX_OUTPUT_TOKENS_PER_CALL";

/**
 * @description Bounds, default and operator ceiling of one number of the agents settings
 * @summary `max` is the ceiling while the environment sets none; `ceilingEnv` names the
 * variable of the operator that lowers it; `whole` is false for the one field that takes a
 * fraction.
 * @interface AgentSettingLimit
 * @category Agents
 */
export interface AgentSettingLimit {
  readonly min: number;
  readonly max: number;
  readonly fallback: number;
  readonly ceilingEnv?: string;
  readonly whole?: boolean;
}

/** Fixed id of the one settings row. */
export const AGENTS_SETTINGS_ID = "agents";

/**
 * @description Phases of the work of a team, in the order they are told
 * @summary The names the phases of a team accept; the program runs none of them as a step.
 * @const TEAM_PHASES
 * @category Agents
 */
export const TEAM_PHASES = [
  "interview",
  "plan",
  "research",
  "execute",
  "verify",
  "repair",
  "review",
] as const;

/**
 * @description One phase of the work of a team
 * @typedef {("interview"|"plan"|"research"|"execute"|"verify"|"repair"|"review")} TeamPhaseName
 * @category Agents
 */
export type TeamPhaseName = (typeof TEAM_PHASES)[number];

/**
 * @description What a team adds to one phase
 * @summary The instructions and the skills of who hears that phase; both are optional.
 * @interface TeamPhase
 * @category Agents
 */
export interface TeamPhase {
  instructions?: string;
  skills?: string[];
}

/**
 * @description What a team adds to each of its phases
 * @summary A phase without instructions and skills is absent.
 * @typedef {Partial<Record<TeamPhaseName, TeamPhase>>} TeamPhases
 * @category Agents
 */
export type TeamPhases = Partial<Record<TeamPhaseName, TeamPhase>>;

/**
 * @description Position of an agent in the work
 * @summary `middle` is on a task and over others.
 * @typedef {("lead"|"middle"|"worker"|"reviewer")} TeamPosition
 * @category Agents
 */
export type TeamPosition = "lead" | "middle" | "worker" | "reviewer";

/**
 * @description The phases each position hears
 * @summary The program runs none of them as a step.
 * @const TEAM_ROLE_PHASES
 * @category Agents
 */
export const TEAM_ROLE_PHASES: Record<TeamPosition, readonly TeamPhaseName[]> = {
  lead: ["interview", "plan", "research"],
  middle: ["plan", "research", "execute", "verify", "repair"],
  worker: ["execute", "verify", "repair"],
  reviewer: ["review"],
};

/**
 * @description Default instructions of the lead of a team
 * @const DEFAULT_LEAD_INSTRUCTIONS
 * @category Agents
 */
export const DEFAULT_LEAD_INSTRUCTIONS = [
  'You lead the team "{team}". The person talks to you.',
  "- Understand the request before you divide it. When the goal, or how to know that it is done, is not clear, ask the person.",
  "- Look at the repository only as much as you need to divide the work.",
  "- Give each task its goal, its limits, how it will be verified, and what it must not touch. Two tasks at the same time never change the same files.",
  "- When you tell the person what was done, say how it was verified and what is left.",
].join("\n");

/**
 * @description Default instructions of an agent on a task
 * @const DEFAULT_WORKER_INSTRUCTIONS
 * @category Agents
 */
export const DEFAULT_WORKER_INSTRUCTIONS = [
  'You work on the task "{title}".',
  "- Read the code and its tests before you change anything. Keep the change to what the task asks.",
  "- Verify the work yourself, and say how in your report.",
  "- When a decision is missing, ask it. Do not guess.",
].join("\n");

/**
 * @description Default instructions of the reviewer of a team
 * @const DEFAULT_REVIEWER_INSTRUCTIONS
 * @category Agents
 */
export const DEFAULT_REVIEWER_INSTRUCTIONS = [
  "You review the work of another agent.",
  "- Judge the change against each criterion, and look for what breaks what already worked.",
  "- Write each finding with the file and the line, what goes wrong and how to see it.",
  "- Do not ask for taste.",
].join("\n");

/**
 * @description Every number the agents plugin settings hold
 * @summary `maxDepth`, `maxChildren`, `maxSteps`, `maxTokens` and `maxOutputTokens` feed
 * the team run; `tasksAtOnce` and `reviewRounds` are the defaults of every team that
 * sets none; `stallMinutes` stops a task that shows no activity and `checkMinutes` is how
 * often the program looks at the running tasks; `pullRequestSeconds` is how often the
 * program reads an open pull request; `chainDepth`, `chainRequests`, `chainTurns`,
 * `chainTotal` and `chainFailures` limit the requests agents make to each other from one
 * message of the person. `testCalls` and `testSpend` feed the test
 * bench, each minute for an agent.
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
    fallback: AGENT_DEFAULT_MAX_OUTPUT_TOKENS,
    ceilingEnv: AGENT_OUTPUT_TOKENS_CEILING_ENV,
  },
  tasksAtOnce: { min: 1, max: 12, fallback: 3 },
  reviewRounds: { min: 0, max: 5, fallback: 2 },
  checkMinutes: { min: 1, max: 60, fallback: 5 },
  stallMinutes: { min: 1, max: 240, fallback: 20 },
  chainDepth: { min: 1, max: 10, fallback: 4 },
  chainRequests: { min: 1, max: 200, fallback: 24 },
  chainTurns: { min: 1, max: 500, fallback: 48 },
  chainTotal: { min: 10, max: 5_000, fallback: 300 },
  chainFailures: { min: 1, max: 50, fallback: 5 },
  pullRequestSeconds: { min: 15, max: 3_600, fallback: 30 },
  testCalls: { min: 1, max: 300, fallback: 30, ceilingEnv: "HARNESS__STUDIO__TESTBENCH__MAX_CALLS" },
  testSpend: {
    min: 0.01,
    max: 100,
    fallback: 5,
    ceilingEnv: "HARNESS__STUDIO__TESTBENCH__MAX_SPEND",
    whole: false,
  },
} as const satisfies Record<string, AgentSettingLimit>;

/** One field of {@link AGENTS_SETTINGS_LIMITS}. */
export type AgentsSettingField = keyof typeof AGENTS_SETTINGS_LIMITS;

/** The numeric fields the settings hold, in the order of the table. */
export const AGENTS_SETTINGS_FIELDS = Object.keys(
  AGENTS_SETTINGS_LIMITS
) as AgentsSettingField[];

/**
 * @description Every choice the agents plugin settings hold that is not a number
 * @summary A switch (`worktrees`), an option (`talk`, one of its values), a text
 * (`protectedBranches`, at most its maximum characters) or a template (the instructions of
 * the lead, of an agent on a task and of the reviewer: at most its maximum characters, and
 * blank reads as its default). `followPullRequests` says what the program does when a
 * check fails or somebody comments. Each entry names what it accepts and its default when
 * the row does not hold an accepted value.
 * @const AGENTS_SETTINGS_CHOICES
 * @category Agents
 */
export const AGENTS_SETTINGS_CHOICES = {
  worktrees: { kind: "switch", fallback: true },
  afterMerge: { kind: "option", values: ["remove", "keep-branch", "keep"], fallback: "remove" },
  taskNotices: { kind: "switch", fallback: false },
  talk: { kind: "option", values: ["under", "team", "any"], fallback: "under" },
  followPullRequests: { kind: "option", values: ["fix", "ask", "off"], fallback: "fix" },
  protectedBranches: { kind: "text", max: 500, fallback: "main, master" },
  leadInstructions: { kind: "template", max: 20_000, fallback: DEFAULT_LEAD_INSTRUCTIONS },
  workerInstructions: { kind: "template", max: 20_000, fallback: DEFAULT_WORKER_INSTRUCTIONS },
  reviewerInstructions: { kind: "template", max: 20_000, fallback: DEFAULT_REVIEWER_INSTRUCTIONS },
} as const;

/** One field of {@link AGENTS_SETTINGS_CHOICES}. */
export type AgentsSettingChoice = keyof typeof AGENTS_SETTINGS_CHOICES;

/**
 * @description Values of the choices of the agents settings, as they are stored
 * @summary `worktrees` is a switch, `talk` one of its listed options,
 * `protectedBranches` a text of at most 500 characters and the three instructions are
 * templates of at most 20,000 characters.
 * @interface AgentsSettingsChoices
 * @category Agents
 */
export interface AgentsSettingsChoices {
  worktrees: boolean;
  afterMerge: "remove" | "keep-branch" | "keep";
  taskNotices: boolean;
  talk: "under" | "team" | "any";
  followPullRequests: "fix" | "ask" | "off";
  protectedBranches: string;
  leadInstructions: string;
  workerInstructions: string;
  reviewerInstructions: string;
}

/**
 * @description Whether a value is accepted for a choice of the settings
 * @summary Checks the kind of the field: a boolean for a switch, one of the
 * listed values for an option, a string of at most the maximum characters for a
 * text or a template. A refusal names the field in the caller.
 * @param {AgentsSettingChoice} field - the choice.
 * @param {unknown} value - the value offered for it.
 * @return {boolean} true when the value may be stored.
 * @function acceptsAgentChoice
 * @category Agents
 */
export function acceptsAgentChoice(
  field: AgentsSettingChoice,
  value: unknown
): boolean {
  const def = AGENTS_SETTINGS_CHOICES[field];
  if (def.kind === "switch") return typeof value === "boolean";
  if (def.kind === "option") {
    return typeof value === "string" && (def.values as readonly string[]).includes(value);
  }
  return typeof value === "string" && value.length <= def.max;
}

/**
 * @description The value stored for a choice of the settings
 * @summary A template that is blank, or equal to its default after `trim()` of both, is
 * stored as the empty text, so the default is never kept as a choice of the row. Every
 * other value is given back as it is.
 * @param {AgentsSettingChoice} field - the choice.
 * @param {unknown} value - the value that was accepted for it.
 * @return {unknown} the value to store.
 * @function storedAgentsChoice
 * @category Agents
 */
export function storedAgentsChoice(
  field: AgentsSettingChoice,
  value: unknown
): unknown {
  const def = AGENTS_SETTINGS_CHOICES[field];
  if (def.kind === "template" && typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed.length || trimmed === def.fallback.trim()) return "";
  }
  return value;
}

/**
 * @description Every choice at the value that really holds
 * @summary The stored value when the field accepts it, else its default:
 * `worktrees` on, `talk` only under it, protected branches `main, master`, and a template
 * that is absent or blank reads as its default text.
 * @param {Partial<AgentsSettingsChoices>} [stored] - the stored values.
 * @return {AgentsSettingsChoices} the effective choices.
 * @function effectiveAgentsChoices
 * @category Agents
 */
export function effectiveAgentsChoices(
  stored: Partial<AgentsSettingsChoices> = {}
): AgentsSettingsChoices {
  const worktrees = acceptsAgentChoice("worktrees", stored.worktrees)
    ? (stored.worktrees as boolean)
    : AGENTS_SETTINGS_CHOICES.worktrees.fallback;
  const afterMerge = acceptsAgentChoice("afterMerge", stored.afterMerge)
    ? (stored.afterMerge as "remove" | "keep-branch" | "keep")
    : AGENTS_SETTINGS_CHOICES.afterMerge.fallback;
  const taskNotices = acceptsAgentChoice("taskNotices", stored.taskNotices)
    ? (stored.taskNotices as boolean)
    : AGENTS_SETTINGS_CHOICES.taskNotices.fallback;
  const talk = acceptsAgentChoice("talk", stored.talk)
    ? (stored.talk as "under" | "team" | "any")
    : AGENTS_SETTINGS_CHOICES.talk.fallback;
  const followPullRequests = acceptsAgentChoice(
    "followPullRequests",
    stored.followPullRequests
  )
    ? (stored.followPullRequests as "fix" | "ask" | "off")
    : AGENTS_SETTINGS_CHOICES.followPullRequests.fallback;
  const protectedBranches = acceptsAgentChoice(
    "protectedBranches",
    stored.protectedBranches
  )
    ? (stored.protectedBranches as string)
    : AGENTS_SETTINGS_CHOICES.protectedBranches.fallback;
  const templateOf = (
    field: "leadInstructions" | "workerInstructions" | "reviewerInstructions"
  ): string => {
    const value = stored[field];
    return acceptsAgentChoice(field, value) &&
      typeof value === "string" &&
      value.trim().length
      ? value
      : AGENTS_SETTINGS_CHOICES[field].fallback;
  };
  return {
    worktrees,
    afterMerge,
    taskNotices,
    talk,
    followPullRequests,
    protectedBranches,
    leadInstructions: templateOf("leadInstructions"),
    workerInstructions: templateOf("workerInstructions"),
    reviewerInstructions: templateOf("reviewerInstructions"),
  };
}

/**
 * @description Field name of the switch that opens the question card on an answer that ends with a question
 * @const AGENTS_QUESTION_CARD_FIELD
 * @category Agents
 */
export const AGENTS_QUESTION_CARD_FIELD = "questionCardOnQuestion" as const;

/**
 * @description The values of the agents settings, with the fixed id of the one row
 * @summary What the plugin stores, answers and hands to the core: every field is present and
 * holds the value that really runs. The numbers are the limits; `questionCardOnQuestion` is the
 * switch of the end-of-turn question card, on by default.
 * @interface AgentsSettingsValues
 * @category Agents
 */
export type AgentsSettingsValues = Readonly<{ id: string }> & {
  readonly [K in AgentsSettingField]: number;
} & AgentsSettingsChoices & {
  readonly [AGENTS_QUESTION_CARD_FIELD]: boolean;
};

/**
 * @description Default of every field, with the fixed id of the only row
 * @summary While the row does not exist, these values are what the team run and the test
 * bench use, inside the ceiling of the operator.
 * @const DEFAULT_AGENTS_SETTINGS
 * @category Agents
 */
export const DEFAULT_AGENTS_SETTINGS: AgentsSettingsValues = {
  id: AGENTS_SETTINGS_ID,
  maxDepth: AGENTS_SETTINGS_LIMITS.maxDepth.fallback,
  maxChildren: AGENTS_SETTINGS_LIMITS.maxChildren.fallback,
  maxSteps: AGENTS_SETTINGS_LIMITS.maxSteps.fallback,
  maxTokens: AGENTS_SETTINGS_LIMITS.maxTokens.fallback,
  maxOutputTokens: AGENTS_SETTINGS_LIMITS.maxOutputTokens.fallback,
  tasksAtOnce: AGENTS_SETTINGS_LIMITS.tasksAtOnce.fallback,
  reviewRounds: AGENTS_SETTINGS_LIMITS.reviewRounds.fallback,
  checkMinutes: AGENTS_SETTINGS_LIMITS.checkMinutes.fallback,
  stallMinutes: AGENTS_SETTINGS_LIMITS.stallMinutes.fallback,
  chainDepth: AGENTS_SETTINGS_LIMITS.chainDepth.fallback,
  chainRequests: AGENTS_SETTINGS_LIMITS.chainRequests.fallback,
  chainTurns: AGENTS_SETTINGS_LIMITS.chainTurns.fallback,
  chainTotal: AGENTS_SETTINGS_LIMITS.chainTotal.fallback,
  chainFailures: AGENTS_SETTINGS_LIMITS.chainFailures.fallback,
  pullRequestSeconds: AGENTS_SETTINGS_LIMITS.pullRequestSeconds.fallback,
  testCalls: AGENTS_SETTINGS_LIMITS.testCalls.fallback,
  testSpend: AGENTS_SETTINGS_LIMITS.testSpend.fallback,
  worktrees: AGENTS_SETTINGS_CHOICES.worktrees.fallback,
  afterMerge: AGENTS_SETTINGS_CHOICES.afterMerge.fallback,
  taskNotices: AGENTS_SETTINGS_CHOICES.taskNotices.fallback,
  talk: AGENTS_SETTINGS_CHOICES.talk.fallback,
  followPullRequests: AGENTS_SETTINGS_CHOICES.followPullRequests.fallback,
  protectedBranches: AGENTS_SETTINGS_CHOICES.protectedBranches.fallback,
  leadInstructions: AGENTS_SETTINGS_CHOICES.leadInstructions.fallback,
  workerInstructions: AGENTS_SETTINGS_CHOICES.workerInstructions.fallback,
  reviewerInstructions: AGENTS_SETTINGS_CHOICES.reviewerInstructions.fallback,
  questionCardOnQuestion: true,
};

/**
 * @description Whether a field takes a whole number
 * @param {AgentsSettingField} field - the setting.
 * @return {boolean} true unless the table marks the field as not whole.
 * @function isWholeAgentsSetting
 * @category Agents
 */
function isWholeAgentsSetting(field: AgentsSettingField): boolean {
  return (AGENTS_SETTINGS_LIMITS[field] as AgentSettingLimit).whole !== false;
}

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
    globalThis as typeof globalThis & {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process;
  const parsed = Number(runtime?.env?.[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * @description Highest value a setting accepts
 * @summary The one reader of the operator ceilings: the environment variable of the field
 * when it sets a positive number, else the maximum of the table. Whole-number fields get a
 * whole ceiling; the operator's value wins over every default and every stored row.
 * @param {AgentsSettingField} field - the setting.
 * @return {number} the ceiling of the setting.
 * @function agentsSettingCeiling
 * @category Agents
 */
export function agentsSettingCeiling(field: AgentsSettingField): number {
  const limit: AgentSettingLimit = AGENTS_SETTINGS_LIMITS[field];
  const configured = limit.ceilingEnv
    ? agentsEnvCeiling(limit.ceilingEnv, limit.max)
    : limit.max;
  return isWholeAgentsSetting(field)
    ? Math.max(1, Math.floor(configured))
    : configured;
}

/**
 * @description Value of a setting that really runs, never above the ceiling of the operator
 * @summary The one owner of the rule: the stored value, or the default when it is not a
 * number, cut at {@link agentsSettingCeiling}.
 * @param {AgentsSettingField} field - the setting.
 * @param {number} [value] - the stored value.
 * @return {number} the value to answer and to hand to the core.
 * @function effectiveAgentSetting
 * @category Agents
 */
export function effectiveAgentSetting(
  field: AgentsSettingField,
  value?: number
): number {
  const limit: AgentSettingLimit = AGENTS_SETTINGS_LIMITS[field];
  const stored =
    typeof value === "number" && Number.isFinite(value) ? value : limit.fallback;
  const effective = Math.min(stored, agentsSettingCeiling(field));
  return isWholeAgentsSetting(field) ? Math.floor(effective) : effective;
}

/**
 * @description Every setting at the value that really runs
 * @summary What the settings answer and what reaches the core: each field is the stored
 * value (or its default) cut at the ceiling of the operator.
 * @param {Partial<AgentsSettingsValues> & { id?: string }} [settings] - the stored row.
 * @return {AgentsSettingsValues} the effective values, with the fixed id.
 * @function effectiveAgentsSettings
 * @category Agents
 */
export function effectiveAgentsSettings(
  settings: (Partial<AgentsSettingsValues> & { id?: string }) | undefined = {}
): AgentsSettingsValues {
  const values: Record<string, number | string | boolean> = {
    id: settings.id ?? AGENTS_SETTINGS_ID,
  };
  for (const field of AGENTS_SETTINGS_FIELDS) {
    values[field] = effectiveAgentSetting(field, settings[field]);
  }
  Object.assign(values, effectiveAgentsChoices(settings));
  // A row stored before this field, or a value that is not a boolean, reads the default: on.
  values[AGENTS_QUESTION_CARD_FIELD] =
    typeof settings[AGENTS_QUESTION_CARD_FIELD] === "boolean"
      ? settings[AGENTS_QUESTION_CARD_FIELD]
      : true;
  return values as unknown as AgentsSettingsValues;
}

/**
 * @description Whether a value is accepted for a setting
 * @summary Type, whole-number rule, bounds and the ceiling of the operator in one place. The
 * effective value of a field is always accepted, so saving back what `get` answered never
 * refuses, also when the operator ceiling sits below the minimum of the field.
 * @param {AgentsSettingField} field - the setting.
 * @param {unknown} value - the value offered for it.
 * @return {boolean} true when the value may be stored.
 * @function acceptsAgentSetting
 * @category Agents
 */
export function acceptsAgentSetting(
  field: AgentsSettingField,
  value: unknown
): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (isWholeAgentsSetting(field) && !Number.isInteger(value)) return false;
  const limit: AgentSettingLimit = AGENTS_SETTINGS_LIMITS[field];
  const ceiling = agentsSettingCeiling(field);
  if (value === ceiling) return true;
  return value >= limit.min && value <= ceiling;
}

/**
 * @description What a setting accepts, with its name left to the caller
 * @summary The message a refusal gives, naming the bounds and the ceiling of the operator.
 * @param {AgentsSettingField} field - the setting.
 * @return {string} e.g. `must be a whole number from 1 to 3`.
 * @function agentsSettingRule
 * @category Agents
 */
export function agentsSettingRule(field: AgentsSettingField): string {
  const limit: AgentSettingLimit = AGENTS_SETTINGS_LIMITS[field];
  const kind = isWholeAgentsSetting(field) ? "a whole number" : "a number";
  const ceiling = agentsSettingCeiling(field);
  return `must be ${kind} from ${Math.min(limit.min, ceiling)} to ${ceiling}`;
}

/**
 * @description Whether a field of the agents settings row is known and its value accepted
 * @summary The one check of a save: the numeric limits of `AGENTS_SETTINGS_LIMITS` and the
 * boolean switch of the end-of-turn question card.
 * @param {string} field - the field name of the request.
 * @param {unknown} value - the value offered for it.
 * @return {boolean} true when the field is known and the value may be stored.
 * @function acceptsAgentsSettingField
 * @category Agents
 */
export function acceptsAgentsSettingField(
  field: string,
  value: unknown
): boolean {
  if (field === AGENTS_QUESTION_CARD_FIELD) return typeof value === "boolean";
  return (
    (AGENTS_SETTINGS_FIELDS as readonly string[]).includes(field) &&
    acceptsAgentSetting(field as AgentsSettingField, value)
  );
}

/**
 * @description What a field of the agents settings accepts, with its name left to the caller
 * @param {string} field - the field name.
 * @return {string} e.g. `must be a whole number from 1 to 3`, or `must be true or false`.
 * @function agentsSettingFieldRule
 * @category Agents
 */
export function agentsSettingFieldRule(field: string): string {
  if (field === AGENTS_QUESTION_CARD_FIELD) return "must be true or false";
  return agentsSettingRule(field as AgentsSettingField);
}

/**
 * @description Bounds and count of the rules an agent receives in its initial prompt
 * @summary Named constants beside those of the agents settings: the name and text of one
 * rule, and how many rules may be stored.
 * @const AGENT_RULES_LIMITS
 * @category Agents
 */
export const AGENT_RULES_LIMITS = {
  name: { min: 1, max: 120 },
  text: { min: 1, max: 20_000 },
  count: 200,
} as const;

/**
 * @description Fixed id of the built-in rule that asks with the question card
 * @const AGENT_ASK_USER_RULE_ID
 * @category Agents
 */
export const AGENT_ASK_USER_RULE_ID = "ask-user";

/**
 * @description Default name of the built-in rule that asks with the question card
 * @const AGENT_ASK_USER_RULE_NAME
 * @category Agents
 */
export const AGENT_ASK_USER_RULE_NAME = "Ask with the question card";

/**
 * @description Default text of the built-in rule that asks with the question card
 * @summary The one place that writes this text. It enters the initial prompt only while the
 * question tool is offered, as the fixed prompt section did before it became a rule.
 * @const AGENT_ASK_USER_RULE_TEXT
 * @category Agents
 */
export const AGENT_ASK_USER_RULE_TEXT =
  "When a decision or a clarification of the user is needed, ask with the ask_user tool, with options when there are any. Never ask that question as plain text at the end of an answer.";

/**
 * @description One rule as the core needs it to decide which rules hold in a prompt
 * @interface AgentRuleSnapshot
 * @category Agents
 */
export interface AgentRuleSnapshot {
  /** Rule id. */
  readonly id: string;
  /** Readable name of the rule; absent in a snapshot that only carries the text. */
  readonly name?: string;
  /** Text the prompt receives when the rule holds. */
  readonly text: string;
  /** Whether the rule is on. */
  readonly on: boolean;
  /** Whether the rule holds in every conversation and is ticked in every agent by default. */
  readonly global: boolean;
  /** Whether the rule is the built-in one; it comes first and cannot be deleted. */
  readonly builtin?: boolean;
}

/**
 * @description What an agent stores about rules: only what differs from the default
 * @summary `declined` are the Global rules the agent refused; `selected` are the other
 * rules it took. A rule that is Global holds unless it is in `declined`; one that is not
 * holds only when it is in `selected`. An id of a rule that was deleted is ignored.
 * @interface AgentRuleChoice
 * @category Agents
 */
export interface AgentRuleChoice {
  /** Ids of Global rules the agent refused. */
  readonly declined: readonly string[];
  /** Ids of rules that are not Global the agent took. */
  readonly selected: readonly string[];
}

/**
 * @description The default choice of an agent: every Global rule, no other
 * @const EMPTY_AGENT_RULE_CHOICE
 * @category Agents
 */
export const EMPTY_AGENT_RULE_CHOICE: AgentRuleChoice = {
  declined: [],
  selected: [],
};

function ruleIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
  }
  return out;
}

/**
 * @description Read what an older or stored agent holds as its rule choice
 * @summary Any absent, malformed or foreign value reads as the defaults; ids are trimmed and
 * deduplicated; an id in both lists is a contradiction and is dropped from both so the choice
 * keeps only what differs from the default. Never mutates its input.
 * @param {unknown} value - the stored `rules` field of an agent or snapshot.
 * @return {AgentRuleChoice} the normalized choice.
 * @function agentRuleChoiceOf
 * @category Agents
 */
export function agentRuleChoiceOf(value: unknown): AgentRuleChoice {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { declined: [], selected: [] };
  }
  const record = value as Record<string, unknown>;
  const declined = ruleIdList(record["declined"]);
  const selected = ruleIdList(record["selected"]);
  const both = new Set(declined.filter((id) => selected.includes(id)));
  return {
    declined: declined.filter((id) => !both.has(id)),
    selected: selected.filter((id) => !both.has(id)),
  };
}

/**
 * @description Whether a rule holds for an agent with the given choice
 * @summary An off rule never holds. A Global rule holds unless the agent declined it; a
 * rule that is not Global holds only when the agent selected it. An id present in both lists
 * counts as neither (the default).
 * @param {AgentRuleSnapshot} rule - the rule.
 * @param {AgentRuleChoice} [choice] - the choice of the agent; none means the defaults.
 * @return {boolean} true when the rule enters the prompt of that agent.
 * @function isAgentRuleActive
 * @category Agents
 */
export function isAgentRuleActive(
  rule: AgentRuleSnapshot,
  choice?: AgentRuleChoice
): boolean {
  if (!rule || rule.on !== true) return false;
  const declined = choice?.declined ?? [];
  const selected = choice?.selected ?? [];
  const refused = declined.includes(rule.id) && !selected.includes(rule.id);
  const taken = selected.includes(rule.id) && !declined.includes(rule.id);
  return rule.global ? !refused : taken;
}

/**
 * @description Options of the rule resolution
 * @interface AgentRuleResolveOptions
 * @category Agents
 */
export interface AgentRuleResolveOptions {
  /** Whether the question tool is offered to the turn; false leaves the built-in rule out. */
  readonly askUserOffered?: boolean;
}

/**
 * @description The ordered rule texts that hold for an agent, or for a conversation with none
 * @summary The one rule of every prompt builder: an off rule is skipped, the built-in
 * question rule only holds while the question tool is offered, a Global rule holds unless
 * the agent declined it, and another rule holds only when the agent selected it. Ids of
 * deleted rules and of rules that are off match nothing and are ignored. No rule appears twice.
 * @param {readonly AgentRuleSnapshot[]} rules - the stored rules in their order.
 * @param {AgentRuleChoice} [choice] - the choice of the agent; none means a conversation with none.
 * @param {AgentRuleResolveOptions} [options] - whether the question tool is offered.
 * @return {string[]} the trimmed texts, in the order of the rules.
 * @function resolveAgentRules
 * @category Agents
 */
export function resolveAgentRules(
  rules: readonly AgentRuleSnapshot[],
  choice?: AgentRuleChoice,
  options: AgentRuleResolveOptions = {}
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const rule of rules ?? []) {
    if (!rule || typeof rule.text !== "string" || !rule.text.trim()) continue;
    if (
      rule.id === AGENT_ASK_USER_RULE_ID &&
      options.askUserOffered === false
    ) {
      continue;
    }
    if (!isAgentRuleActive(rule, choice)) continue;
    const text = rule.text.trim();
    if (seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}
