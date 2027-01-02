import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { LlmServiceLike } from "../agent/AgentLoopService";
import type { WorkflowCostSink } from "../workflow/executor";
import type { LlmRequest, LlmResponse } from "../llm/interfaces";
import type { LlmSelection } from "../ai/models";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import {
  isForbiddenWorkspaceRoot,
  isSameOrInside,
} from "../workspace/paths";
import {
  composeInstructions,
  readInstructionsFolder,
  type InstructionsFolderContent,
} from "./instructionsFolder";
import {
  AGENT_APPROVAL_MODES,
  AGENT_PROFILE_LIMITS,
  AGENT_REPLY_STYLES,
  AGENT_TOOLS_MODES,
  AgentProfile,
  agentCallName,
  agentRuleChoiceOf,
  agentCallNames,
  agentOutputLimit,
  agentOutputTokensCeiling,
  agentReserves,
  agentsSettingCeiling,
  effectiveAgentSetting,
  composeAgentSystemPrompt,
  EMPTY_AGENT_RULE_CHOICE,
  fillAgentProfile,
  type AgentRuleChoice,
  resolveAgentRoute,
  type AgentApprovalMode,
  type AgentModelRoute,
  type AgentPause,
  type AgentProfileFillInput,
  type AgentProfileSnapshot,
  type AgentProfileState,
  type AgentProfileVersionView,
  type AgentProfileView,
  type AgentReplyStyle,
  type AgentRuntime,
  type AgentTestBenchRequest,
  type AgentTestBenchResult,
  type AgentToolsMode,
  type CreateAgentProfileRequest,
  type UpdateAgentProfileRequest,
} from "../../../shared/agents";
import {
  AgentProfileConflictError,
  AgentProfileNotFoundError,
  AgentProfileValidationError,
  AgentProfileVersionNotFoundError,
  StudioError,
} from "./errors";
import { AgentProfileVersion } from "./models";

/**
 * @description Optional collaborators for a {@link AgentProfileService.testBench} run.
 * @summary Lets callers inject a specific LLM seam and cost sink instead of
 * resolving the registered `harness-llm` / `harness-cost` services, which is
 * what the tests use to observe token and spend accounting deterministically.
 * @interface AgentTestBenchOverrides
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface AgentTestBenchOverrides {
  llm?: LlmServiceLike;
  cost?: WorkflowCostSink;
}

const PROFILE_REQUEST_FIELDS = new Set([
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

function hasField(body: Record<string, unknown>, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, field);
}

function assertKnownRequestFields(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new StudioError("An agent request must be an object");
  }
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!PROFILE_REQUEST_FIELDS.has(key)) {
      throw new StudioError(
        `${key} is not a recognized field of an agent profile`
      );
    }
  }
  return record;
}

function parseOptionalText(
  value: unknown,
  field: string,
  max: number,
  oneLine = false
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new StudioError(`${field} must be a string`);
  }
  if (oneLine && /[\r\n]/.test(value)) {
    throw new StudioError(`${field} must be a single line`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new StudioError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function parseRequiredText(
  value: unknown,
  field: string,
  max: number
): string {
  const trimmed = parseOptionalText(value, field, max);
  if (!trimmed) throw new StudioError(`${field} must be a non-empty string`);
  return trimmed;
}

function parseReplyStyle(value: unknown): AgentReplyStyle | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new StudioError("replyStyle must be a string");
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (!AGENT_REPLY_STYLES.includes(trimmed as AgentReplyStyle)) {
    throw new StudioError("replyStyle must be conversational");
  }
  return trimmed as AgentReplyStyle;
}

function parseApprovalMode(value: unknown): AgentApprovalMode | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (
    typeof value !== "string" ||
    !AGENT_APPROVAL_MODES.includes(value.trim() as AgentApprovalMode)
  ) {
    throw new StudioError(
      "approvalMode must be one of agent, edits, auto or full"
    );
  }
  return value.trim() as AgentApprovalMode;
}

function parseToolsMode(value: unknown): AgentToolsMode {
  if (
    typeof value !== "string" ||
    !AGENT_TOOLS_MODES.includes(value.trim() as AgentToolsMode)
  ) {
    throw new StudioError("toolsMode must be one of all, except or only");
  }
  return value.trim() as AgentToolsMode;
}

function parseReasoningEffort(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new StudioError("reasoningEffort must be a string");
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (/\s/.test(trimmed)) {
    throw new StudioError("reasoningEffort must not contain spaces");
  }
  const max = AGENT_PROFILE_LIMITS.reasoningEffort.max;
  if (trimmed.length > max) {
    throw new StudioError(`reasoningEffort must be at most ${max} characters`);
  }
  return trimmed;
}

function parseMaxTokens(value: unknown, ceiling: number): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new StudioError("maxTokens must be a whole number");
  }
  if (value < AGENT_PROFILE_LIMITS.maxTokens.min) {
    throw new StudioError(
      `maxTokens must be at least ${AGENT_PROFILE_LIMITS.maxTokens.min}`
    );
  }
  if (value > ceiling) {
    throw new StudioError(`maxTokens must be at most ${ceiling}`);
  }
  return value;
}

function parseBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw new StudioError(`${field} must be a boolean`);
  }
  return value;
}

/**
 * @description Parse an optional flag where `null` clears it
 * @summary `undefined` and `null` both mean no value stored; anything else must be a boolean.
 * @param {unknown} value - the raw request value.
 * @param {string} field - the field name, for the error text.
 * @returns {boolean | undefined} the boolean, or undefined when cleared.
 * @function parseOptionalBoolean
 * @category Studio
 */
function parseOptionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === null || value === undefined) return undefined;
  return parseBoolean(value, field);
}

function parseStringList(
  value: unknown,
  field: string,
  max: number
): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new StudioError(`${field} must be an array of strings`);
  }
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      throw new StudioError(`${field} must be an array of strings`);
    }
    const trimmed = entry.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
  }
  if (out.length > max) {
    throw new StudioError(`${field} must have at most ${max} names`);
  }
  return out;
}

/**
 * @description Validate the instructions folder sent to create or update an agent
 * @summary Absolute, at most the persona folder limit, and not in a place that
 * {@link isForbiddenWorkspaceRoot} refuses (asked of the real path when the
 * folder exists). `null` and an empty text clear the field.
 * @param {unknown} value - the incoming `instructionsFolder`.
 * @return {Promise<string | undefined>} the trimmed path, or `undefined` when cleared.
 * @throws {StudioError} with `instructionsFolder` at the start of the message.
 * @function parseInstructionsFolder
 * @category Studio
 */
async function parseInstructionsFolder(
  value: unknown
): Promise<string | undefined> {
  const text = parseOptionalText(
    value,
    "instructionsFolder",
    AGENT_PROFILE_LIMITS.instructionsFolder.max
  );
  if (!text) return undefined;
  if (!isAbsolute(text)) {
    throw new StudioError("instructionsFolder must be an absolute path");
  }
  let real: string;
  try {
    real = await realpath(text);
  } catch {
    real = resolve(text);
  }
  if (isForbiddenWorkspaceRoot(real)) {
    throw new StudioError(
      "instructionsFolder is in a protected place and cannot be read"
    );
  }
  return text;
}

/**
 * @description Validate the instructions file sent to create or update an agent
 * @summary A relative name that stays inside the folder and is at most the
 * file limit. `null` and an empty text clear the field.
 * @param {unknown} value - the incoming `instructionsFile`.
 * @param {string} [folder] - the instructions folder of the agent, when it has one.
 * @return {string | undefined} the trimmed name, or `undefined` when cleared.
 * @throws {StudioError} with `instructionsFile` at the start of the message.
 * @function parseInstructionsFile
 * @category Studio
 */
function parseInstructionsFile(
  value: unknown,
  folder?: string
): string | undefined {
  const text = parseOptionalText(
    value,
    "instructionsFile",
    AGENT_PROFILE_LIMITS.instructionsFile.max
  );
  if (!text) return undefined;
  if (isAbsolute(text)) {
    throw new StudioError(
      "instructionsFile must be a name inside the instructions folder"
    );
  }
  if (text.split(/[\\/]/).includes("..")) {
    throw new StudioError(
      "instructionsFile must stay inside the instructions folder"
    );
  }
  if (folder) {
    const root = resolve(folder);
    const target = resolve(root, text);
    if (target === root || !isSameOrInside(root, target)) {
      throw new StudioError(
        "instructionsFile must stay inside the instructions folder"
      );
    }
  }
  return text;
}

function parseAgentRuleChoice(value: unknown): AgentRuleChoice {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new StudioError("rules must be an object");
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "declined" && key !== "selected") {
      throw new StudioError(`rules.${key} is not a recognized field`);
    }
  }
  const list = (field: "declined" | "selected"): string[] =>
    parseStringList(
      record[field],
      `rules.${field}`,
      AGENT_PROFILE_LIMITS.rules.max
    );
  return agentRuleChoiceOf({
    declined: list("declined"),
    selected: list("selected"),
  });
}

