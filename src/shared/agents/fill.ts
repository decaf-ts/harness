/**
 * @module shared/agents/fill
 * @description Fill of an older agent row or version snapshot with the meaning of the newer fields.
 * @summary Pure: what an older row lacks is filled where it is read, so stored data needs no copy.
 */
import {
  AGENT_APPROVAL_MODES,
  AGENT_REPLY_STYLES,
  AGENT_TOOLS_MODES,
  agentRuleChoiceOf,
} from "./limits";
import type {
  AgentApprovalMode,
  AgentModelRoute,
  AgentProfileFillInput,
  AgentProfileSnapshot,
  AgentReplyStyle,
  AgentToolsMode,
} from "./types";

/**
 * @description Optional defaults the fill applies to a reserve without a provider
 * @interface AgentProfileFillDefaults
 * @category Agents
 */
export interface AgentProfileFillDefaults {
  /** Default provider of the application, used when neither the reserve nor the agent names one. */
  defaultProvider?: string;
}

function clean(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    const text = clean(entry);
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

function wholeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1
    ? value
    : undefined;
}

function toolsModeOf(value: unknown): AgentToolsMode {
  return AGENT_TOOLS_MODES.includes(value as AgentToolsMode)
    ? (value as AgentToolsMode)
    : "only";
}

function replyStyleOf(value: unknown): AgentReplyStyle | undefined {
  return AGENT_REPLY_STYLES.includes(value as AgentReplyStyle)
    ? (value as AgentReplyStyle)
    : undefined;
}

function approvalModeOf(value: unknown): AgentApprovalMode | undefined {
  return AGENT_APPROVAL_MODES.includes(value as AgentApprovalMode)
    ? (value as AgentApprovalMode)
    : undefined;
}

/**
 * @description Fill an older row or snapshot with the defaults of the current shape
 * @summary Applies the rules of the switch of source: no `toolsMode` reads `only`; a
 * reserve model with no provider takes the provider of the agent (or `defaultProvider`);
 * `settings.maxTokens`, when it is a whole number, becomes `maxTokens`; every other
 * missing field takes its default; `rules` reads as the defaults (every Global rule, no
 * other) when absent or malformed. Never mutates its input.
 * @param {AgentProfileFillInput} input - the stored row, version snapshot or request content.
 * @param {AgentProfileFillDefaults} [defaults] - optional defaults for a reserve without a provider.
 * @return {AgentProfileSnapshot} the filled content.
 * @function fillAgentProfile
 * @category Agents
 */
export function fillAgentProfile(
  input: AgentProfileFillInput,
  defaults: AgentProfileFillDefaults = {}
): AgentProfileSnapshot {
  const provider = clean(input.provider);
  const model = clean(input.model) ?? "";
  const defaultProvider = clean(defaults.defaultProvider);
  const cheapModel = clean(input.cheapModel);
  const cheapProvider = cheapModel
    ? clean(input.cheapProvider) ?? provider ?? defaultProvider
    : undefined;
  const fallbackModel = clean(input.fallbackModel);
  const fallbackProvider = fallbackModel
    ? clean(input.fallbackProvider) ?? provider ?? defaultProvider
    : undefined;
  const settings =
    input.settings && typeof input.settings === "object" && !Array.isArray(input.settings)
      ? input.settings
      : undefined;
  const maxTokens =
    wholeNumber(input.maxTokens) ?? wholeNumber(settings?.["maxTokens"]);
  const instructionsFolder = clean(input.instructionsFolder);
  const instructionsFile = clean(input.instructionsFile);
  return {
    name: clean(input.name) ?? "",
    role: clean(input.role) ?? "",
    description: clean(input.description),
    persona: typeof input.persona === "string" ? input.persona : "",
    replyStyle: replyStyleOf(input.replyStyle),
    provider: provider ?? "",
    model,
    cheapProvider,
    cheapModel,
    fallbackProvider,
    fallbackModel,
    reasoningEffort: clean(input.reasoningEffort),
    maxTokens,
    toolsMode: toolsModeOf(input.toolsMode),
    tools: stringList(input.tools),
    skills: stringList(input.skills),
    approvalMode: approvalModeOf(input.approvalMode),
    useMemory:
      typeof input.useMemory === "boolean" ? input.useMemory : true,
    ...(typeof input.askCode === "boolean" ? { askCode: input.askCode } : {}),
    projectInstructions:
      typeof input.projectInstructions === "boolean"
        ? input.projectInstructions
        : true,
    ...(instructionsFolder ? { instructionsFolder } : {}),
    ...(instructionsFile ? { instructionsFile } : {}),
    memory: clean(input.memory),
    handoff: clean(input.handoff),
    settings,
    rules: agentRuleChoiceOf(input.rules),
  };
}

/**
 * @description Resolve the main route of a filled agent
 * @summary A named pair is kept as stored; an empty pair (or a model with no provider)
 * follows the default selection given. Never mutates its input.
 * @param {AgentProfileSnapshot} content - the filled content.
 * @param {AgentModelRoute} fallback - the default route of the application at that moment.
 * @return {AgentModelRoute} the provider and model to use.
 * @function resolveAgentRoute
 * @category Agents
 */
export function resolveAgentRoute(
  content: Pick<AgentProfileSnapshot, "provider" | "model">,
  fallback: AgentModelRoute
): AgentModelRoute {
  const provider = clean(content.provider);
  const model = clean(content.model);
  if (provider && model) return { provider, model };
  if (!provider && !model) return { ...fallback };
  return {
    provider: provider ?? fallback.provider,
    model: model ?? fallback.model,
  };
}

/**
 * @description The reserves of a filled agent, in the order they are tried
 * @summary Cheaper first, then fallback, each a complete provider and model pair.
 * @param {AgentProfileSnapshot} content - the filled content.
 * @return {AgentModelRoute[]} the complete reserves.
 * @function agentReserves
 * @category Agents
 */
export function agentReserves(
  content: Pick<
    AgentProfileSnapshot,
    "cheapProvider" | "cheapModel" | "fallbackProvider" | "fallbackModel"
  >
): AgentModelRoute[] {
  const reserves: AgentModelRoute[] = [];
  const cheapProvider = clean(content.cheapProvider);
  const cheapModel = clean(content.cheapModel);
  if (cheapProvider && cheapModel) {
    reserves.push({ provider: cheapProvider, model: cheapModel });
  }
  const fallbackProvider = clean(content.fallbackProvider);
  const fallbackModel = clean(content.fallbackModel);
  if (fallbackProvider && fallbackModel) {
    reserves.push({ provider: fallbackProvider, model: fallbackModel });
  }
  return reserves;
}
