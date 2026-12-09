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
import type { EventBus } from "../events/EventBus";
import { HarnessError } from "../errors";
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

@service("harness-agent-profiles")
export class AgentProfileService extends Service {
  private profileRepo?: ModelService<AgentProfile>;
  private versionRepo?: ModelService<AgentProfileVersion>;
  private readonly cache = new Map<string, AgentProfile>();

  constructor() {
    super();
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

  async list(...args: MaybeContextualArg<any>): Promise<AgentProfileView[]> {
    const rows = (await this.profiles().select().execute(...args)) as AgentProfile[];
    for (const row of rows) this.cache.set(row.id, row);
    return rows
      .sort((left, right) => left.createdAt - right.createdAt)
      .map((row) => this.view(row));
  }

  async get(id: string, ...args: MaybeContextualArg<any>): Promise<AgentProfileView> {
    return this.view(await this.row(id, ...args));
  }

  async create(
    request: CreateAgentProfileRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    if (!request || typeof request !== "object") {
      throw new StudioError("An agent create request is required");
    }
    const now = Date.now();
    const row = new AgentProfile({
      id: randomUUID(),
      name: requiredText(request.name, "name", 160),
      description: optionalText(request.description, "description", 20000),
      persona: optionalText(request.persona, "persona", 20000) ?? "",
      provider: optionalText(request.provider, "provider", 120),
      model: optionalText(request.model, "model", 200) ?? "",
      cheapModel: optionalText(request.cheapModel, "cheapModel", 200),
      fallbackModel: optionalText(request.fallbackModel, "fallbackModel", 200),
      tools: stringList(request.tools, "tools"),
      memory: optionalText(request.memory, "memory", 20000),
      handoff: optionalText(request.handoff, "handoff", 20000),
      settings: request.settings ? { ...request.settings } : undefined,
      revision: 0,
      createdAt: now,
      updatedAt: now,
    });
    return this.view(await this.profiles().create(row, ...args));
  }

  async update(
    id: string,
    patch: UpdateAgentProfileRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<AgentProfileView> {
    const current = await this.row(id, ...args);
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
      provider:
        patch.provider === undefined
          ? current.provider
          : optionalText(patch.provider, "provider", 120),
      model:
        patch.model === undefined
          ? current.model
          : optionalText(patch.model, "model", 200) ?? "",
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
          : patch.settings
            ? { ...patch.settings }
            : undefined,
      updatedAt: Date.now(),
    });
    return this.view(await this.profiles().update(next, ...args));
  }

  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.row(id, ...args);
    await this.profiles().delete(id, ...args);
  }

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

  resolveAgent(id: string): WorkflowAgentSelection | undefined {
    const resolved = this.cache.get(id);
    if (resolved) return this.selectionOf(resolved);
    return undefined;
  }

  preload(rows: AgentProfile[]): void {
    for (const row of rows) this.cache.set(row.id, row);
  }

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
      request.provider ?? profile.provider ?? (llm as { provider?: string }).provider ?? "unknown";
    const model =
      request.model ??
      profile.model ??
      (llm as { modelName?: string }).modelName ??
      "unknown";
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
      settings: row.settings,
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
      settings: row.settings,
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
      snapshot: row.snapshot,
      createdAt: row.createdAt,
    };
  }
}
