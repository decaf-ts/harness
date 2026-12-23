import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { LlmServiceLike } from "../agent/AgentLoopService";
import type { WorkflowAgentSelection } from "../workflow/executor";
import type { WorkflowCostSink } from "../workflow/executor";
import { HarnessError } from "../../../shared/errors";
import {
  AgentProfileNotFoundError,
  AgentProfileValidationError,
  AgentProfileVersionNotFoundError,
  StudioError,
} from "./errors";
import {
  AgentProfile,
  AgentProfileVersion,
  type AgentProfileSnapshot,
} from "./models";
import type {
  AgentProfileVersionView,
  AgentProfileView,
  AgentTestBenchRequest,
  AgentTestBenchResult,
  CreateAgentProfileRequest,
  UpdateAgentProfileRequest,
} from "./types";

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

function optionalText(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new StudioError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new StudioError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function requiredText(value: unknown, field: string, max: number): string {
  const trimmed = optionalText(value, field, max);
  if (!trimmed) throw new StudioError(`${field} must be a non-empty string`);
  return trimmed;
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

function envLimit(name: string, fallback: number): number {
  if (typeof process === "undefined" || !process.env) return fallback;
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const TEST_BENCH_WINDOW_MS = 60_000;

const TEST_BENCH_MAX_CALLS = envLimit(
  "HARNESS__STUDIO__TESTBENCH__MAX_CALLS",
  30
);

const TEST_BENCH_MAX_SPEND = envLimit(
  "HARNESS__STUDIO__TESTBENCH__MAX_SPEND",
  5
);

function stringList(value: unknown, field: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new StudioError(`${field} must be an array of strings`);
  }
  return [...new Set(value.map((entry) => String(entry).trim()).filter(Boolean))];
}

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
    .filter((block): block is { text?: string } => !!block && typeof block === "object")
    .map((block) => block.text ?? "")
    .join("");
}

/**
 * @description CRUD, versioning, and test-bench execution for agent profiles.
 * @summary Manages {@link AgentProfile} definitions and their immutable
 * {@link AgentProfileVersion} publish snapshots. Every view and published
 * snapshot runs `settings` through the redaction pass, so secret-looking keys
 * (`apiKey`, `token`, `password`, `authorization`, ...) never leave the service
 * and the prototype-polluting keys `__proto__`/`constructor`/`prototype` are
 * dropped. The test bench is guarded by a per-agent rolling window that enforces
 * call and spend ceilings ({@link AgentProfileService.configureTestBenchLimits}).
 * @class AgentProfileService
 * @extends Service
 * @category Studio
 * @memberOf module:harness/core/studio
 */
@service("harness-agent-profiles")
export class AgentProfileService extends Service {
  private profileRepo?: ModelService<AgentProfile>;
  private versionRepo?: ModelService<AgentProfileVersion>;
  private readonly cache = new Map<string, AgentProfile>();
  private readonly testBenchLedger = new Map<
    string,
    Array<{ at: number; cost: number }>
  >();
  private readonly testBenchLimits = {
    windowMs: TEST_BENCH_WINDOW_MS,
    maxCalls: TEST_BENCH_MAX_CALLS,
    maxSpend: TEST_BENCH_MAX_SPEND,
  };

  constructor() {
    super();
  }

  /**
   * @description Override the test-bench rate and spend ceilings.
   * @summary Adjusts the in-process ceiling used by {@link testBench}; omitted
   * fields keep their current value. Defaults come from
   * `HARNESS__STUDIO__TESTBENCH__MAX_CALLS` (calls per window) and
   * `HARNESS__STUDIO__TESTBENCH__MAX_SPEND` (spend per window), falling back to
   * 30 calls and 5 spend units over a 60s window. Exceeding either ceiling
   * raises a 429 `StudioError`.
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
      this.testBenchLimits.maxCalls = limits.maxCalls;
    }
    if (limits.maxSpend !== undefined) {
      this.testBenchLimits.maxSpend = limits.maxSpend;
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
   * @description List agent profiles, oldest first.
   * @summary Warms the in-memory cache used by {@link resolveAgent} and returns
   * redacted views.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView[]>} the redacted profile views.
   * @category Studio
   */
  async list(...args: MaybeContextualArg<any>): Promise<AgentProfileView[]> {
    const rows = (await this.profiles().select().execute(...args)) as AgentProfile[];
    for (const row of rows) this.cache.set(row.id, row);
    return rows
      .sort((left, right) => left.createdAt - right.createdAt)
      .map((row) => this.view(row));
  }

  /**
   * @description Fetch a single agent profile by id.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the redacted profile view.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async get(id: string, ...args: MaybeContextualArg<any>): Promise<AgentProfileView> {
    return this.view(await this.row(id, ...args));
  }

  /**
   * @description Create a draft agent profile at revision 0.
   * @summary Validates and trims text fields, normalises `tools` into a unique
   * list, and runs `settings` through the redaction pass before persisting.
   * A missing or blank `model` is defaulted from the registered `harness-llm`
   * service (its default selection, else its active provider/model); if no
   * server default is available the create is rejected so a profile is never
   * persisted without a usable model.
   * @param {CreateAgentProfileRequest} request - the create payload.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the created (redacted) profile.
   * @throws {StudioError} when a field is missing, malformed, or too long.
   * @throws {AgentProfileValidationError} when no `model` was supplied and no
   * server default model is available (HTTP 422).
   * @category Studio
   */
  async create(
    request: CreateAgentProfileRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    if (!request || typeof request !== "object") {
      throw new StudioError("An agent create request is required");
    }
    const now = Date.now();
    const { provider, model } = this.resolveModelSelection(
      optionalText(request.provider, "provider", 120),
      optionalText(request.model, "model", 200)
    );
    const row = new AgentProfile({
      id: randomUUID(),
      name: requiredText(request.name, "name", 160),
      description: optionalText(request.description, "description", 20000),
      persona: optionalText(request.persona, "persona", 20000) ?? "",
      provider,
      model,
      cheapModel: optionalText(request.cheapModel, "cheapModel", 200),
      fallbackModel: optionalText(request.fallbackModel, "fallbackModel", 200),
      tools: stringList(request.tools, "tools"),
      memory: optionalText(request.memory, "memory", 20000),
      handoff: optionalText(request.handoff, "handoff", 20000),
      settings: sanitizeSettings(request.settings),
      revision: 0,
      createdAt: now,
      updatedAt: now,
    });
    return this.view(await this.profiles().create(row, ...args));
  }

  /**
   * @description Patch a draft profile.
   * @summary Omitted fields keep their current value; provided fields are
   * validated and trimmed, and `settings` is redacted before persisting. The
   * effective `model` (patch value, else the current model) is then resolved:
   * a missing or blank model is defaulted from the registered `harness-llm`
   * service (its default selection, else its active provider/model) and is
   * rejected when no server default is available, so a model-less profile is
   * never persisted.
   * @param {string} id - the agent profile id.
   * @param {UpdateAgentProfileRequest} patch - the fields to update.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileView>} the updated (redacted) profile.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @throws {StudioError} when a provided field is malformed or too long.
   * @throws {AgentProfileValidationError} when the effective `model` is empty
   * and no server default model is available (HTTP 422).
   * @category Studio
   */
  async update(
    id: string,
    patch: UpdateAgentProfileRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    const current = await this.row(id, ...args);
    const { provider, model } = this.resolveModelSelection(
      patch.provider === undefined
        ? current.provider
        : optionalText(patch.provider, "provider", 120),
      patch.model === undefined
        ? current.model
        : optionalText(patch.model, "model", 200)
    );
    const next = new AgentProfile({
      ...current,
      name:
        patch.name === undefined
          ? current.name
          : requiredText(patch.name, "name", 160),
      description:
        patch.description === undefined
          ? current.description
          : optionalText(patch.description, "description", 20000),
      persona:
        patch.persona === undefined
          ? current.persona
          : optionalText(patch.persona, "persona", 20000) ?? "",
      provider,
      model,
      cheapModel:
        patch.cheapModel === undefined
          ? current.cheapModel
          : optionalText(patch.cheapModel, "cheapModel", 200),
      fallbackModel:
        patch.fallbackModel === undefined
          ? current.fallbackModel
          : optionalText(patch.fallbackModel, "fallbackModel", 200),
      tools:
        patch.tools === undefined
          ? current.tools ?? []
          : stringList(patch.tools, "tools"),
      memory:
        patch.memory === undefined
          ? current.memory
          : optionalText(patch.memory, "memory", 20000),
      handoff:
        patch.handoff === undefined
          ? current.handoff
          : optionalText(patch.handoff, "handoff", 20000),
      settings:
        patch.settings === undefined
          ? current.settings
          : sanitizeSettings(patch.settings),
      updatedAt: Date.now(),
    });
    return this.view(await this.profiles().update(next, ...args));
  }

  /**
   * @description Delete a draft profile.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<void>}
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.row(id, ...args);
    await this.profiles().delete(id, ...args);
  }

  /**
   * @description Publish the current draft as a new immutable revision.
   * @summary Requires a name, persona, and primary model; snapshots the
   * redacted state, assigns a content hash, links the
   * {@link AgentProfileVersion}, and stamps the profile with the published
   * revision.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentProfileVersionView>} the published version.
   * @throws {AgentProfileValidationError} when a required field is missing.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @category Studio
   */
  async publish(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileVersionView> {
    const current = await this.row(id, ...args);
    const issues: Array<{ code: string; message: string }> = [];
    if (!current.name?.trim()) issues.push({ code: "name", message: "A name is required" });
    if (!current.persona?.trim())
      issues.push({ code: "persona", message: "A persona is required" });
    if (!current.model?.trim())
      issues.push({ code: "model", message: "A primary model is required" });
    if (issues.length) {
      throw new AgentProfileValidationError(
        `Agent "${id}" is invalid and cannot be published`,
        issues
      );
    }
    const snapshot = this.snapshotOf(current);
    const contentHash = hashProfile(snapshot);
    const revision = (current.revision ?? 0) + 1;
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
    const rows = (await this.versions().select().execute(...args)) as AgentProfileVersion[];
    return rows
      .filter((row) => row.agentProfileId === id)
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
    try {
      const row = await this.versions().read(`${id}:v${revision}`, ...args);
      return this.versionView(row);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new AgentProfileVersionNotFoundError(
          `Agent "${id}" has no published revision ${revision}`
        );
      }
      throw error instanceof HarnessError ? error : new StudioError(error);
    }
  }

  /**
   * @description Resolve a cached agent into a workflow agent selection.
   * @summary Synchronous cache lookup used by the executor's `agent` blocks;
   * returns `undefined` when the profile has not been listed, read, or
   * preloaded yet.
   * @param {string} id - the agent profile id.
   * @returns {WorkflowAgentSelection|undefined} the selection, or `undefined`.
   * @category Studio
   */
  resolveAgent(id: string): WorkflowAgentSelection | undefined {
    const resolved = this.cache.get(id);
    if (resolved) return this.selectionOf(resolved);
    return undefined;
  }

  /**
   * @description Seed the cache with pre-fetched profile rows.
   * @param {AgentProfile[]} rows - the rows to cache for {@link resolveAgent}.
   * @returns {void}
   * @category Studio
   */
  preload(rows: AgentProfile[]): void {
    for (const row of rows) this.cache.set(row.id, row);
  }

  /**
   * @description Read a profile and resolve it to a workflow agent selection.
   * @summary Unlike {@link resolveAgent}, this reads through the repository
   * when the profile is not cached, and returns `undefined` instead of throwing
   * when it does not exist.
   * @param {string} id - the agent profile id.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<WorkflowAgentSelection|undefined>} the selection, or
   * `undefined` when the profile is missing.
   * @category Studio
   */
  async loadAgentSelection(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowAgentSelection | undefined> {
    try {
      const row = await this.row(id, ...args);
      return this.selectionOf(row);
    } catch {
      return undefined;
    }
  }

  /**
   * @description Run a one-shot prompt against a profile through the test bench.
   * @summary Resolves the LLM (or the injected override), streams the profile
   * persona plus the request input, records the usage through the cost sink,
   * and returns the combined output with token and cost totals. Before calling
   * the LLM it reserves a slot from the per-agent rolling-window ledger, so a
   * call that exceeds the call or spend ceiling is rejected with a 429
   * `StudioError` before any provider spend occurs.
   * @param {string} id - the agent profile id.
   * @param {AgentTestBenchRequest} request - the test prompt and optional
   * provider/model overrides.
   * @param {AgentTestBenchOverrides} [overrides] - optional LLM and cost sinks.
   * @param {...MaybeContextualArg<any>} args - contextual arguments.
   * @returns {Promise<AgentTestBenchResult>} the aggregated output, usage, and cost.
   * @throws {StudioError} when the input is empty, no LLM is available, or a
   * test-bench ceiling is reached.
   * @throws {AgentProfileNotFoundError} when no profile has that id.
   * @mermaid
   * sequenceDiagram
   *   autonumber
   *   participant C as Caller
   *   participant S as AgentProfileService
   *   participant L as LlmServiceLike
   *   participant K as WorkflowCostSink
   *   C->>S: testBench(id, request, overrides)
   *   activate S
   *   S->>S: guardTestBench(id) reserve slot
   *   Note over S: 429 StudioError when<br/>call or spend ceiling hit
   *   S->>L: stream(persona + input)
   *   activate L
   *   L-->>S: text deltas + usage
   *   deactivate L
   *   S->>K: record(provider, model, usage)
   *   activate K
   *   K-->>S: priced cost row
   *   deactivate K
   *   S-->>C: AgentTestBenchResult
   *   deactivate S
   * @category Studio
   */
  async testBench(
    id: string,
    request: AgentTestBenchRequest,
    overrides: AgentTestBenchOverrides = {},
    ...args: MaybeContextualArg<any>
  ): Promise<AgentTestBenchResult> {
    const profile = await this.row(id, ...args);
    const input = requiredText(request?.input, "input", 20000);
    const llm = overrides.llm ?? (await this.defaultLlm());
    if (!llm) {
      throw new StudioError("No LLM is available to run the agent test bench");
    }
    const provider =
      optionalText(request.provider, "provider", 120) ??
      optionalText(profile.provider, "provider", 120) ??
      (llm as { provider?: string }).provider ??
      "unknown";
    const model =
      optionalText(request.model, "model", 200) ??
      optionalText(profile.model, "model", 200) ??
      (llm as { modelName?: string }).modelName ??
      "unknown";
    const ledgerEntry = this.guardTestBench(id, Date.now());
    let output = "";
    const response = await llm.stream(
      {
        model,
        messages: [
          ...(profile.persona
            ? [{ id: `system-${id}`, role: "system" as const, content: profile.persona }]
            : []),
          { id: `user-${id}`, role: "user" as const, content: input },
        ],
      },
      (chunk) => {
        if (chunk.type === "text-delta") output += chunk.text;
      }
    );
    output = output || messageText(response.message.content);
    const cost = overrides.cost ?? tryService<WorkflowCostSink>("harness-cost");
    const row = cost?.record({
      provider,
      model,
      usage: response.usage,
      agentId: id,
      blockId: `test-bench:${id}`,
    });
    this.recordTestBenchSpend(ledgerEntry, row?.totalCost ?? 0);
    return {
      agentProfileId: id,
      provider,
      model,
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

  private snapshotOf(row: AgentProfile): AgentProfileSnapshot {
    return {
      name: row.name,
      description: row.description,
      persona: row.persona,
      provider: row.provider,
      model: row.model,
      cheapModel: row.cheapModel,
      fallbackModel: row.fallbackModel,
      tools: row.tools ?? [],
      memory: row.memory,
      handoff: row.handoff,
      settings: redactSettings(row.settings),
    };
  }

  private redactedSnapshot(
    snapshot: AgentProfileSnapshot
  ): AgentProfileSnapshot {
    return {
      ...snapshot,
      settings: redactSettings(snapshot.settings),
    };
  }

  private selectionOf(row: AgentProfile): WorkflowAgentSelection {
    return {
      id: row.id,
      persona: row.persona,
      provider: row.provider,
      model: row.model,
      cheapModel: row.cheapModel,
      fallbackModel: row.fallbackModel,
    };
  }

  private resolveModelSelection(
    provider: string | undefined,
    model: string | undefined
  ): { provider: string | undefined; model: string } {
    if (model) return { provider, model };
    const server = this.serverModelSelection();
    if (server) {
      return { provider: provider ?? server.provider, model: server.model };
    }
    throw new AgentProfileValidationError(
      "An agent profile requires a model; none was provided and no server default model is available",
      [{ code: "model", message: "A primary model is required" }]
    );
  }

  private serverModelSelection():
    | { provider?: string; model: string }
    | undefined {
    const llm = tryService<{
      provider?: string;
      modelName?: string;
      defaultSelectionSnapshot?: { provider?: string; model?: string };
    }>("harness-llm");
    if (!llm) return undefined;
    const snapshot = llm.defaultSelectionSnapshot;
    const snapshotModel =
      typeof snapshot?.model === "string" ? snapshot.model.trim() : "";
    if (snapshotModel) {
      const snapshotProvider =
        typeof snapshot?.provider === "string" ? snapshot.provider.trim() : "";
      return {
        ...(snapshotProvider ? { provider: snapshotProvider } : {}),
        model: snapshotModel,
      };
    }
    const modelName = (() => {
      try {
        return typeof llm.modelName === "string" ? llm.modelName.trim() : "";
      } catch {
        return "";
      }
    })();
    if (!modelName) return undefined;
    const provider =
      typeof llm.provider === "string" ? llm.provider.trim() : "";
    return {
      ...(provider ? { provider } : {}),
      model: modelName,
    };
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
    const key = optionalText(id, "agentProfileId", 120);
    if (!key) throw new AgentProfileNotFoundError("An agent id is required");
    try {
      const row = await this.profiles().read(key, ...args);
      this.cache.set(row.id, row);
      return row;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new AgentProfileNotFoundError(`Agent "${key}" was not found`);
      }
      throw error instanceof HarnessError ? error : new StudioError(error);
    }
  }

  private view(row: AgentProfile): AgentProfileView {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      persona: row.persona,
      provider: row.provider,
      model: row.model,
      cheapModel: row.cheapModel,
      fallbackModel: row.fallbackModel,
      tools: row.tools ?? [],
      memory: row.memory,
      handoff: row.handoff,
      settings: redactSettings(row.settings),
      revision: row.revision ?? 0,
      publishedRevision: row.publishedRevision,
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
      snapshot: this.redactedSnapshot(row.snapshot),
      createdAt: row.createdAt,
    };
  }
}