function resolvePair(
  body: Record<string, unknown>,
  providerKey: string,
  modelKey: string,
  currentProvider: string | undefined,
  currentModel: string | undefined
): { provider: string | undefined; model: string | undefined; touched: boolean } {
  const hasProvider = hasField(body, providerKey);
  const hasModel = hasField(body, modelKey);
  if (!hasProvider && !hasModel) {
    return { provider: currentProvider, model: currentModel, touched: false };
  }
  const provider = hasProvider
    ? parseOptionalText(
        body[providerKey],
        providerKey,
        AGENT_PROFILE_LIMITS.provider.max
      )
    : parseOptionalText(
        currentProvider,
        providerKey,
        AGENT_PROFILE_LIMITS.provider.max
      );
  const model = hasModel
    ? parseOptionalText(
        body[modelKey],
        modelKey,
        AGENT_PROFILE_LIMITS.model.max
      )
    : parseOptionalText(
        currentModel,
        modelKey,
        AGENT_PROFILE_LIMITS.model.max
      );
  if (provider && !model) {
    throw new StudioError(`${modelKey} must be provided together with ${providerKey}`);
  }
  if (!provider && model) {
    throw new StudioError(`${providerKey} must be provided together with ${modelKey}`);
  }
  return { provider, model, touched: true };
}

const REDACTED_SETTING = "[redacted]";

const SECRET_SETTING_KEY =
  /(api[-_]?key|access[-_]?key|private[-_]?key|signing[-_]?key|encryption[-_]?key|master[-_]?key|client[-_]?key|app[-_]?key|key$|secret|token|pass(?:word|wd|phrase)|credential|auth(?:entication|orization)?|bearer|jwt|dsn|connection[-_]?string|cookie)/i;

const FORBIDDEN_SETTING_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

const REDACTION_MAX_DEPTH = 20;

/**
 * @description Recursively redact secret-looking keys in a settings value.
 * @summary Walks plain objects and arrays, replacing any value whose key matches
 * {@link SECRET_SETTING_KEY} with `"[redacted]"`. Drops the prototype-polluting
 * keys `__proto__`/`constructor`/`prototype`, stops at `REDACTION_MAX_DEPTH`
 * (20) and detects reference cycles so a self-referential subtree cannot loop.
 * @param {any} value - the value to redact.
 * @param {number} [depth] - current recursion depth.
 * @param {WeakSet<object>} [ancestors] - objects on the current path.
 * @returns {any} a redacted copy of the value.
 * @function redactSettingsValue
 * @category Studio
 */
function redactSettingsValue(
  value: any,
  depth = 0,
  ancestors: WeakSet<object> = new WeakSet()
): any {
  if (value === null || typeof value !== "object") return value;
  if (depth > REDACTION_MAX_DEPTH) return REDACTED_SETTING;
  if (ancestors.has(value)) return REDACTED_SETTING;
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((entry) =>
        redactSettingsValue(entry, depth + 1, ancestors)
      );
    }
    const out: Record<string, any> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (FORBIDDEN_SETTING_KEYS.has(key)) continue;
      out[key] = SECRET_SETTING_KEY.test(key)
        ? REDACTED_SETTING
        : redactSettingsValue(entry, depth + 1, ancestors);
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

/**
 * @description Validate and redact a settings object supplied by a request.
 * @summary Returns `undefined` for `null`/`undefined`, throws `StudioError` for
 * a non-object or array, and otherwise returns a redacted copy.
 * @param {unknown} value - the incoming `settings` value.
 * @param {string} [field] - field name used in the error message.
 * @returns {Record<string, any>|undefined} the redacted settings.
 * @throws {StudioError} when `value` is not a plain object.
 * @function sanitizeSettings
 * @category Studio
 */
function sanitizeSettings(
  value: unknown,
  field = "settings"
): Record<string, any> | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new StudioError(`${field} must be an object`);
  }
  return redactSettingsValue(value);
}

/**
 * @description Redact an already-persisted settings object for a response.
 * @summary Returns the input unchanged when falsey, otherwise a redacted copy;
 * used on every view and published snapshot so secrets never leave the service.
 * @param {Record<string, any>|undefined} value - the stored settings.
 * @returns {Record<string, any>|undefined} the redacted settings.
 * @function redactSettings
 * @category Studio
 */
function redactSettings(
  value: Record<string, any> | undefined
): Record<string, any> | undefined {
  if (!value) return value;
  return redactSettingsValue(value);
}

const TEST_BENCH_WINDOW_MS = 60_000;

/** The revision that names the draft of now; a published one starts at 1. */
const AGENT_DRAFT_REVISION = 0;

const TEST_BENCH_MAX_CALLS = agentsSettingCeiling("testCalls");

const TEST_BENCH_MAX_SPEND = agentsSettingCeiling("testSpend");

function hashProfile(snapshot: AgentProfileSnapshot): string {
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

function tryService<T>(key: string): T | undefined {
  try {
    return Service.get<any>(key) as T;
  } catch {
    return undefined;
  }
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        !!block && typeof block === "object"
    )
    .map((block) => block.text ?? "")
    .join("");
}

