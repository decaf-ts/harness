/**
 * @module harness-agents/ui/testing/fake-transport
 * @description In-memory transport of the agents screen specs.
 * @summary Applies the rules of the server: a patch validates its fields as `AgentProfileService.update`
 * does (the provider/model pairs together, the required name, the limits and the allowed values), a
 * publish asks for a persona, a restore picks a known version and a removal refuses an agent in a
 * team. The settings save checks every field against its bounds. A refusal rejects with a
 * `HarnessError` of the code and text the server gives.
 */
import { vi } from "vitest";
import {
  AGENT_APPROVAL_MODES,
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_NAME,
  AGENT_ASK_USER_RULE_TEXT,
  AGENT_PROFILE_LIMITS,
  AGENT_REPLY_STYLES,
  AGENT_RULES_LIMITS,
  AGENT_TOOLS_MODES,
  AGENTS_QUESTION_CARD_FIELD,
  AGENTS_SETTINGS_CHOICES,
  AGENTS_SETTINGS_FIELDS,
  DEFAULT_AGENTS_SETTINGS,
  HarnessError,
  acceptsAgentChoice,
  acceptsAgentSetting,
  acceptsAgentsSettingField,
  agentsSettingFieldRule,
  agentsSettingRule,
  effectiveAgentsSettings,
  type AgentProfileSnapshot,
  type AgentProfileVersionView,
  type AgentProfileView,
  type AgentTestBenchResult,
  type AgentsSettingChoice,
  type AgentsSettingField,
  type AgentsSettingsValues,
  type CreateAgentProfileRequest,
  type SkillCatalogEntry,
  type UpdateAgentProfileRequest,
} from "@decaf-ts/harness/shared";
import type {
  AgentApprovalAccess,
  AgentRuleView,
  AgentTeamView,
  AgentToolView,
} from "../../shared/contracts.js";

/** What a spec may set up before the screen runs. */
export interface FakeAgentsOptions {
  readonly settings?: AgentsSettingsValues;
  readonly versions?: readonly AgentProfileVersionView[];
  readonly tools?: readonly AgentToolView[];
  readonly skills?: readonly SkillCatalogEntry[];
  readonly teams?: AgentTeamView[];
  readonly rules?: readonly AgentRuleView[];
  readonly approvalAccess?: AgentApprovalAccess;
  readonly newId?: string;
}

const PATCH_FIELDS = new Set([
  "name",
  "role",
  "description",
  "department",
  "persona",
  "replyStyle",
  "provider",
  "model",
  "cheapProvider",
  "cheapModel",
  "fallbackProvider",
  "fallbackModel",
  "reasoningEffort",
  "maxTokens",
  "toolsMode",
  "tools",
  "skills",
  "approvalMode",
  "useMemory",
  "projectInstructions",
  "askCode",
  "instructionsFolder",
  "instructionsFile",
  "memory",
  "handoff",
  "settings",
  "rules",
]);

const CREATE_FIELDS = new Set([...PATCH_FIELDS]);

function refuse(message: string, code = 400): never {
  throw new HarnessError(message, "AgentProfileValidationError", code);
}

function optionalText(value: unknown, field: string, max: number, oneLine = false): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") refuse(`${field} must be a string`);
  if (oneLine && /[\r\n]/.test(value)) refuse(`${field} must be a single line`);
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) refuse(`${field} must be at most ${max} characters`);
  return trimmed;
}

function requiredText(value: unknown, field: string, max: number): string {
  const trimmed = optionalText(value, field, max);
  if (!trimmed) refuse(`${field} must be a non-empty string`);
  return trimmed;
}

function parseReplyStyle(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") refuse("replyStyle must be a string");
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (!AGENT_REPLY_STYLES.includes(trimmed as never)) refuse("replyStyle must be conversational");
  return trimmed;
}

function parseApprovalMode(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !AGENT_APPROVAL_MODES.includes(value.trim() as never))
    refuse("approvalMode must be one of agent, edits, auto or full");
  return value.trim();
}