function sameContent(
  left: AgentProfileSnapshot,
  right: AgentProfileSnapshot
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * @description CRUD, versioning, runtime resolution and test-bench execution for agent profiles.
 * @summary Manages {@link AgentProfile} definitions and their immutable
 * {@link AgentProfileVersion} publish snapshots. Every view and published
 * snapshot runs `settings` through the redaction pass, so secret-looking keys
 * (`apiKey`, `token`, `password`, `authorization`, ...) never leave the service
 * and prototype-polluting keys are dropped. `runtimeOf` is the one answer to
 * what an agent is when it runs (published version, or draft; an empty route
 * follows the default of the application at that moment). The test bench is
 * guarded by a per-agent rolling window that enforces call and spend ceilings
 * ({@link AgentProfileService.configureTestBenchLimits}).
 * @class AgentProfileService
 * @extends Service
 * @category Studio
 * @memberOf module:harness/core/studio
 */
@service("harness-agent-profiles")
export class AgentProfileService extends Service {
  private profileRepo?: ModelService<AgentProfile>;
  private versionRepo?: ModelService<AgentProfileVersion>;
  private readonly agentLocks = new Map<string, Promise<void>>();
  private readonly changeListeners = new Set<() => void | Promise<void>>();
  private readonly pauseListeners = new Set<(id: string, paused: boolean) => void>();
  /** Conversations already warned that their instructions folder could not be read. */
  private readonly folderWarnings = new Set<string>();
  private readonly testBenchLedger = new Map<
    string,
    Array<{ at: number; cost: number }>
  >();
  private readonly testBenchLimits = {
    windowMs: TEST_BENCH_WINDOW_MS,
    maxCalls: TEST_BENCH_MAX_CALLS,
    maxSpend: TEST_BENCH_MAX_SPEND,
  };
  private teamSkillsSource?:
    | ((
        sessionId: string,
        ...args: MaybeContextualArg<any>
      ) => Promise<readonly string[]>)
    | undefined;
  private openWorkSource?: (agentId: string) => Promise<string[]>;

  constructor() {
    super();
  }

  /**
   * @description Give the service the source of the skills of a team
   * @summary One source at a time: a new one replaces the previous. In
   * {@link skillsForSession}, an agent with no list still answers `undefined`; one
   * with a list answers its list and the ones the source gives for that
   * conversation. A conversation the source gives nothing for keeps its list.
   * @param {function(string, ...MaybeContextualArg<any>): Promise<readonly string[]>} source - answers the skills of the team of a conversation.
   * @returns {function(): void} stops the source.
   * @category Studio
   */
  useTeamSkills(
    source: (
      sessionId: string,
      ...args: MaybeContextualArg<any>
    ) => Promise<readonly string[]>
  ): () => void {
    this.teamSkillsSource = source;
    return () => {
      if (this.teamSkillsSource === source) this.teamSkillsSource = undefined;
    };
  }

  /**
   * @description Give the service the source of the open work of an agent
   * @summary One source at a time: a new one replaces the previous. {@link remove}
   * refuses an agent whose source answers any title, naming them. The disposer puts
   * back none when this source is still the current one.
   * @param {function(string): Promise<string[]>} read - answers the titles of the open work of an agent.
   * @returns {function(): void} stops the source.
   * @category Studio
   */
  useOpenWork(read: (agentId: string) => Promise<string[]>): () => void {
    this.openWorkSource = read;
    return () => {
      if (this.openWorkSource === read) this.openWorkSource = undefined;
    };
  }

  /**
   * @description Override the test-bench rate and spend ceilings.
   * @summary Adjusts the in-process ceiling used by {@link testBench}; omitted
   * fields keep their current value. Defaults come from
   * `HARNESS__STUDIO__TESTBENCH__MAX_CALLS` (calls per window) and
   * `HARNESS__STUDIO__TESTBENCH__MAX_SPEND` (spend per window) through the one
   * table of `src/shared/agents`, falling back to 30 calls and 5 spend units over
   * a 60s window. A given value is cut at the ceiling of the operator, so no
   * caller reaches above it. Exceeding either ceiling raises a 429 `StudioError`.
   * @param {object} limits - the ceilings to override.
   * @param {number} [limits.windowMs] - rolling window in milliseconds.
   * @param {number} [limits.maxCalls] - maximum calls per window.
   * @param {number} [limits.maxSpend] - maximum recorded spend per window.
   * @returns {void}
   * @category Studio
   */
  configureTestBenchLimits(limits: {
    windowMs?: number;
    maxCalls?: number;
    maxSpend?: number;
  }): void {
    if (limits.windowMs !== undefined) {
      this.testBenchLimits.windowMs = limits.windowMs;
    }
    if (limits.maxCalls !== undefined) {
      this.testBenchLimits.maxCalls = effectiveAgentSetting(
        "testCalls",
        limits.maxCalls
      );
    }
    if (limits.maxSpend !== undefined) {
      this.testBenchLimits.maxSpend = effectiveAgentSetting(
        "testSpend",
        limits.maxSpend
      );
    }
  }

  /**
   * @description Subscribe to changes of the profile list or its callable fields
   * @summary A listener is awaited after every write that can change a call
   * name or the roster offered to a model, so a cache kept by another service
   * is renewed before the write returns. A failing listener never fails the
   * write.
   * @param {function(): void | Promise<void>} listener - called after each relevant write.
   * @return {function(): void} removes this listener.
   * @category Studio
   */
  onChange(listener: () => void | Promise<void>): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  /** Notify the registered listeners after a write; failures are ignored. */
  private async notifyChanged(): Promise<void> {
    for (const listener of [...this.changeListeners]) {
      try {
        await listener();
      } catch {
        // A listener cannot undo or fail the stored change.
      }
    }
  }

  /**
   * @description Subscribe to a pause or a resume of an agent
   * @summary The listener runs after the write, with the agent id and whether it
   * is paused now; a failing listener never fails the write.
   * @param {function(string, boolean): void} listener - called after each pause or resume.
   * @return {function(): void} removes this listener.
   * @category Studio
   */
  onPause(listener: (id: string, paused: boolean) => void): () => void {
    this.pauseListeners.add(listener);
    return () => {
      this.pauseListeners.delete(listener);
    };
  }

  /** Notify the registered pause listeners after the write; failures are ignored. */
  private notifyPause(id: string, paused: boolean): void {
    for (const listener of [...this.pauseListeners]) {
      try {
        listener(id, paused);
      } catch {
        // A listener cannot undo or fail the stored change.
      }
    }
  }

  private profiles(): ModelService<AgentProfile> {
    if (!this.profileRepo) {
      this.profileRepo = ModelService.forModel<
        AgentProfile,
        ModelService<AgentProfile>
      >(AgentProfile);
    }
    return this.profileRepo;
  }

  private versions(): ModelService<AgentProfileVersion> {
    if (!this.versionRepo) {
      this.versionRepo = ModelService.forModel<
        AgentProfileVersion,
        ModelService<AgentProfileVersion>
      >(AgentProfileVersion);
    }
    return this.versionRepo;
  }

  /**
   * @description Run one task at a time for one agent.
   * @summary Serializes writes of the same agent so two edits of different
   * fields read each other's result instead of overwriting it.
   * @param {string} id - the agent profile id.
   * @param {Function} task - the operation to run under the lock.
   * @returns {Promise<T>} the task result.
   * @private
   */
  private async withAgentLock<T>(
    id: string,
    task: () => Promise<T>
  ): Promise<T> {
    const previous = this.agentLocks.get(id) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current);
    this.agentLocks.set(id, chained);
    await previous;
    try {
      return await task();
    } finally {
      release();
      if (this.agentLocks.get(id) === chained) this.agentLocks.delete(id);
    }
  }

  /**
   * @description The default route of the application at this moment
   * @summary Asks `harness-llm` for its resolved default selection; empty when
   * no LLM service is registered or it cannot resolve one.
   * @returns {AgentModelRoute} the default provider and model.
   * @private
   */
  private defaultRoute(): AgentModelRoute {
    const selector = tryService<{
      resolveSelection(requested?: {
        provider?: string;
        model?: string;
      }): { provider: string; model: string };
    }>("harness-llm");
    if (!selector || typeof selector.resolveSelection !== "function") {
      return { provider: "", model: "" };
    }
    try {
      const resolved = selector.resolveSelection();
      return {
        provider: resolved?.provider ?? "",
        model: resolved?.model ?? "",
      };
    } catch {
      return { provider: "", model: "" };
    }
  }

  /**
   * @description Ceiling of `maxTokens` of the server
   * @return {number} the ceiling.
   * @private
   */
  private maxOutputTokensCeiling(): number {
    return agentOutputTokensCeiling();
  }

  /**
   * @description Output limit sent by a call of an agent
   * @summary The smallest between the agent's `maxTokens` (or the default of the
   * settings when it sets none) and the ceiling of the server.
   * @param {number} [agentMaxTokens] - the agent's output limit.
   * @return {number} the output limit of the call.
   * @private
   */
  private outputLimitOf(agentMaxTokens?: number): number {
    return agentOutputLimit(agentMaxTokens);
  }

  /**
   * @description Build the comparable content of a row or snapshot
   * @summary Fills an older row by the rules of the switch of source and redacts
   * its settings. Used by publish, restore and the state of a view, so the
   * comparison never reads the stored hash.
   * @param {AgentProfileFillInput} input - the row or snapshot content.
   * @returns {AgentProfileSnapshot} the normalized content.
   * @private
   */
  private contentOf(input: AgentProfileFillInput): AgentProfileSnapshot {
    const filled = fillAgentProfile(input);
    return { ...filled, settings: redactSettings(filled.settings) };
  }

  /**
   * @description Read one version row by revision, or `undefined` when it is missing
   * @param {string} id - the agent profile id.
   * @param {number} revision - the revision number.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileVersion | undefined>} the version row.
   * @private
   */
  private async readVersionRow(
    id: string,
    revision: number,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileVersion | undefined> {
    try {
      return await this.versions().read(`${id}:v${revision}`, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      throw error instanceof HarnessError ? error : new StudioError(error);
    }
  }

  /**
   * @description The publication state of a row
   * @summary `draft` when nothing was published, `published` when the draft
   * content equals the published version (after the fill) and `changed` otherwise.
   * @param {AgentProfile} row - the stored row.
   * @param {AgentProfileSnapshot} draft - the normalized content of the row.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileState>} the state.
   * @private
   */
  private async stateOf(
    row: AgentProfile,
    draft: AgentProfileSnapshot,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileState> {
    if (row.publishedRevision === undefined || row.publishedRevision === null) {
      return "draft";
    }
    const version = await this.readVersionRow(
      row.id,
      row.publishedRevision,
      ...args
    );
    if (!version) return "changed";
    return sameContent(draft, this.contentOf(version.snapshot))
      ? "published"
      : "changed";
  }

  /**
   * @description Build views for a list of rows
   * @param {AgentProfile[]} rows - the rows to project.
   * @param {boolean} resolveDefaults - when true, an empty model pair is answered
   * with the default route of the application.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView[]>} the views, in the order of the rows.
   * @private
   */
  private async viewsOf(
    rows: AgentProfile[],
    resolveDefaults: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView[]> {
    const callNames = agentCallNames(rows);
    const defaultRoute = this.defaultRoute();
    const defaultProvider = defaultRoute.provider || undefined;
    const out: AgentProfileView[] = [];
    for (const row of rows) {
      const filled = fillAgentProfile(row, { defaultProvider });
      const draft = this.contentOf(row);
      const route = resolveDefaults
        ? resolveAgentRoute(filled, defaultRoute)
        : { provider: filled.provider ?? "", model: filled.model };
      const state = await this.stateOf(row, draft, ...args);
      out.push(
        this.view(row, {
          content: filled,
          provider: route.provider,
          model: route.model,
          state,
          callName: callNames.get(row.id) ?? agentCallName(row.name),
        })
      );
    }
    return out;
  }

  /**
   * @description Read one row and project it as a view
   * @param {string} id - the agent profile id.
   * @param {boolean} resolveDefaults - when true, an empty model pair answers
   * the default route of the application.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the view.
   * @private
   */
  private async viewOf(
    id: string,
    resolveDefaults: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    const row = await this.row(id, ...args);
    const rows = (await this.profiles()
      .select()
      .execute(...args)) as AgentProfile[];
    const all = rows.some((entry) => entry.id === id)
      ? rows.map((entry) => (entry.id === id ? row : entry))
      : [...rows, row];
    const callNames = agentCallNames(all);
    const defaultRoute = this.defaultRoute();
    const filled = fillAgentProfile(row, {
      defaultProvider: defaultRoute.provider || undefined,
    });
    const route = resolveDefaults
      ? resolveAgentRoute(filled, defaultRoute)
      : { provider: filled.provider ?? "", model: filled.model };
    const state = await this.stateOf(row, this.contentOf(row), ...args);
    return this.view(row, {
      content: filled,
      provider: route.provider,
      model: route.model,
      state,
      callName: callNames.get(row.id) ?? agentCallName(row.name),
    });
  }

  /**
   * @description List agent profiles, oldest first.
   * @summary Returns views with the pair as stored, the publication state and
   * the call name.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView[]>} the profile views.
   * @category Studio
   */
  async list(...args: MaybeContextualArg<any>): Promise<AgentProfileView[]> {
    const rows = (await this.profiles().select().execute(...args)) as AgentProfile[];
    const sorted = rows.sort((left, right) => left.createdAt - right.createdAt);
    return this.viewsOf(sorted, false, ...args);
  }

  /**
   * @description Fetch a single agent profile by id as stored by the API.
   * @summary Shows the provider and model pair as it is stored (empty when none).
   * Internal callers ask {@link runtimeOf} for what runs.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the profile view.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async getStored(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    return this.viewOf(id, false, ...args);
  }

  /**
   * @description Display name of an agent profile, its id when it cannot be read
   * @summary Reads the stored profile and answers its name; a missing or unreadable profile
   * answers the id itself.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<string>} the profile name, or its id.
   * @category Studio
   */
  async displayName(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    try {
      const view = await this.getStored(id, ...args);
      return view?.name || id;
    } catch {
      return id;
    }
  }

  /**
   * @description Create a draft agent profile at revision 0.
   * @summary Validates every field against the limits table, rejects unknown
   * fields (including `avatar`), stores the provider/model pairs together or
   * empty, and runs `settings` through the redaction pass. A new profile starts
   * with every tool (`toolsMode: "all"`), the default model (an empty pair) and
   * the default approval mode of the server.
   * @param {CreateAgentProfileRequest} request - the create payload.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the created profile as stored.
   * @throws {StudioError} when a field is unknown, malformed, of another type or over its limit.
   * @category Studio
   */
  async create(
    request: CreateAgentProfileRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    const body = assertKnownRequestFields(request);
    const now = Date.now();
    const ceiling = this.maxOutputTokensCeiling();
    const name = parseRequiredText(
      body.name,
      "name",
      AGENT_PROFILE_LIMITS.name.max
    );
    const role = parseOptionalText(
      body.role,
      "role",
      AGENT_PROFILE_LIMITS.role.max,
      true
    );
    const description = parseOptionalText(
      body.description,
      "description",
      AGENT_PROFILE_LIMITS.description.max,
      true
    );
    const department = parseOptionalText(
      body.department,
      "department",
      AGENT_PROFILE_LIMITS.department.max,
      true
    );
    const persona =
      parseOptionalText(
        body.persona,
        "persona",
        AGENT_PROFILE_LIMITS.persona.max
      ) ?? "";
    const memory = parseOptionalText(
      body.memory,
      "memory",
      AGENT_PROFILE_LIMITS.memory.max
    );
    const handoff = parseOptionalText(
      body.handoff,
      "handoff",
      AGENT_PROFILE_LIMITS.handoff.max
    );
    const replyStyle = hasField(body, "replyStyle")
      ? parseReplyStyle(body.replyStyle)
      : undefined;
    const main = resolvePair(body, "provider", "model", undefined, undefined);
    const cheap = resolvePair(
      body,
      "cheapProvider",
      "cheapModel",
      undefined,
      undefined
    );
    const fallback = resolvePair(
      body,
      "fallbackProvider",
      "fallbackModel",
      undefined,
      undefined
    );
    const reasoningEffort = hasField(body, "reasoningEffort")
      ? parseReasoningEffort(body.reasoningEffort)
      : undefined;
    const maxTokens = hasField(body, "maxTokens")
      ? parseMaxTokens(body.maxTokens, ceiling)
      : undefined;
    const toolsMode = hasField(body, "toolsMode")
      ? parseToolsMode(body.toolsMode)
      : "all";
    const tools = hasField(body, "tools")
      ? parseStringList(body.tools, "tools", AGENT_PROFILE_LIMITS.tools.max)
      : [];
    const skills = hasField(body, "skills")
      ? parseStringList(body.skills, "skills", AGENT_PROFILE_LIMITS.skills.max)
      : [];
    const approvalMode = hasField(body, "approvalMode")
      ? parseApprovalMode(body.approvalMode)
      : undefined;
    const useMemory = hasField(body, "useMemory")
      ? parseBoolean(body.useMemory, "useMemory")
      : true;
    const projectInstructions = hasField(body, "projectInstructions")
      ? parseBoolean(body.projectInstructions, "projectInstructions")
      : true;
    const askCode = hasField(body, "askCode")
      ? parseOptionalBoolean(body.askCode, "askCode")
      : undefined;
    const instructionsFolder = hasField(body, "instructionsFolder")
      ? await parseInstructionsFolder(body.instructionsFolder)
      : undefined;
    const instructionsFile = hasField(body, "instructionsFile")
      ? parseInstructionsFile(body.instructionsFile, instructionsFolder)
      : undefined;
    const settings = hasField(body, "settings")
      ? sanitizeSettings(body.settings)
      : undefined;
    const rules = hasField(body, "rules")
      ? parseAgentRuleChoice(body.rules)
      : undefined;
    const row = new AgentProfile({
      id: randomUUID(),
      name,
      role,
      description,
      department,
      persona,
      replyStyle,
      provider: main.provider ?? "",
      model: main.model ?? "",
      cheapProvider: cheap.provider,
      cheapModel: cheap.model,
      fallbackProvider: fallback.provider,
      fallbackModel: fallback.model,
      reasoningEffort,
      maxTokens,
      toolsMode,
      tools,
      skills,
      approvalMode,
      useMemory,
      projectInstructions,
      askCode,
      instructionsFolder,
      instructionsFile,
      memory,
      handoff,
      settings,
      rules,
      revision: 0,
      createdAt: now,
      updatedAt: now,
    });
    await this.profiles().create(row, ...args);
    await this.notifyChanged();
    return this.viewOf(row.id, false, ...args);
  }

  /**
   * @description Patch a draft profile.
   * @summary Omitted fields keep their current value. Edits of one agent are
   * serialized and the row is read again inside the lock, so two concurrent
   * edits of different fields both stay. A pair (primary, cheaper or fallback)
   * touched by the patch is validated as a whole; an older long description is
   * accepted when the edit does not touch it.
   * @param {string} id - the agent profile id.
   * @param {UpdateAgentProfileRequest} patch - the fields to update.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the updated profile as stored.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @throws {StudioError} when a provided field is unknown, malformed, of another type or over its limit.
   * @category Studio
   */
  async update(
    id: string,
    patch: UpdateAgentProfileRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    return this.withAgentLock(id, async () => {
      const current = await this.row(id, ...args);
      const body = assertKnownRequestFields(patch);
      const has = (field: string) => hasField(body, field);
      const ceiling = this.maxOutputTokensCeiling();
      const nextMaxTokens = has("maxTokens")
        ? parseMaxTokens(body.maxTokens, ceiling)
        : current.maxTokens;
      let nextSettings = has("settings")
        ? sanitizeSettings(body.settings)
        : current.settings;
      if (
        has("maxTokens") &&
        nextMaxTokens === undefined &&
        nextSettings &&
        Object.prototype.hasOwnProperty.call(nextSettings, "maxTokens")
      ) {
        const { maxTokens: _legacy, ...rest } = nextSettings;
        nextSettings = Object.keys(rest).length ? rest : undefined;
      }
      const main = resolvePair(
        body,
        "provider",
        "model",
        current.provider,
        current.model
      );
      const cheap = resolvePair(
        body,
        "cheapProvider",
        "cheapModel",
        current.cheapProvider,
        current.cheapModel
      );
      const fallback = resolvePair(
        body,
        "fallbackProvider",
        "fallbackModel",
        current.fallbackProvider,
        current.fallbackModel
      );
      const instructionsFolder = has("instructionsFolder")
        ? await parseInstructionsFolder(body.instructionsFolder)
        : current.instructionsFolder;
      const instructionsFile = has("instructionsFile")
        ? parseInstructionsFile(body.instructionsFile, instructionsFolder)
        : current.instructionsFile;
      const next = new AgentProfile({
        ...current,
        name: has("name")
          ? parseRequiredText(
              body.name,
              "name",
              AGENT_PROFILE_LIMITS.name.max
            )
          : current.name,
        role: has("role")
          ? parseOptionalText(
              body.role,
              "role",
              AGENT_PROFILE_LIMITS.role.max,
              true
            )
          : current.role,
        description: has("description")
          ? parseOptionalText(
              body.description,
              "description",
              AGENT_PROFILE_LIMITS.description.max,
              true
            )
          : current.description,
        department: has("department")
          ? parseOptionalText(
              body.department,
              "department",
              AGENT_PROFILE_LIMITS.department.max,
              true
            )
          : current.department,
        persona: has("persona")
          ? parseOptionalText(
              body.persona,
              "persona",
              AGENT_PROFILE_LIMITS.persona.max
            ) ?? ""
          : current.persona,
        replyStyle: has("replyStyle")
          ? parseReplyStyle(body.replyStyle)
          : current.replyStyle,
        provider: main.touched ? main.provider ?? "" : current.provider,
        model: main.touched ? main.model ?? "" : current.model,
        cheapProvider: cheap.touched ? cheap.provider : current.cheapProvider,
        cheapModel: cheap.touched ? cheap.model : current.cheapModel,
        fallbackProvider: fallback.touched
          ? fallback.provider
          : current.fallbackProvider,
        fallbackModel: fallback.touched ? fallback.model : current.fallbackModel,
        reasoningEffort: has("reasoningEffort")
          ? parseReasoningEffort(body.reasoningEffort)
          : current.reasoningEffort,
        maxTokens: nextMaxTokens,
        toolsMode: has("toolsMode")
          ? parseToolsMode(body.toolsMode)
          : current.toolsMode,
        tools: has("tools")
          ? parseStringList(body.tools, "tools", AGENT_PROFILE_LIMITS.tools.max)
          : current.tools ?? [],
        skills: has("skills")
          ? parseStringList(
              body.skills,
              "skills",
              AGENT_PROFILE_LIMITS.skills.max
            )
          : current.skills ?? [],
        approvalMode: has("approvalMode")
          ? parseApprovalMode(body.approvalMode)
          : current.approvalMode,
        useMemory: has("useMemory")
          ? parseBoolean(body.useMemory, "useMemory")
          : current.useMemory,
        projectInstructions: has("projectInstructions")
          ? parseBoolean(body.projectInstructions, "projectInstructions")
          : current.projectInstructions,
        askCode: has("askCode")
          ? (parseOptionalBoolean(body.askCode, "askCode") ??
            (null as unknown as boolean))
          : current.askCode,
        instructionsFolder:
          instructionsFolder === undefined && current.instructionsFolder
            ? (null as unknown as string)
            : instructionsFolder,
        instructionsFile:
          instructionsFile === undefined && current.instructionsFile
            ? (null as unknown as string)
            : instructionsFile,
        memory: has("memory")
          ? parseOptionalText(
              body.memory,
              "memory",
              AGENT_PROFILE_LIMITS.memory.max
            )
          : current.memory,
        handoff: has("handoff")
          ? parseOptionalText(
              body.handoff,
              "handoff",
              AGENT_PROFILE_LIMITS.handoff.max
            )
          : current.handoff,
        settings: nextSettings,
        rules: has("rules") ? parseAgentRuleChoice(body.rules) : current.rules,
        updatedAt: Date.now(),
      });
      await this.profiles().update(next, ...args);
      await this.notifyChanged();
      return this.viewOf(id, false, ...args);
    });
  }

  /**
   * @description Pause an agent, with a reason or none
   * @summary Stores why and since when the agent is paused; a second pause keeps
   * the first `since` and takes the new reason. The reason is a text of at most
   * 500 characters after trimming; absent is empty. The revision and `updatedAt`
   * of the row do not change: a pause is no content. Listeners of
   * {@link onPause} run after the write.
   * @param {string} id - the agent profile id.
   * @param {unknown} reason - why the person pauses it; may be empty.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the profile as stored.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @throws {StudioError} `400` when the reason is not a text or is too long.
   * @category Studio
   */
  async pause(
    id: string,
    reason: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    return this.withAgentLock(id, async () => {
      const current = await this.row(id, ...args);
      const text = parseOptionalText(reason, "reason", 500) ?? "";
      const existing = current.paused ?? undefined;
      if (!existing || existing.reason !== text) {
        const paused: AgentPause = {
          reason: text,
          since: existing?.since ?? Date.now(),
        };
        const next = new AgentProfile({ ...current, paused });
        await this.profiles().update(next, ...args);
        await this.notifyChanged();
      }
      this.notifyPause(id, true);
      return this.viewOf(id, false, ...args);
    });
  }

  /**
   * @description Resume a paused agent
   * @summary Clears the pause without changing the revision or `updatedAt`; an
   * agent that is not paused answers its view. Listeners of {@link onPause} run
   * after the write.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the profile as stored.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async resume(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    return this.withAgentLock(id, async () => {
      const current = await this.row(id, ...args);
      if (!current.paused) return this.viewOf(id, false, ...args);
      const next = new AgentProfile({ ...current, paused: null });
      await this.profiles().update(next, ...args);
      await this.notifyChanged();
      this.notifyPause(id, false);
      return this.viewOf(id, false, ...args);
    });
  }

  /**
   * @description The pause of an agent, when a person paused it
   * @summary An agent that does not exist answers `undefined`, as one that is
   * not paused.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentPause | undefined>} the pause, or `undefined`.
   * @category Studio
   */
  async pausedOf(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentPause | undefined> {
    const key = parseOptionalText(
      id,
      "agentProfileId",
      AGENT_PROFILE_LIMITS.provider.max
    );
    if (!key) return undefined;
    try {
      const row = await this.profiles().read(key, ...args);
      const paused = row.paused ?? undefined;
      return paused
        ? { reason: paused.reason ?? "", since: paused.since }
        : undefined;
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      throw error instanceof HarnessError ? error : new StudioError(error);
    }
  }

  /**
   * @description The names of the teams that use an agent
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<string[]>} the team names, empty when it is in none.
   * @private
   */
  private async teamsOf(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    const hierarchies = tryService<{
      list(
        filter?: { namespace?: string; ownerId?: string; rootAgentId?: string },
        ...args: MaybeContextualArg<any>[]
      ): Promise<
        Array<{
          name?: string;
          reviewerAgentId?: string;
          nodes?: Array<{ agentProfileId?: string; reviewerAgentId?: string }>;
        }>
      >;
    }>("harness-agent-hierarchies");
    if (!hierarchies || typeof hierarchies.list !== "function") return [];
    const views = await hierarchies.list({}, ...args);
    return views
      .filter(
        (view) =>
          view.reviewerAgentId === id ||
          (view.nodes ?? []).some(
            (node) =>
              node.agentProfileId === id || node.reviewerAgentId === id
          )
      )
      .map((view) => view.name ?? "")
      .filter(Boolean);
  }

  /**
   * @description Delete a draft profile and its versions.
   * @summary Refuses an agent used by one or more teams with `409`, naming the
   * teams, and one with open work with `409`, naming its tasks; otherwise
   * deletes the versions and the profile.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>}
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @throws {AgentProfileConflictError} `409` when a team still uses the agent or it has open work.
   * @category Studio
   */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    return this.withAgentLock(id, async () => {
      await this.row(id, ...args);
      const teams = await this.teamsOf(id, ...args);
      if (teams.length) {
        throw new AgentProfileConflictError(
          `Agent "${id}" is in use by team(s): ${teams.join(", ")}`
        );
      }
      const open = (await this.openWorkSource?.(id)) ?? [];
      if (open.length) {
        throw new AgentProfileConflictError(
          `Agent "${id}" has open work: ${open.join(", ")}`
        );
      }
      const versions = (await this.versions()
        .select()
        .execute(...args)) as AgentProfileVersion[];
      for (const version of versions) {
        if (version.agentProfileId !== id) continue;
        await this.versions().delete(version.id, ...args);
      }
      await this.profiles().delete(id, ...args);
      await this.notifyChanged();
    });
  }

  /**
   * @description Publish the current draft as a new immutable revision.
   * @summary Requires a name and a persona or an instructions folder; a pair is optional (an empty pair
   * follows the default of the application at run time). Freezes the runtime
   * content after the fill, computes a fresh content hash, links the
   * {@link AgentProfileVersion} and stamps the profile with the published
   * revision. Compares the two contents, never the stored hash: nothing that
   * runs changed answers `409` and creates no version.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileVersionView>} the published version.
   * @throws {AgentProfileValidationError} `422` when a required field is missing.
   * @throws {AgentProfileConflictError} `409` when nothing that runs changed.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async publish(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileVersionView> {
    return this.withAgentLock(id, async () => {
      const current = await this.row(id, ...args);
      const issues: Array<{ code: string; message: string }> = [];
      if (!current.name?.trim()) {
        issues.push({ code: "name", message: "A name is required" });
      }
      if (!current.persona?.trim() && !current.instructionsFolder?.trim()) {
        issues.push({ code: "persona", message: "A persona is required" });
      }
      if (issues.length) {
        throw new AgentProfileValidationError(
          `Agent "${id}" is invalid and cannot be published`,
          issues
        );
      }
      const snapshot = this.contentOf(current);
      const latestRevision = Math.max(
        current.publishedRevision ?? 0,
        current.revision ?? 0
      );
      if (latestRevision > 0) {
        const previous = await this.readVersionRow(id, latestRevision, ...args);
        if (previous && sameContent(this.contentOf(previous.snapshot), snapshot)) {
          throw new AgentProfileConflictError(
            `Agent "${id}" has no changes to publish`
          );
        }
      }
      const contentHash = hashProfile(snapshot);
      const revision = latestRevision + 1;
      const now = Date.now();
      const version = new AgentProfileVersion({
        id: `${id}:v${revision}`,
        agentProfileId: id,
        revision,
        contentHash,
        snapshot,
        createdAt: now,
      });
      await this.versions().create(version, ...args);
      const next = new AgentProfile({
        ...current,
        revision,
        publishedRevision: revision,
        contentHash,
        publishedAt: now,
        updatedAt: now,
      });
      await this.profiles().update(next, ...args);
      return this.versionView(version);
    });
  }

  /**
   * @description Copy the frozen content of one published revision onto the draft.
   * @summary Restores the content of a version into the draft row; the published
   * version stays in use until the next publish. Bookkeeping columns and the
   * department are kept as stored.
   * @param {string} id - the agent profile id.
   * @param {number} revision - the published revision to restore.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the restored draft as stored.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @throws {AgentProfileVersionNotFoundError} when that revision is missing.
   * @category Studio
   */
  async restore(
    id: string,
    revision: number,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    return this.withAgentLock(id, async () => {
      const current = await this.row(id, ...args);
      const version =
        revision > 0
          ? await this.readVersionRow(id, revision, ...args)
          : undefined;
      if (!version) {
        throw new AgentProfileVersionNotFoundError(
          `Agent "${id}" has no published revision ${revision}`
        );
      }
      const restored = this.contentOf(version.snapshot);
      const next = new AgentProfile({
        ...current,
        name: restored.name,
        role: restored.role,
        description: restored.description,
        persona: restored.persona,
        replyStyle: restored.replyStyle,
        provider: restored.provider,
        model: restored.model,
        cheapProvider: restored.cheapProvider,
        cheapModel: restored.cheapModel,
        fallbackProvider: restored.fallbackProvider,
        fallbackModel: restored.fallbackModel,
        reasoningEffort: restored.reasoningEffort,
        maxTokens: restored.maxTokens,
        toolsMode: restored.toolsMode,
        tools: restored.tools,
        skills: restored.skills,
        approvalMode: restored.approvalMode,
        useMemory: restored.useMemory,
        projectInstructions: restored.projectInstructions,
        askCode: restored.askCode ?? (null as unknown as boolean),
        instructionsFolder: restored.instructionsFolder,
        instructionsFile: restored.instructionsFile,
        memory: restored.memory,
        handoff: restored.handoff,
        settings: restored.settings,
        rules: restored.rules,
        updatedAt: Date.now(),
      });
      await this.profiles().update(next, ...args);
      await this.notifyChanged();
      return this.viewOf(id, false, ...args);
    });
  }

  /**
   * @description List published versions of a profile, newest revision first.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileVersionView[]>} the published versions.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async versionsOf(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileVersionView[]> {
    await this.row(id, ...args);
    return (await this.versionRowsOf(id, ...args))
      .filter((row) => row.revision > 0)
      .sort((left, right) => right.revision - left.revision)
      .map((row) => this.versionView(row));
  }

  /**
   * @description Fetch one published revision of a profile.
   * @param {string} id - the agent profile id.
   * @param {number} revision - the published revision number.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileVersionView>} the published version.
   * @throws {AgentProfileVersionNotFoundError} when that revision is missing.
   * @category Studio
   */
  async getVersion(
    id: string,
    revision: number,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileVersionView> {
    const row =
      revision > 0
        ? await this.readVersionRow(id, revision, ...args)
        : undefined;
    if (!row) {
      throw new AgentProfileVersionNotFoundError(
        `Agent "${id}" has no published revision ${revision}`
      );
    }
    return this.versionView(row);
  }

  /**
   * @description Resolve an agent into what it is when it runs.
   * @summary The one place that says what an agent is at run time: the revision
   * asked (`0` is the draft of now), else the published
   * version, else the draft. An older row is filled by
   * the rules of the switch of source; an empty provider/model pair becomes the
   * default route of the application at that moment. `placeInstructions` is the
   * text of the place in a team, placed between the reply style and the notes.
   * Never reads the instructions folder: saves and lists call it.
   * @param {string} id - the agent profile id.
   * @param {number} [revision] - a specific published revision to resolve.
   * @param {string} [placeInstructions] - instructions of the place in a team.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentRuntime>} the runtime description.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @throws {AgentProfileVersionNotFoundError} when the asked revision or the
   * published revision is missing.
   * @category Studio
   */
  async runtimeOf(
    id: string,
    revision?: number,
    placeInstructions?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuntime> {
    const resolved = await this.sourceOf(id, revision, ...args);
    return this.runtimeFrom(
      resolved.row.id,
      resolved.source,
      resolved.contentRevision,
      placeInstructions
    );
  }

  /**
   * @description Resolve the stored row and content of a revision
   * @summary The row, the content to fill (the draft or the version snapshot)
   * and the revision that content came from. Never reads files.
   * @param {string} id - the agent profile id.
   * @param {number} [revision] - the revision asked; `0` is the draft, absent the published one.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<{row: AgentProfile; source: AgentProfileFillInput; contentRevision: number | undefined}>} the stored parts.
   * @private
   */
  private async sourceOf(
    id: string,
    revision: number | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<{
    row: AgentProfile;
    source: AgentProfileFillInput;
    contentRevision: number | undefined;
  }> {
    const row = await this.row(id, ...args);
    let source: AgentProfileFillInput = row;
    let contentRevision: number | undefined;
    if (revision === AGENT_DRAFT_REVISION) {
      // The draft as it is now, also when a version is published.
    } else if (revision !== undefined && revision !== null) {
      const version = await this.readVersionRow(id, revision, ...args);
      if (!version) {
        throw new AgentProfileVersionNotFoundError(
          `Agent "${id}" has no published revision ${revision}`
        );
      }
      source = version.snapshot;
      contentRevision = revision;
    } else if (
      row.publishedRevision !== undefined &&
      row.publishedRevision !== null
    ) {
      const version = await this.readVersionRow(
        id,
        row.publishedRevision,
        ...args
      );
      if (!version) {
        throw new AgentProfileVersionNotFoundError(
          `Agent "${id}" has no published revision ${row.publishedRevision}`
        );
      }
      source = version.snapshot;
      contentRevision = row.publishedRevision;
    }
    return { row, source, contentRevision };
  }

  /**
   * @description Resolve the agent of a conversation, at any turn of it
   * @summary Asks {@link runtimeOf} for the revision the conversation keeps. A
   * conversation that keeps none is one of the draft, and stays with the draft
   * after a version is published. At each turn the instructions folder of the
   * agent, when it has one, is read again; a folder that cannot be read leaves
   * the persona text of the form alone, with one warning for each conversation,
   * and the work goes on.
   * @param {object} session - the conversation.
   * @param {string} [session.agentProfileId] - agent whose conversation it is.
   * @param {number} [session.agentRevision] - revision it keeps.
   * @param {string} [session.sessionId] - conversation id, for the folder warning.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentRuntime>} the runtime description.
   * @throws {AgentProfileNotFoundError} when the agent is gone.
   * @throws {AgentProfileVersionNotFoundError} when the revision is gone.
   * @category Studio
   */
  async runtimeOfSession(
    session: {
      agentProfileId?: string;
      agentRevision?: number;
      sessionId?: string;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuntime> {
    const id = session.agentProfileId ?? "";
    const revision = session.agentRevision ?? AGENT_DRAFT_REVISION;
    const resolved = await this.sourceOf(id, revision, ...args);
    const filled = fillAgentProfile(resolved.source);
    const folder = resolved.source.instructionsFolder?.trim();
    let content: InstructionsFolderContent | undefined;
    if (folder) {
      try {
        content = await readInstructionsFolder(
          folder,
          resolved.source.instructionsFile ?? undefined,
          filled.name || resolved.row.id
        );
      } catch (error: unknown) {
        const key =
          session.sessionId ?? `${resolved.row.id}:${revision ?? "draft"}`;
        if (!this.folderWarnings.has(key)) {
          this.folderWarnings.add(key);
          const { log } = (
            await this.logCtx(args, "runtimeOfSession", true)
          ).for(this.runtimeOfSession);
          log.warn(
            "The instructions folder of the agent could not be read; the persona text of the form is used",
            error
          );
        }
      }
    }
    return this.runtimeFrom(
      resolved.row.id,
      resolved.source,
      resolved.contentRevision,
      undefined,
      content
    );
  }

  /**
   * @description Resolve an agent for a whole run
   * @summary What {@link runtimeOf} answers with no revision, always with a
   * revision the run can keep in its conversations. The content of an agent never
   * published is kept in a version of its own, numbered below zero: a run, a
   * restart and a later turn read the agent as it was when the run started, while
   * the draft goes on changing. Such a version is not a published one: it is not
   * listed, read, restored nor counted. The same content is kept once. When
   * the agent has an instructions folder, it is read when the run starts: a
   * folder that cannot be read refuses the start with {@link AgentProfileError}.
   * @param {string} id - the agent profile id.
   * @param {string} [placeInstructions] - instructions of the place in a team.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentRuntime>} the runtime description, with its revision.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @throws {AgentProfileVersionNotFoundError} when the published revision is missing.
   * @category Studio
   */
  async runtimeForRun(
    id: string,
    placeInstructions?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentRuntime> {
    const revision = await this.withAgentLock(id, async () => {
      const row = await this.row(id, ...args);
      if (row.publishedRevision) return row.publishedRevision;
      const snapshot = this.contentOf(row);
      const kept = (await this.versionRowsOf(id, ...args)).filter(
        (version) => version.revision < 0
      );
      const same = kept.find((version) =>
        sameContent(this.contentOf(version.snapshot), snapshot)
      );
      if (same) return same.revision;
      const next = Math.min(0, ...kept.map((version) => version.revision)) - 1;
      await this.versions().create(
        new AgentProfileVersion({
          id: `${id}:v${next}`,
          agentProfileId: id,
          revision: next,
          contentHash: hashProfile(snapshot),
          snapshot,
          createdAt: Date.now(),
        }),
        ...args
      );
      return next;
    });
    const resolved = await this.sourceOf(id, revision, ...args);
    const filled = fillAgentProfile(resolved.source);
    const folder = resolved.source.instructionsFolder?.trim();
    const content = folder
      ? await readInstructionsFolder(
          folder,
          resolved.source.instructionsFile ?? undefined,
          filled.name || resolved.row.id
        )
      : undefined;
    return this.runtimeFrom(
      resolved.row.id,
      resolved.source,
      resolved.contentRevision,
      placeInstructions,
      content
    );
  }

  /** Every stored version of a profile, the ones kept for runs included. */
  private async versionRowsOf(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileVersion[]> {
    const rows = (await this.versions()
      .select()
      .execute(...args)) as AgentProfileVersion[];
    return rows.filter((row) => row.agentProfileId === id);
  }

  /**
   * @description The chosen skills of the agent of a conversation, when it has one
   * @summary Reads the conversation's `agentProfileId` and `agentRevision` and
   * asks {@link runtimeOfSession}, so the skill catalogue and the `skill` tool use the
   * same list. A conversation of a team also answers the skills its phases name
   * (the source given by {@link useTeamSkills}). `undefined` means every skill is
   * available: the conversation has no agent, or its agent named no skill.
   * @param {string} sessionId - the conversation id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<readonly string[] | undefined>} the chosen skills, or
   * `undefined` when every skill is available.
   * @category Studio
   */
  async skillsForSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<readonly string[] | undefined> {
    const sessions = tryService<{
      getSession(
        id: string,
        ...args: MaybeContextualArg<any>[]
      ): Promise<{ agentProfileId?: string; agentRevision?: number }>;
    }>("harness-sessions");
    if (!sessions || typeof sessions.getSession !== "function") {
      return undefined;
    }
    const session = await sessions
      .getSession(sessionId, ...args)
      .catch((error: unknown) => {
        if (error instanceof SessionNotFoundError) return undefined;
        throw error;
      });
    if (!session?.agentProfileId) return undefined;
    const runtime = await this.runtimeOfSession(session, ...args);
    if (runtime.skills.length === 0) return undefined;
    const skills = [...runtime.skills];
    const teamSkills = this.teamSkillsSource
      ? await this.teamSkillsSource(sessionId, ...args)
      : [];
    for (const skill of teamSkills) {
      if (!skills.includes(skill)) skills.push(skill);
    }
    return skills;
  }

  /**
   * @description Build the runtime description of one agent content
   * @summary Shared by {@link runtimeOf} and the test bench (which tests the
   * draft): fills the content, builds the system text, resolves the route and
   * the reserves against the default of the application at this moment.
   * @param {string} agentId - the agent profile id.
   * @param {AgentProfileFillInput} source - the row or version snapshot.
   * @param {number} [revision] - the revision the content came from, when published.
   * @param {string} [placeInstructions] - instructions of the place in a team.
   * @param {InstructionsFolderContent} [folder] - texts read from the instructions folder, when the agent has one.
   * @returns {AgentRuntime} the runtime description.
   * @private
   */
  private runtimeFrom(
    agentId: string,
    source: AgentProfileFillInput,
    revision: number | undefined,
    placeInstructions?: string,
    folder?: InstructionsFolderContent
  ): AgentRuntime {
    const defaultRoute = this.defaultRoute();
    const filled = fillAgentProfile(source, {
      defaultProvider: defaultRoute.provider || undefined,
    });
    const persona = folder
      ? composeInstructions(folder.soul, filled.persona, folder.entry)
      : filled.persona;
    const route = resolveAgentRoute(filled, defaultRoute);
    return {
      agentId,
      ...(filled.name ? { name: filled.name } : {}),
      ...(filled.role ? { role: filled.role } : {}),
      ...(filled.description ? { description: filled.description } : {}),
      ...(persona ? { persona } : {}),
      ...(filled.memory ? { memory: filled.memory } : {}),
      ...(filled.handoff ? { handoff: filled.handoff } : {}),
      ...(filled.settings ? { settings: filled.settings } : {}),
      rules: filled.rules ?? EMPTY_AGENT_RULE_CHOICE,
      ...(revision !== undefined ? { revision } : {}),
      systemPrompt: composeAgentSystemPrompt({
        ...filled,
        persona,
        ...(placeInstructions !== undefined ? { placeInstructions } : {}),
      }),
      route,
      reserves: agentReserves(filled),
      ...(filled.reasoningEffort ? { effort: filled.reasoningEffort } : {}),
      ...(filled.maxTokens !== undefined ? { maxTokens: filled.maxTokens } : {}),
      toolsMode: filled.toolsMode ?? "only",
      tools: filled.tools ?? [],
      skills: filled.skills ?? [],
      ...(filled.approvalMode ? { approvalMode: filled.approvalMode } : {}),
      useMemory: filled.useMemory ?? true,
      projectInstructions: filled.projectInstructions ?? true,
      ...(filled.askCode !== undefined ? { askCode: filled.askCode } : {}),
      ...(filled.instructionsFolder
        ? { instructionsFolder: filled.instructionsFolder }
        : {}),
      ...(filled.instructionsFile
        ? { instructionsFile: filled.instructionsFile }
        : {}),
    };
  }

  /**
   * @description Run a one-shot prompt against a profile through the test bench.
   * @summary Always tests the draft (never the published version). Builds the
   * whole system text, resolves the provider and model pair (empty follows the
   * default of the application), sends the effort and output limit, and tries
   * the reserves of the agent through the routing chain. Each candidate uses its
   * own client from `LlmSelector.clientFor` without touching the active
   * provider; the answer and the cost row name the selection that answered, and
   * the request names the model sent. Before calling an LLM it reserves a slot
   * from the per-agent rolling-window ledger, so a call past the call or spend
   * ceiling is rejected with a 429 `StudioError` before any provider spend
   * occurs.
   * @param {string} id - the agent profile id.
   * @param {AgentTestBenchRequest} request - the test prompt.
   * @param {AgentTestBenchOverrides} [overrides] - optional LLM and cost sinks.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentTestBenchResult>} the aggregated output, usage, and cost.
   * @throws {StudioError} when the input is empty, no LLM is available, the call
   * fails (`502`), or a test-bench ceiling is reached (`429`).
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async testBench(
    id: string,
    request: AgentTestBenchRequest,
    overrides: AgentTestBenchOverrides = {},
    ...args: MaybeContextualArg<any>
  ): Promise<AgentTestBenchResult> {
    const profile = await this.row(id, ...args);
    const input = parseRequiredText(request?.input, "input", 20_000);
    const runtime = this.runtimeFrom(id, profile, undefined);
    const route = runtime.route;
    const selector = tryService<{
      clientFor(
        provider: string,
        model: string,
        ...args: MaybeContextualArg<any>[]
      ): Promise<LlmServiceLike>;
      replacedSelection?<T extends { provider?: string; model?: string }>(
        selection: T
      ): T;
    }>("harness-llm");
    let llm = overrides.llm;
    if (
      !llm &&
      selector &&
      typeof selector.clientFor === "function" &&
      (!route.provider || !route.model)
    ) {
      throw new StudioError(
        "No LLM provider is configured for the agent test bench"
      );
    }
    if (!llm && !(selector && typeof selector.clientFor === "function")) {
      llm = await this.defaultLlm();
    }
    if (!llm && !(selector && typeof selector.clientFor === "function")) {
      throw new StudioError("No LLM is available to run the agent test bench");
    }
    const ledgerEntry = this.guardTestBench(id, Date.now());
    const rulesText =
      tryService<{
        promptFor?: (
          choice?: AgentRuleChoice,
          options?: { askUserOffered?: boolean }
        ) => string;
      }>("harness-agent-rules")?.promptFor?.(runtime.rules, {
        askUserOffered: false,
      }) ?? "";
    const system = [runtime.systemPrompt, rulesText]
      .filter((text) => text.trim().length > 0)
      .join("\n\n");
    const requestFor = (selection: {
      model: string;
    }): LlmRequest => ({
      model: selection.model,
      ...(system ? { system } : {}),
      messages: [{ id: `user-${id}`, role: "user" as const, content: input }],
      ...(runtime.effort ? { reasoning: { effort: runtime.effort } } : {}),
      maxTokens: this.outputLimitOf(runtime.maxTokens),
    });
    const runOn = async (
      client: LlmServiceLike,
      selection: { model: string }
    ): Promise<{ response: LlmResponse; output: string }> => {
      let streamed = "";
      try {
        const response = await client.stream(
          requestFor(selection),
          (chunk) => {
            if (chunk.type === "text-delta") streamed += chunk.text;
          }
        );
        return {
          response,
          output: streamed || messageText(response.message.content),
        };
      } catch (error) {
        throw error instanceof StudioError
          ? error
          : new StudioError(
              error instanceof Error ? error.message : String(error),
              502
            );
      }
    };
    let response: LlmResponse;
    let output: string;
    let answeredProvider = route.provider;
    let answeredModel = route.model;
    if (llm) {
      const one = await runOn(llm, route);
      response = one.response;
      output = one.output;
    } else {
      const resolvedRoute = (selection: {
        provider: string;
        model: string;
      }): { provider: string; model: string } => {
        const resolved = selector?.replacedSelection?.(selection);
        return {
          provider: resolved?.provider || selection.provider,
          model: selection.model,
        };
      };
      const primary = resolvedRoute(route);
      const reserves = runtime.reserves.map((reserve) =>
        resolvedRoute(reserve)
      );
      const execute = async (selection: LlmSelection) => {
        let client: LlmServiceLike;
        try {
          client = await selector!.clientFor(
            selection.provider,
            selection.model,
            ...args
          );
        } catch (error) {
          throw error instanceof StudioError
            ? error
            : new StudioError(
                error instanceof Error ? error.message : String(error),
                502
              );
        }
        return runOn(client, selection);
      };
      const routing = tryService<{
        executeWithFallback<T>(
          options: {
            requestedRole?: "primary";
            agentId?: string;
            selection?: LlmSelection;
            reserves?: readonly { provider: string; model: string }[];
            execute: (selection: LlmSelection) => Promise<T>;
          },
          ...args: MaybeContextualArg<any>[]
        ): Promise<{
          result: T;
          selection: LlmSelection;
        }>;
      }>("harness-ai-routing");
      if (routing && typeof routing.executeWithFallback === "function") {
        const outcome = await routing.executeWithFallback({
          requestedRole: "primary",
          agentId: id,
          selection: { ...primary, role: "primary" },
          reserves,
          execute,
        });
        response = outcome.result.response;
        output = outcome.result.output;
        answeredProvider = outcome.selection.provider;
        answeredModel = outcome.selection.model;
      } else {
        const selection: LlmSelection = { ...primary, role: "primary" };
        const one = await execute(selection);
        response = one.response;
        output = one.output;
        answeredProvider = selection.provider;
        answeredModel = selection.model;
      }
    }
    const cost = overrides.cost ?? tryService<WorkflowCostSink>("harness-cost");
    const row = cost?.record({
      provider: answeredProvider,
      model: answeredModel,
      usage: response.usage,
      agentId: id,
      blockId: `test-bench:${id}`,
    });
    this.recordTestBenchSpend(ledgerEntry, row?.totalCost ?? 0);
    return {
      agentProfileId: id,
      provider: answeredProvider,
      model: answeredModel,
      output,
      inputTokens: response.usage.inputTokens ?? 0,
      outputTokens: response.usage.outputTokens ?? 0,
      totalCost: row?.totalCost ?? 0,
      currency: row?.currency ?? "USD",
    };
  }

  private guardTestBench(
    id: string,
    now: number
  ): { at: number; cost: number } {
    const entries = (this.testBenchLedger.get(id) ?? []).filter(
      (entry) => now - entry.at < this.testBenchLimits.windowMs
    );
    const spend = entries.reduce((sum, entry) => sum + entry.cost, 0);
    if (entries.length >= this.testBenchLimits.maxCalls) {
      throw new StudioError(
        `Test bench rate limit reached for agent "${id}"`,
        429
      );
    }
    if (spend >= this.testBenchLimits.maxSpend) {
      throw new StudioError(
        `Test bench spend ceiling reached for agent "${id}"`,
        429
      );
    }
    const entry = { at: now, cost: 0 };
    entries.push(entry);
    this.testBenchLedger.set(id, entries);
    return entry;
  }

  private recordTestBenchSpend(
    entry: { at: number; cost: number },
    cost: number
  ): void {
    entry.cost += Number.isFinite(cost) ? cost : 0;
  }

  private async defaultLlm(): Promise<LlmServiceLike | undefined> {
    const llm = tryService<LlmServiceLike & { ensureReady?: () => Promise<void> }>(
      "harness-llm"
    );
    if (!llm) return undefined;
    try {
      await llm.ensureReady?.();
    } catch {
      return undefined;
    }
    return llm;
  }

  private async row(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfile> {
    const key = parseOptionalText(
      id,
      "agentProfileId",
      AGENT_PROFILE_LIMITS.provider.max
    );
    if (!key) throw new AgentProfileNotFoundError("An agent id is required");
    try {
      const row = await this.profiles().read(key, ...args);
      return row;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new AgentProfileNotFoundError(`Agent "${key}" was not found`);
      }
      throw error instanceof HarnessError ? error : new StudioError(error);
    }
  }

  private view(
    row: AgentProfile,
    details: {
      content: AgentProfileSnapshot;
      provider: string;
      model: string;
      state: AgentProfileState;
      callName: string;
    }
  ): AgentProfileView {
    const { content, provider, model, state, callName } = details;
    return {
      id: row.id,
      name: content.name,
      role: content.role,
      description: content.description,
      department: row.department,
      avatar: row.avatar,
      persona: content.persona,
      replyStyle: content.replyStyle,
      provider,
      model,
      cheapProvider: content.cheapProvider,
      cheapModel: content.cheapModel,
      fallbackProvider: content.fallbackProvider,
      fallbackModel: content.fallbackModel,
      reasoningEffort: content.reasoningEffort,
      maxTokens: content.maxTokens,
      toolsMode: content.toolsMode,
      tools: content.tools,
      skills: content.skills,
      approvalMode: content.approvalMode,
      useMemory: content.useMemory,
      projectInstructions: content.projectInstructions,
      ...(content.askCode !== undefined ? { askCode: content.askCode } : {}),
      ...(content.instructionsFolder
        ? { instructionsFolder: content.instructionsFolder }
        : {}),
      ...(content.instructionsFile
        ? { instructionsFile: content.instructionsFile }
        : {}),
      memory: content.memory,
      handoff: content.handoff,
      settings: redactSettings(content.settings),
      ...(row.paused
        ? {
            paused: {
              reason: row.paused.reason ?? "",
              since: row.paused.since,
            },
          }
        : {}),
      rules: content.rules,
      revision: row.revision ?? 0,
      publishedRevision: row.publishedRevision,
      state,
      callName,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      publishedAt: row.publishedAt,
    };
  }

  private versionView(row: AgentProfileVersion): AgentProfileVersionView {
    return {
      id: row.id,
      agentProfileId: row.agentProfileId,
      revision: row.revision,
      contentHash: row.contentHash,
      snapshot: this.contentOf(row.snapshot),
      createdAt: row.createdAt,
    };
  }
}