function parseToolsMode(value: unknown): string {
  if (typeof value !== "string" || !AGENT_TOOLS_MODES.includes(value.trim() as never))
    refuse("toolsMode must be one of all, except or only");
  return value.trim();
}

function parseReasoningEffort(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") refuse("reasoningEffort must be a string");
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (/\s/.test(trimmed)) refuse("reasoningEffort must not contain spaces");
  const max = AGENT_PROFILE_LIMITS.reasoningEffort.max;
  if (trimmed.length > max) refuse(`reasoningEffort must be at most ${max} characters`);
  return trimmed;
}

function parseMaxTokens(value: unknown, ceiling: number): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) refuse("maxTokens must be a whole number");
  if (value < AGENT_PROFILE_LIMITS.maxTokens.min)
    refuse(`maxTokens must be at least ${AGENT_PROFILE_LIMITS.maxTokens.min}`);
  if (value > ceiling) refuse(`maxTokens must be at most ${ceiling}`);
  return value;
}

function parseBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") refuse(`${field} must be a boolean`);
  return value;
}

function parseStringList(value: unknown, field: string, max: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) refuse(`${field} must be an array of strings`);
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") refuse(`${field} must be an array of strings`);
    const trimmed = entry.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
  }
  if (out.length > max) refuse(`${field} must have at most ${max} names`);
  return out;
}

function parseRulesChoice(value: unknown): { declined: string[]; selected: string[] } {
  if (!value || typeof value !== "object" || Array.isArray(value)) refuse("rules must be an object");
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "declined" && key !== "selected") refuse(`rules.${key} is not a recognized field`);
  }
  const list = (field: "declined" | "selected"): string[] =>
    parseStringList(record[field], `rules.${field}`, AGENT_PROFILE_LIMITS.rules.max);
  return { declined: list("declined"), selected: list("selected") };
}

function resolvePair(
  body: Record<string, unknown>,
  providerKey: string,
  modelKey: string,
  currentProvider: string | undefined,
  currentModel: string | undefined
): { provider: string | undefined; model: string | undefined; touched: boolean } {
  const hasProvider = Object.prototype.hasOwnProperty.call(body, providerKey);
  const hasModel = Object.prototype.hasOwnProperty.call(body, modelKey);
  if (!hasProvider && !hasModel) return { provider: currentProvider, model: currentModel, touched: false };
  const provider = hasProvider
    ? optionalText(body[providerKey], providerKey, AGENT_PROFILE_LIMITS.provider.max)
    : optionalText(currentProvider, providerKey, AGENT_PROFILE_LIMITS.provider.max);
  const model = hasModel
    ? optionalText(body[modelKey], modelKey, AGENT_PROFILE_LIMITS.model.max)
    : optionalText(currentModel, modelKey, AGENT_PROFILE_LIMITS.model.max);
  if (provider && !model) refuse(`${modelKey} must be provided together with ${providerKey}`);
  if (!provider && model) refuse(`${providerKey} must be provided together with ${modelKey}`);
  return { provider, model, touched: true };
}

function snapshotOf(row: AgentProfileView): AgentProfileSnapshot {
  return {
    name: row.name,
    role: row.role,
    description: row.description,
    persona: row.persona,
    replyStyle: row.replyStyle,
    provider: row.provider,
    model: row.model,
    cheapProvider: row.cheapProvider,
    cheapModel: row.cheapModel,
    fallbackProvider: row.fallbackProvider,
    fallbackModel: row.fallbackModel,
    reasoningEffort: row.reasoningEffort,
    maxTokens: row.maxTokens,
    toolsMode: row.toolsMode,
    tools: [...(row.tools ?? [])],
    skills: [...(row.skills ?? [])],
    approvalMode: row.approvalMode,
    useMemory: row.useMemory,
    projectInstructions: row.projectInstructions,
    ...(row.askCode !== undefined ? { askCode: row.askCode } : {}),
    instructionsFolder: row.instructionsFolder,
    instructionsFile: row.instructionsFile,
    memory: row.memory,
    handoff: row.handoff,
    settings: row.settings,
    rules: row.rules,
  };
}

function stateOf(row: AgentProfileView): AgentProfileView["state"] {
  if (row.publishedRevision) return (row.revision ?? 0) > row.publishedRevision ? "changed" : "published";
  return row.state === "published" ? "published" : "draft";
}

/**
 * @description In-memory agents transport that applies the rules of the server
 * @summary Changes the `rows` array in place, so a spec can read the stored rows after the page wrote.
 * Every method is a `vi.fn`; a spec replaces one with `mockRejectedValueOnce` to drive a refusal.
 * @param {AgentProfileView[]} rows - the stored agents; updated in place.
 * @param {FakeAgentsOptions} [options] - the lists and answers of the other routes.
 * @return {Record<string, ReturnType<typeof vi.fn>>} the transport spies.
 * @function fakeAgentsTransport
 */
export function fakeAgentsTransport(
  rows: AgentProfileView[],
  options: FakeAgentsOptions = {}
): Record<string, ReturnType<typeof vi.fn>> {
  let settings: AgentsSettingsValues = effectiveAgentsSettings(options.settings ?? DEFAULT_AGENTS_SETTINGS);
  const versions = [...(options.versions ?? [])];
  const teams = options.teams ?? [];
  const rules: AgentRuleView[] = [...(options.rules ?? [])];
  if (!rules.some((rule) => rule.id === AGENT_ASK_USER_RULE_ID)) {
    rules.unshift({
      id: AGENT_ASK_USER_RULE_ID,
      name: AGENT_ASK_USER_RULE_NAME,
      text: AGENT_ASK_USER_RULE_TEXT,
      on: true,
      global: true,
      builtin: true,
    });
  }
  const newId = options.newId ?? "new-agent";
  const write = (id: string, patch: UpdateAgentProfileRequest, create = false): AgentProfileView => {
    for (const key of Object.keys(patch as Record<string, unknown>)) {
      if (!(create ? CREATE_FIELDS : PATCH_FIELDS).has(key)) refuse(`${key} is not a recognized field of an agent profile`);
    }
    const current: AgentProfileView = rows.find((row) => row.id === id) ?? {
      id,
      name: "",
      persona: "",
      model: "",
      tools: [],
      revision: 0,
      createdAt: 0,
      updatedAt: 0,
    };
    const body = patch as Record<string, unknown>;
    const has = (field: keyof UpdateAgentProfileRequest): boolean => Object.prototype.hasOwnProperty.call(patch, field);
    const main = resolvePair(body, "provider", "model", current.provider, current.model);
    const cheap = resolvePair(body, "cheapProvider", "cheapModel", current.cheapProvider, current.cheapModel);
    const fallback = resolvePair(
      body,
      "fallbackProvider",
      "fallbackModel",
      current.fallbackProvider,
      current.fallbackModel
    );
    const next: AgentProfileView = {
      ...current,
      name: has("name")
        ? requiredText(patch.name, "name", AGENT_PROFILE_LIMITS.name.max)
        : create
          ? requiredText(undefined, "name", AGENT_PROFILE_LIMITS.name.max)
          : current.name,
      role: has("role")
        ? optionalText(patch.role, "role", AGENT_PROFILE_LIMITS.role.max, true)
        : current.role,
      description: has("description")
        ? optionalText(patch.description, "description", AGENT_PROFILE_LIMITS.description.max, true)
        : current.description,
      department: has("department")
        ? optionalText(patch.department, "department", AGENT_PROFILE_LIMITS.department.max, true)
        : current.department,
      persona: has("persona")
        ? (optionalText(patch.persona, "persona", AGENT_PROFILE_LIMITS.persona.max) ?? "")
        : current.persona,
      replyStyle: (has("replyStyle") ? parseReplyStyle(patch.replyStyle) : current.replyStyle) as never,
      provider: main.touched ? (main.provider ?? "") : current.provider,
      model: main.touched ? (main.model ?? "") : current.model,
      cheapProvider: cheap.touched ? cheap.provider : current.cheapProvider,
      cheapModel: cheap.touched ? cheap.model : current.cheapModel,
      fallbackProvider: fallback.touched ? fallback.provider : current.fallbackProvider,
      fallbackModel: fallback.touched ? fallback.model : current.fallbackModel,
      reasoningEffort: has("reasoningEffort")
        ? parseReasoningEffort(patch.reasoningEffort)
        : current.reasoningEffort,
      maxTokens: has("maxTokens")
        ? parseMaxTokens(patch.maxTokens, AGENT_PROFILE_LIMITS.maxTokens.max)
        : current.maxTokens,
      toolsMode: has("toolsMode") ? (parseToolsMode(patch.toolsMode) as never) : (current.toolsMode ?? "all"),
      tools: has("tools")
        ? parseStringList(patch.tools, "tools", AGENT_PROFILE_LIMITS.tools.max)
        : [...(current.tools ?? [])],
      skills: has("skills")
        ? parseStringList(patch.skills, "skills", AGENT_PROFILE_LIMITS.skills.max)
        : [...(current.skills ?? [])],
      approvalMode: (has("approvalMode") ? parseApprovalMode(patch.approvalMode) : current.approvalMode) as never,
      useMemory: has("useMemory") ? parseBoolean(patch.useMemory, "useMemory") : (current.useMemory ?? true),
      projectInstructions: has("projectInstructions")
        ? parseBoolean(patch.projectInstructions, "projectInstructions")
        : (current.projectInstructions ?? true),
      askCode: has("askCode")
        ? patch.askCode === null
          ? undefined
          : parseBoolean(patch.askCode, "askCode")
        : current.askCode,
      instructionsFolder: has("instructionsFolder")
        ? optionalText(patch.instructionsFolder, "instructionsFolder", AGENT_PROFILE_LIMITS.instructionsFolder.max)
        : current.instructionsFolder,
      instructionsFile: has("instructionsFile")
        ? optionalText(patch.instructionsFile, "instructionsFile", AGENT_PROFILE_LIMITS.instructionsFile.max)
        : current.instructionsFile,
      memory: has("memory")
        ? optionalText(patch.memory, "memory", AGENT_PROFILE_LIMITS.memory.max)
        : current.memory,
      handoff: has("handoff")
        ? optionalText(patch.handoff, "handoff", AGENT_PROFILE_LIMITS.handoff.max)
        : current.handoff,
      rules: has("rules") ? parseRulesChoice(patch.rules) : current.rules,
      revision: create ? 0 : (current.revision ?? 0) + 1,
      createdAt: create ? 1 : current.createdAt,
      updatedAt: create ? 1 : 2,
    };
    next.state = stateOf(next);
    if (next.revision === 0) next.state = "draft";
    const index = rows.findIndex((row) => row.id === id);
    if (index >= 0) rows[index] = next;
    else rows.push(next);
    return { ...next };
  };
  const teamsSpy = vi.fn(async () => [...teams]);
  const transport: Record<string, ReturnType<typeof vi.fn>> = {
    list: vi.fn(async () => rows.map((row) => ({ ...row }))),
    create: vi.fn(async (body: CreateAgentProfileRequest) => write(newId, body, true)),
    update: vi.fn(async (id: string, body: UpdateAgentProfileRequest) => {
      if (!rows.some((row) => row.id === id))
        throw new HarnessError(`Agent "${id}" was not found`, "AgentProfileNotFoundError", 404);
      return write(id, body);
    }),
    remove: vi.fn(async (id: string) => {
      const using = (await teamsSpy()).filter(
        (team: AgentTeamView) =>
          team.reviewerAgentId === id ||
          (team.nodes ?? []).some(
            (node) => node.agentProfileId === id || node.reviewerAgentId === id
          )
      );
      if (using.length) {
        const names = using.map((team: AgentTeamView) => team.name?.trim() || team.id).join(", ");
        throw new HarnessError(`Agent ${id} is used by a team: ${names}`, "AgentProfileInUseError", 409);
      }
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
      return { id, removed: true };
    }),
    publish: vi.fn(async (id: string) => {
      const row = rows.find((entry) => entry.id === id);
      if (!row) throw new HarnessError(`Agent "${id}" was not found`, "AgentProfileNotFoundError", 404);
      if (!row.persona.trim())
        throw new HarnessError(
          `Agent "${row.id}" is invalid and cannot be published`,
          "AgentProfileValidationError",
          422
        );
      const revision = Math.max(row.revision ?? 0, row.publishedRevision ?? 0) + 1;
      const version: AgentProfileVersionView = {
        id: `${id}:v${revision}`,
        agentProfileId: id,
        revision,
        contentHash: `hash${revision}`,
        snapshot: snapshotOf(row),
        createdAt: 2,
      };
      versions.push(version);
      rows[rows.indexOf(row)] = {
        ...row,
        revision,
        publishedRevision: revision,
        publishedAt: 2,
        state: "published",
      };
      return { ...version };
    }),
    versions: vi.fn(async (id: string) => versions.filter((entry) => entry.agentProfileId === id).map((entry) => ({ ...entry }))),
    restore: vi.fn(async (id: string, revision: number) => {
      const index = rows.findIndex((row) => row.id === id);
      if (index < 0) throw new HarnessError(`Agent "${id}" was not found`, "AgentProfileNotFoundError", 404);
      const version = versions.find((entry) => entry.agentProfileId === id && entry.revision === revision);
      if (!version) throw new HarnessError(`Version ${revision} was not found`, "AgentProfileVersionNotFoundError", 404);
      const next: AgentProfileView = {
        ...rows[index],
        ...version.snapshot,
        revision: Math.max(rows[index].revision ?? 0, rows[index].publishedRevision ?? 0) + 1,
        updatedAt: 2,
      };
      next.state = stateOf(next);
      rows[index] = next;
      return { ...next };
    }),
    pause: vi.fn(async (id: string, reason?: unknown) => {
      const row = rows.find((entry) => entry.id === id);
      if (!row) throw new HarnessError(`Agent "${id}" was not found`, "AgentProfileNotFoundError", 404);
      const text = optionalText(reason, "reason", 500) ?? "";
      const next: AgentProfileView = {
        ...row,
        paused: { reason: text, since: row.paused?.since ?? 3 },
      };
      rows[rows.indexOf(row)] = next;
      return { ...next };
    }),
    resume: vi.fn(async (id: string) => {
      const row = rows.find((entry) => entry.id === id);
      if (!row) throw new HarnessError(`Agent "${id}" was not found`, "AgentProfileNotFoundError", 404);
      const next = { ...row };
      delete next.paused;
      rows[rows.indexOf(row)] = next;
      return { ...next };
    }),
    test: vi.fn(async (id: string): Promise<AgentTestBenchResult> => ({
      agentProfileId: id,
      provider: "openai",
      model: "gpt-5",
      output: "ok",
      inputTokens: 1,
      outputTokens: 1,
      totalCost: 0,
      currency: "USD",
    })),
    tools: vi.fn(async () => [...(options.tools ?? [])]),
    skills: vi.fn(async () => [...(options.skills ?? [])]),
    teams: teamsSpy,
    settings: vi.fn(async () => ({ ...settings })),
    saveSettings: vi.fn(async (patch: Partial<AgentsSettingsValues> & { id?: string }) => {
      for (const [field, value] of Object.entries(patch)) {
        if (field === "id") {
          if (value !== DEFAULT_AGENTS_SETTINGS.id)
            throw new HarnessError(`Unknown field "${field}"`, "BadRequestError", 400);
          continue;
        }
        if (field === AGENTS_QUESTION_CARD_FIELD) {
          if (!acceptsAgentsSettingField(field, value))
            throw new HarnessError(
              `${field} ${agentsSettingFieldRule(field)}`,
              "BadRequestError",
              400
            );
          continue;
        }
        if ((AGENTS_SETTINGS_FIELDS as string[]).includes(field)) {
          if (!acceptsAgentSetting(field as AgentsSettingField, value))
            throw new HarnessError(
              `${field} ${agentsSettingRule(field as AgentsSettingField)}`,
              "BadRequestError",
              400
            );
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(AGENTS_SETTINGS_CHOICES, field)) {
          if (!acceptsAgentChoice(field as AgentsSettingChoice, value))
            throw new HarnessError(`${field} is not an accepted value`, "BadRequestError", 400);
          continue;
        }
        throw new HarnessError(`Unknown field "${field}"`, "BadRequestError", 400);
      }
      settings = effectiveAgentsSettings({ ...settings, ...patch });
      return { ...settings };
    }),
    rules: vi.fn(async () => rules.map((rule) => ({ ...rule }))),
    createRule: vi.fn(async (body: { name: string; text: string }) => {
      const name = requiredText(body?.name, "name", AGENT_RULES_LIMITS.name.max);
      const text = requiredText(body?.text, "text", AGENT_RULES_LIMITS.text.max);
      if (rules.length >= AGENT_RULES_LIMITS.count)
        throw new HarnessError(`At most ${AGENT_RULES_LIMITS.count} rules may be stored`, "BadRequestError", 400);
      const rule: AgentRuleView = {
        id: `rule-${rules.length + 1}`,
        name,
        text,
        on: true,
        global: false,
        builtin: false,
      };
      rules.push(rule);
      return { ...rule };
    }),
    updateRule: vi.fn(async (id: string, body: Record<string, unknown>) => {
      const index = rules.findIndex((rule) => rule.id === id);
      if (index < 0) throw new HarnessError(`Rule "${id}" was not found`, "NotFoundError", 404);
      const current = rules[index];
      const next: AgentRuleView = {
        ...current,
        name: Object.prototype.hasOwnProperty.call(body, "name")
          ? requiredText(body["name"], "name", AGENT_RULES_LIMITS.name.max)
          : current.name,
        text: Object.prototype.hasOwnProperty.call(body, "text")
          ? requiredText(body["text"], "text", AGENT_RULES_LIMITS.text.max)
          : current.text,
        on: Object.prototype.hasOwnProperty.call(body, "on")
          ? parseBoolean(body["on"], "on")
          : current.on,
        global: Object.prototype.hasOwnProperty.call(body, "global")
          ? parseBoolean(body["global"], "global")
          : current.global,
      };
      rules[index] = next;
      return { ...next };
    }),
    deleteRule: vi.fn(async (id: string) => {
      if (id === AGENT_ASK_USER_RULE_ID)
        throw new HarnessError("The built-in rule cannot be deleted", "BadRequestError", 400);
      const index = rules.findIndex((rule) => rule.id === id);
      if (index < 0) throw new HarnessError(`Rule "${id}" was not found`, "NotFoundError", 404);
      rules.splice(index, 1);
      return { id, removed: true };
    }),
    restoreRule: vi.fn(async (id: string) => {
      if (id !== AGENT_ASK_USER_RULE_ID)
        throw new HarnessError("Only the built-in rule has a default text", "BadRequestError", 400);
      const index = rules.findIndex((rule) => rule.id === id);
      const next: AgentRuleView = { ...rules[index], text: AGENT_ASK_USER_RULE_TEXT };
      rules[index] = next;
      return { ...next };
    }),
    approvalAccess: vi.fn(async () => options.approvalAccess ?? { secret: null }),
  };
  return transport;
}
