import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { PROMPT_STUDIO_LIMITS } from "../../shared/constants.js";
import type {
  PromptStudioVariablePair,
  PromptStudioCompletionPage,
  PromptStudioCompletionView,
  PromptStudioCostTotal,
  PromptStudioDatasetSummary,
  PromptStudioMessage,
  PromptStudioModelInfo,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
} from "../../shared/contracts.js";
import {
  PromptStudioConflictError,
  PromptStudioNotFoundError,
  PromptStudioUnprocessableError,
  PromptStudioValidationError,
} from "../../shared/errors.js";
import { maxTemperatureFor, validateParams } from "../../shared/params.js";
import { PromptStudioCompletion } from "../../shared/models/PromptStudioCompletion.js";
import { PromptStudioDataset } from "../../shared/models/PromptStudioDataset.js";
import { PromptStudioEvaluator } from "../../shared/models/PromptStudioEvaluator.js";
import { PromptStudioItem } from "../../shared/models/PromptStudioItem.js";
import { PromptStudioProject } from "../../shared/models/PromptStudioProject.js";
import { PromptStudioPrompt } from "../../shared/models/PromptStudioPrompt.js";
import { PromptStudioVersion } from "../../shared/models/PromptStudioVersion.js";
import { composePrompt, type ComposedPrompt } from "../../shared/compose.js";
import { isTemplateVarName, templateVarNames } from "../../shared/template.js";

interface ProjectLookup {
  get(id: string, ...args: any[]): Promise<unknown>;
}

interface LlmLike {
  providerDescriptor?(id: string): any;
  contextWindow?(provider: string, model: string): number | undefined;
  effortsOf?(provider: string, model: string): string[];
  clientFor?(provider: string, model: string, ...args: any[]): Promise<any>;
  client?: unknown;
}

interface CostLike {
  priceFor?(provider: string, model: string, tier?: string): any;
}

interface ModelInfoContext {
  supported?: string[];
  efforts?: string[];
  maxTemperature?: number;
  protocol?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function identifier(): string {
  return randomUUID();
}

function messageVariantIds(messages: PromptStudioMessage[]): string[] {
  const ids: string[] = [];
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      for (const variant of block.variants ?? []) ids.push(variant.id);
    }
  }
  return ids;
}

function variantExists(messages: PromptStudioMessage[], id: string): boolean {
  return messageVariantIds(messages).includes(id);
}

function validateName(value: unknown, required: boolean): string | undefined {
  if (value === undefined) {
    if (required) throw new PromptStudioValidationError("name is required");
    return undefined;
  }
  if (typeof value !== "string") {
    throw new PromptStudioValidationError("name must be a string");
  }
  if (value.length > PROMPT_STUDIO_LIMITS.nameMax) {
    throw new PromptStudioValidationError(
      `name must be at most ${PROMPT_STUDIO_LIMITS.nameMax} characters`
    );
  }
  const trimmed = value.trim();
  if (!trimmed.length) {
    throw new PromptStudioValidationError("name must not be blank");
  }
  return trimmed;
}

function validateMessages(value: unknown): PromptStudioMessage[] {
  if (!Array.isArray(value)) {
    throw new PromptStudioValidationError("messages must be an array");
  }
  const blockIds = new Set<string>();
  const variantIds = new Set<string>();
  for (const message of value) {
    if (!isPlainObject(message)) {
      throw new PromptStudioValidationError("each message must be an object");
    }
    if (message.role !== "system" && message.role !== "user") {
      throw new PromptStudioValidationError(
        'message role must be "system" or "user"'
      );
    }
    if (!Array.isArray(message.blocks)) {
      throw new PromptStudioValidationError("message blocks must be an array");
    }
    for (const block of message.blocks) {
      if (!isPlainObject(block)) {
        throw new PromptStudioValidationError("each block must be an object");
      }
      if (typeof block.id !== "string" || !block.id.length) {
        throw new PromptStudioValidationError("block id must be a non-empty string");
      }
      if (blockIds.has(block.id)) {
        throw new PromptStudioValidationError(`Duplicate block id "${block.id}"`);
      }
      blockIds.add(block.id);
      if (block.name !== undefined && typeof block.name !== "string") {
        throw new PromptStudioValidationError("block name must be a string");
      }
      if (block.kind !== "text" && block.kind !== "data") {
        throw new PromptStudioValidationError(
          'block kind must be "text" or "data"'
        );
      }
      if (block.kind === "data" && block.datasetId !== undefined && typeof block.datasetId !== "string") {
        throw new PromptStudioValidationError("block datasetId must be a string");
      }
      if (typeof block.muted !== "boolean") {
        throw new PromptStudioValidationError("block muted must be a boolean");
      }
      if (!Array.isArray(block.variants)) {
        throw new PromptStudioValidationError("block variants must be an array");
      }
      if (block.kind === "text" && !block.variants.length) {
        throw new PromptStudioValidationError(
          "a text block must keep at least one variant"
        );
      }
      if (typeof block.activeId !== "string" || !block.activeId.length) {
        throw new PromptStudioValidationError("block activeId must be a non-empty string");
      }
      for (const variant of block.variants) {
        if (!isPlainObject(variant)) {
          throw new PromptStudioValidationError("each variant must be an object");
        }
        if (typeof variant.id !== "string" || !variant.id.length) {
          throw new PromptStudioValidationError("variant id must be a non-empty string");
        }
        if (variant.name !== undefined && typeof variant.name !== "string") {
          throw new PromptStudioValidationError("variant name must be a string");
        }
        if (variantIds.has(variant.id)) {
          throw new PromptStudioValidationError(`Duplicate variant id "${variant.id}"`);
        }
        variantIds.add(variant.id);
      }
      if (
        block.kind === "text" &&
        !block.variants.some((variant: any) => variant.id === block.activeId)
      ) {
        throw new PromptStudioValidationError(
          "block activeId must name one of its variants"
        );
      }
    }
  }
  return cloneJson(value as PromptStudioMessage[]);
}

function validateVariables(value: unknown): Record<string, string> {
  if (!isPlainObject(value)) {
    throw new PromptStudioValidationError("variables must be an object");
  }
  const out: Record<string, string> = {};
  for (const [name, raw] of Object.entries(value)) {
    if (!isTemplateVarName(name)) {
      throw new PromptStudioValidationError(`Invalid variable name "${name}"`);
    }
    if (typeof raw !== "string") {
      throw new PromptStudioValidationError(`variables["${name}"] must be a string`);
    }
    out[name] = raw;
  }
  return out;
}

function validateProjectVariablesInput(value: unknown): Record<string, string> {
  if (!isPlainObject(value)) {
    throw new PromptStudioValidationError("The request body must be an object");
  }
  const keys = Object.keys(value);
  if (!keys.includes("variables") || keys.some((key) => key !== "variables")) {
    throw new PromptStudioValidationError("variables must be a list of name/value pairs");
  }
  const list = value.variables;
  if (!Array.isArray(list)) {
    throw new PromptStudioValidationError("variables must be a list of name/value pairs");
  }
  const out: Record<string, string> = {};
  for (const entry of list) {
    if (!isPlainObject(entry)) {
      throw new PromptStudioValidationError("each variable must be a name/value pair");
    }
    const entryKeys = Object.keys(entry);
    if (
      entryKeys.some((key) => key !== "name" && key !== "value") ||
      typeof entry.name !== "string" ||
      typeof entry.value !== "string"
    ) {
      throw new PromptStudioValidationError("each variable must be a name/value pair");
    }
    if (!isTemplateVarName(entry.name)) {
      throw new PromptStudioValidationError(`Invalid variable name "${entry.name}"`);
    }
    if (Object.prototype.hasOwnProperty.call(out, entry.name)) {
      throw new PromptStudioValidationError(`Duplicate variable name "${entry.name}"`);
    }
    out[entry.name] = entry.value;
  }
  return out;
}

/** Variant ids of the text blocks of every message, in reading order. */
function textVariantIds(messages: PromptStudioMessage[]): string[] {
  const ids: string[] = [];
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (block.kind !== "text") continue;
      for (const variant of block.variants ?? []) ids.push(variant.id);
    }
  }
  return ids;
}

function validateTexts(value: unknown): Record<string, string> {
  if (!isPlainObject(value)) {
    throw new PromptStudioValidationError("texts must be an object");
  }
  const out: Record<string, string> = {};
  for (const [key, body] of Object.entries(value)) {
    if (typeof body !== "string") {
      throw new PromptStudioValidationError(
        `texts["${key}"] must be a string`
      );
    }
    out[key] = body;
  }
  return out;
}

function defaultMessages(): PromptStudioMessage[] {
  const variantId = `var-${identifier()}`;
  return [
    { role: "system", blocks: [] },
    {
      role: "user",
      blocks: [
        {
          id: `block-${identifier()}`,
          kind: "text",
          muted: false,
          activeId: variantId,
          variants: [{ id: variantId }],
        },
      ],
    },
  ];
}

/**
 * @description Prompt Studio records: prompts, versions, datasets and model metadata
 * @summary Registered as `harness-prompt-studio`. Owns every read and write of
 * the seven Prompt Studio tables, the per-project queue that serializes saves
 * and version markings, and the model info answer.
 * @class PromptStudioService
 * @extends Service
 * @category Plugins
 */
@service("harness-prompt-studio")
export class PromptStudioService extends Service {
  private persistence?: ModelService<PromptStudioPrompt>;
  private readonly queues = new Map<string, Promise<void>>();

  constructor() {
    super();
  }

  /** Serialize work on one project: saves and version markings never interleave. */
  withProjectQueue<T>(projectId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(projectId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(work);
    this.queues.set(
      projectId,
      run.then(
        () => undefined,
        () => undefined
      )
    );
    return run;
  }

  private repo(model: any): ModelService<any> {
    return ModelService.forModel<any, ModelService<any>>(model);
  }

  private async select<M>(model: any, ...args: any[]): Promise<M[]> {
    return (await this.repo(model).select().execute(...(args as []))) as M[];
  }

  private async readRow<M>(model: any, id: string, ...args: any[]): Promise<M | undefined> {
    try {
      return (await this.repo(model).read(id, ...(args as []))) as M;
    } catch (error: unknown) {
      if (
        error instanceof NotFoundError ||
        (error as any)?.code === 404
      ) {
        return undefined;
      }
      throw error;
    }
  }

  private async deleteRow(model: any, id: string, ...args: any[]): Promise<void> {
    try {
      await this.repo(model).delete(id, ...(args as []));
    } catch (error: unknown) {
      if (
        error instanceof NotFoundError ||
        (error as any)?.code === 404
      ) {
        return;
      }
      throw error;
    }
  }

  /** Fail with 404 when the core project does not exist. */
  async ensureProject(projectId: string, ...args: MaybeContextualArg<any>[]): Promise<void> {
    try {
      const projects = Service.get<any>("harness-projects") as ProjectLookup;
      await projects.get(projectId, ...args);
    } catch (error: unknown) {
      if (
        error instanceof NotFoundError ||
        (error as any)?.code === 404
      ) {
        throw new PromptStudioNotFoundError(`Unknown project "${projectId}"`);
      }
      throw error;
    }
  }

  // ---------------------------------------------------------------- prompts

  async listPrompts(
    projectId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioPromptSummary[]> {
    await this.logCtx(args, "listPrompts", true);
    await this.ensureProject(projectId, ...args);
    const prompts = (await this.select<PromptStudioPrompt>(PromptStudioPrompt, ...args))
      .filter((prompt) => prompt.projectId === projectId)
      .sort((left, right) => right.createdAt - left.createdAt || left.id.localeCompare(right.id));
    const completions = await this.select<PromptStudioCompletion>(PromptStudioCompletion, ...args);
    return prompts.map((prompt) => ({
      ...this.summary(prompt),
      completionCount: completions.filter((row) => row.promptId === prompt.id).length,
    }));
  }

  private summary(prompt: PromptStudioPrompt): Omit<PromptStudioPromptSummary, "completionCount"> {
    return {
      id: prompt.id,
      projectId: prompt.projectId,
      name: prompt.name,
      ...(prompt.notes !== undefined ? { notes: prompt.notes } : {}),
      revision: prompt.revision,
      ...(prompt.provider !== undefined ? { provider: prompt.provider } : {}),
      ...(prompt.model !== undefined ? { model: prompt.model } : {}),
      params: cloneJson(prompt.params ?? {}),
      variables: cloneJson(prompt.variables ?? {}),
      messages: cloneJson(prompt.messages ?? []),
      createdAt: prompt.createdAt,
      updatedAt: prompt.updatedAt,
    };
  }

  async requirePromptRow(id: string, ...args: any[]): Promise<PromptStudioPrompt> {
    const row = await this.readRow<PromptStudioPrompt>(PromptStudioPrompt, id, ...args);
    if (!row) throw new PromptStudioNotFoundError(`Unknown prompt "${id}"`);
    return row;
  }

  private async view(prompt: PromptStudioPrompt, ...args: any[]): Promise<PromptStudioPromptView> {
    const variantIds = messageVariantIds(prompt.messages ?? []);
    const versions = await this.latestVersions(variantIds, ...args);
    const texts: Record<string, string> = {};
    const versionNumbers: Record<string, number> = {};
    for (const id of variantIds) {
      const version = versions.get(id);
      texts[id] = version?.body ?? "";
      versionNumbers[id] = version?.number ?? 1;
    }
    const evaluatorCount = (
      await this.select<PromptStudioEvaluator>(PromptStudioEvaluator, ...args)
    ).filter((row) => row.promptId === prompt.id).length;
    return {
      ...this.summary(prompt),
      texts,
      versions: versionNumbers,
      evaluatorCount,
    };
  }

  private async uniqueName(
    projectId: string,
    wanted: string,
    exceptId?: string,
    ...args: any[]
  ): Promise<boolean> {
    const rows = (await this.select<PromptStudioPrompt>(PromptStudioPrompt, ...args)).filter(
      (row) =>
        row.projectId === projectId &&
        row.id !== exceptId &&
        row.name.trim().toLowerCase() === wanted.trim().toLowerCase()
    );
    return rows.length === 0;
  }

  private async generatedName(projectId: string, ...args: any[]): Promise<string> {
    const rows = (await this.select<PromptStudioPrompt>(PromptStudioPrompt, ...args)).filter(
      (row) => row.projectId === projectId
    );
    const taken = new Set(rows.map((row) => row.name.trim().toLowerCase()));
    for (let n = 1; ; n += 1) {
      const candidate = `Prompt ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  async createPrompt(
    projectId: string,
    input: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioPromptView> {
    const { log, ctxArgs } = (await this.logCtx(args, "createPrompt", true)).for(
      this.createPrompt
    );
    await this.ensureProject(projectId, ...args);
    const body = input === undefined || input === null ? {} : input;
    if (!isPlainObject(body)) {
      throw new PromptStudioValidationError("The request body must be an object");
    }
    const requested = validateName(body.name, false);
    return this.withProjectQueue(projectId, async () => {
      const name = requested && requested.length
        ? requested
        : await this.generatedName(projectId, ...ctxArgs);
      if (!(await this.uniqueName(projectId, name, undefined, ...ctxArgs))) {
        throw new PromptStudioConflictError(
          `A prompt named "${name}" already exists in this project`
        );
      }
      const now = Date.now();
      const messages = defaultMessages();
      const variantIds = messageVariantIds(messages);
      const row = new PromptStudioPrompt({
        id: `prompt-${identifier()}`,
        projectId,
        name,
        revision: 1,
        params: {},
        variables: {},
        messages,
        createdAt: now,
        updatedAt: now,
      });
      const created = await this.repo(PromptStudioPrompt).create(row, ...ctxArgs);
      for (const variantId of variantIds) {
        await this.saveVersionRow(variantId, "", ...ctxArgs);
      }
      log.info(`Created prompt "${created.name}"`, { promptId: created.id });
      return this.view(created, ...ctxArgs);
    });
  }

  async getPrompt(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioPromptView> {
    await this.logCtx(args, "getPrompt", true);
    const row = await this.requirePromptRow(id, ...args);
    return this.view(row, ...args);
  }

  /**
   * @description Refuse a provider that runs tools of its own (a CLI provider)
   * @summary Prompt Studio calls a model directly and sends no tools, so a
   * provider whose descriptor carries `ownTools: true` is refused with `422`.
   * @param {string} provider - the provider id.
   * @throws {PromptStudioUnprocessableError} naming the provider.
   */
  assertProviderAllowed(provider: string): void {
    let llm: LlmLike | undefined;
    try {
      llm = Service.get<any>("harness-llm") as LlmLike;
    } catch {
      llm = undefined;
    }
    if (llm?.providerDescriptor?.(provider)?.ownTools === true) {
      throw new PromptStudioUnprocessableError(
        `Provider "${provider}" runs tools of its own and cannot be used in Prompt Studio`
      );
    }
  }

  private async capabilitiesFor(
    provider: string | undefined,
    model: string | undefined
  ): Promise<ModelInfoContext> {
    if (!provider || !model) return { supported: undefined, maxTemperature: 2 };
    let llm: LlmLike;
    try {
      llm = Service.get<any>("harness-llm") as LlmLike;
    } catch {
      return { supported: undefined, maxTemperature: 2 };
    }
    const descriptor = llm.providerDescriptor?.(provider);
    const known =
      !!descriptor &&
      Array.isArray(descriptor.models) &&
      descriptor.models.includes(model);
    if (!known || typeof llm.clientFor !== "function") {
      return { supported: undefined, maxTemperature: 2 };
    }
    let efforts: string[] | undefined;
    try {
      efforts =
        typeof llm.effortsOf === "function"
          ? [...(llm.effortsOf(provider, model) ?? [])]
          : undefined;
    } catch {
      efforts = undefined;
    }
    let client: any;
    try {
      client = await llm.clientFor(provider, model);
    } catch {
      return {
        supported: undefined,
        ...(efforts !== undefined ? { efforts } : {}),
        maxTemperature: 2,
      };
    }
    let supported: string[] | undefined;
    let protocol: string | undefined;
    try {
      supported =
        typeof client?.supportedParameters === "function"
          ? client.supportedParameters(model)
          : [];
      protocol = (client as any)?.providerId;
    } finally {
      if (client && client !== llm.client && typeof client.shutdown === "function") {
        await client.shutdown().catch(() => undefined);
      }
    }
    return {
      ...(supported !== undefined ? { supported: [...supported] } : {}),
      ...(efforts !== undefined ? { efforts } : {}),
      ...(protocol ? { protocol } : {}),
      maxTemperature: maxTemperatureFor(protocol),
    };
  }

  async patchPrompt(
    id: string,
    input: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioPromptView> {
    const { log, ctxArgs } = (await this.logCtx(args, "patchPrompt", true)).for(
      this.patchPrompt
    );
    const found = await this.requirePromptRow(id, ...args);
    if (!isPlainObject(input)) {
      throw new PromptStudioValidationError("The request body must be an object");
    }
    const requested = input as Record<string, unknown>;
    const revision = requested.revision;
    if (typeof revision !== "number" || !Number.isInteger(revision)) {
      throw new PromptStudioValidationError("revision must be an integer");
    }
    return this.withProjectQueue(found.projectId, async () => {
      const row = await this.requirePromptRow(id, ...ctxArgs);
      if (revision !== row.revision) {
        throw new PromptStudioConflictError(
          `Revision ${revision} is older than the stored revision ${row.revision}`
        );
      }
      const next = new PromptStudioPrompt({ ...row });
      let changed = false;

      if (requested.name !== undefined) {
        const name = validateName(requested.name, true)!;
        if (!(await this.uniqueName(row.projectId, name, row.id, ...ctxArgs))) {
          throw new PromptStudioConflictError(
            `A prompt named "${name}" already exists in this project`
          );
        }
        next.name = name;
        changed = true;
      }
      if (requested.notes !== undefined) {
        if (typeof requested.notes !== "string") {
          throw new PromptStudioValidationError("notes must be a string");
        }
        next.notes = requested.notes;
        changed = true;
      }
      if (requested.provider !== undefined) {
        if (typeof requested.provider !== "string" || !requested.provider.trim().length) {
          throw new PromptStudioValidationError("provider must be a non-empty string");
        }
        next.provider = requested.provider.trim();
        this.assertProviderAllowed(next.provider);
        changed = true;
      }
      if (requested.model !== undefined) {
        if (typeof requested.model !== "string" || !requested.model.trim().length) {
          throw new PromptStudioValidationError("model must be a non-empty string");
        }
        next.model = requested.model.trim();
        changed = true;
      }
      if (requested.messages !== undefined) {
        next.messages = validateMessages(requested.messages);
        changed = true;
      }
      const droppedVariantIds =
        requested.messages !== undefined
          ? messageVariantIds(row.messages ?? []).filter(
              (variantId) => !variantExists(next.messages ?? [], variantId)
            )
          : [];
      let requestedVariables: Record<string, string> | undefined;
      if (requested.variables !== undefined) {
        requestedVariables = validateVariables(requested.variables);
        changed = true;
      }
      if (requested.params !== undefined) {
        const capabilities = await this.capabilitiesFor(
          next.provider,
          next.model
        );
        next.params = validateParams(requested.params, {
          ...(capabilities.supported !== undefined
            ? { supported: capabilities.supported }
            : {}),
          ...(capabilities.efforts !== undefined
            ? { efforts: capabilities.efforts }
            : {}),
          maxTemperature: capabilities.maxTemperature ?? 2,
          stored: row.params ?? {},
        });
        changed = true;
      }
      let texts: Record<string, string> | undefined;
      if (requested.texts !== undefined) {
        texts = validateTexts(requested.texts);
        for (const variantId of Object.keys(texts)) {
          if (!variantExists(next.messages ?? [], variantId)) {
            throw new PromptStudioValidationError(
              `Unknown variant "${variantId}" in texts`
            );
          }
        }
        changed = true;
      }

      if (texts) {
        for (const [variantId, body] of Object.entries(texts)) {
          await this.saveVersionRow(variantId, body, ...ctxArgs);
        }
      }
      if (
        requested.messages !== undefined ||
        requested.texts !== undefined ||
        requested.variables !== undefined
      ) {
        // Prompt variables follow the saved texts: a new `{{name}}` joins with an empty value
        // and one no text uses any more is dropped on this save.
        const variantIds = textVariantIds(next.messages ?? []);
        const versions = await this.versionsForOwners(variantIds, ...ctxArgs);
        const used: string[] = [];
        for (const variantId of variantIds) {
          for (const name of templateVarNames(versions.get(variantId)?.body ?? "")) {
            if (!used.includes(name)) used.push(name);
          }
        }
        const base = requestedVariables ?? next.variables ?? {};
        const variables: Record<string, string> = {};
        for (const name of Object.keys(base)) {
          if (used.includes(name)) variables[name] = base[name];
        }
        for (const name of used) {
          if (!Object.prototype.hasOwnProperty.call(variables, name)) variables[name] = "";
        }
        if (JSON.stringify(next.variables ?? {}) !== JSON.stringify(variables)) {
          next.variables = variables;
          changed = true;
        }
      }
      if (!changed) {
        return this.view(row, ...ctxArgs);
      }
      next.revision = row.revision + 1;
      next.updatedAt = Date.now();
      const updated = await this.repo(PromptStudioPrompt).update(
        next,
        ...ctxArgs
      );
      if (droppedVariantIds.length) {
        await this.deleteUnusedVersionsForOwners(droppedVariantIds, ...ctxArgs);
      }
      log.info("Updated prompt", { promptId: updated.id, revision: updated.revision });
      return this.view(updated, ...ctxArgs);
    });
  }

  async duplicatePrompt(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioPromptView> {
    const { log, ctxArgs } = (await this.logCtx(args, "duplicatePrompt", true)).for(
      this.duplicatePrompt
    );
    const found = await this.requirePromptRow(id, ...args);
    return this.withProjectQueue(found.projectId, async () => {
      const original = await this.requirePromptRow(id, ...ctxArgs);
      const now = Date.now();
      const mapping = new Map<string, string>();
      const messages: PromptStudioMessage[] = cloneJson(original.messages ?? []).map(
        (message) => ({
          role: message.role,
          blocks: (message.blocks ?? []).map((block) => {
            const newBlockId = `block-${identifier()}`;
            const variants = (block.variants ?? []).map((variant) => {
              const newVariantId = `var-${identifier()}`;
              mapping.set(variant.id, newVariantId);
              return {
                id: newVariantId,
                ...(variant.name !== undefined ? { name: variant.name } : {}),
              };
            });
            return {
              ...block,
              id: newBlockId,
              variants,
              activeId: mapping.get(block.activeId) ?? block.activeId,
            };
          }),
        })
      );
      const name = await this.copyName(original.projectId, original.name, ...ctxArgs);
      const copy = new PromptStudioPrompt({
        id: `prompt-${identifier()}`,
        projectId: original.projectId,
        name,
        ...(original.notes !== undefined ? { notes: original.notes } : {}),
        revision: 1,
        ...(original.provider !== undefined ? { provider: original.provider } : {}),
        ...(original.model !== undefined ? { model: original.model } : {}),
        params: cloneJson(original.params ?? {}),
        variables: cloneJson(original.variables ?? {}),
        messages,
        createdAt: now,
        updatedAt: now,
      });
      const created = await this.repo(PromptStudioPrompt).create(copy, ...ctxArgs);
      const oldVersions = await this.versionsForOwners(
        messageVariantIds(original.messages ?? []),
        ...ctxArgs
      );
      for (const [oldId, newId] of mapping) {
        const body = oldVersions.get(oldId)?.body ?? "";
        await this.saveVersionRow(newId, body, ...ctxArgs);
      }
      const evaluators = (await this.select<PromptStudioEvaluator>(PromptStudioEvaluator, ...ctxArgs)).filter(
        (row) => row.promptId === original.id
      );
      for (const evaluator of evaluators) {
        const newId = `evaluator-${identifier()}`;
        await this.repo(PromptStudioEvaluator).create(
          new PromptStudioEvaluator({
            id: newId,
            promptId: created.id,
            name: evaluator.name,
            description: evaluator.description,
            kind: evaluator.kind,
            enabled: evaluator.enabled,
            order: evaluator.order,
            createdAt: now,
            updatedAt: now,
          }),
          ...ctxArgs
        );
        const version = await this.latestVersion(evaluator.id, ...ctxArgs);
        if (version) await this.saveVersionRow(newId, version.body, ...ctxArgs);
      }
      log.info("Duplicated prompt", { from: original.id, to: created.id });
      return this.view(created, ...ctxArgs);
    });
  }

  private async copyName(projectId: string, base: string, ...args: any[]): Promise<string> {
    const rows = (await this.select<PromptStudioPrompt>(PromptStudioPrompt, ...args)).filter(
      (row) => row.projectId === projectId
    );
    const taken = new Set(rows.map((row) => row.name.trim().toLowerCase()));
    for (let n = 1; ; n += 1) {
      const candidate = `${base} copy${n === 1 ? "" : ` ${n}`}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  async deletePrompt(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const { log, ctxArgs } = (await this.logCtx(args, "deletePrompt", true)).for(
      this.deletePrompt
    );
    const found = await this.requirePromptRow(id, ...args);
    await this.withProjectQueue(found.projectId, async () => {
      const row = await this.requirePromptRow(id, ...ctxArgs);
      const completions = (
        await this.select<PromptStudioCompletion>(PromptStudioCompletion, ...ctxArgs)
      ).filter((completion) => completion.promptId === row.id);
      if (completions.some((c) => c.status === "queued" || c.status === "running")) {
        throw new PromptStudioConflictError(
          "The prompt has a queued or running completion"
        );
      }
      const evaluators = (
        await this.select<PromptStudioEvaluator>(PromptStudioEvaluator, ...ctxArgs)
      ).filter((evaluator) => evaluator.promptId === row.id);
      const owners = new Set<string>([
        ...messageVariantIds(row.messages ?? []),
        ...evaluators.map((evaluator) => evaluator.id),
      ]);
      const itemIds = new Set(
        (
          await this.select<PromptStudioItem>(PromptStudioItem, ...ctxArgs)
        ).map((item) => item.id)
      );
      for (const completion of completions) {
        for (const fragment of completion.fragments ?? []) {
          if (fragment.refId && !itemIds.has(fragment.refId)) {
            owners.add(fragment.refId);
          }
        }
      }
      const versions = (
        await this.select<PromptStudioVersion>(PromptStudioVersion, ...ctxArgs)
      ).filter((version) => owners.has(version.ownerId));
      for (const version of versions) {
        await this.deleteRow(PromptStudioVersion, version.id, ...ctxArgs);
      }
      for (const completion of completions) {
        await this.deleteRow(PromptStudioCompletion, completion.id, ...ctxArgs);
      }
      for (const evaluator of evaluators) {
        await this.deleteRow(PromptStudioEvaluator, evaluator.id, ...ctxArgs);
      }
      await this.deleteRow(PromptStudioPrompt, row.id, ...ctxArgs);
      log.info("Deleted prompt", { promptId: row.id });
    });
  }

  // --------------------------------------------------------------- versions

  async versionsForOwners(
    ownerIds: string[],
    ...args: any[]
  ): Promise<Map<string, PromptStudioVersion>> {
    const wanted = new Set(ownerIds);
    const rows = (await this.select<PromptStudioVersion>(PromptStudioVersion, ...args)).filter(
      (version) => wanted.has(version.ownerId)
    );
    const latest = new Map<string, PromptStudioVersion>();
    for (const version of rows) {
      const current = latest.get(version.ownerId);
      if (!current || version.number > current.number) {
        latest.set(version.ownerId, version);
      }
    }
    return latest;
  }

  async latestVersions(
    ownerIds: string[],
    ...args: any[]
  ): Promise<Map<string, PromptStudioVersion>> {
    return this.versionsForOwners(ownerIds, ...args);
  }

  async latestVersion(ownerId: string, ...args: any[]): Promise<PromptStudioVersion | undefined> {
    return (await this.versionsForOwners([ownerId], ...args)).get(ownerId);
  }

  /**
   * @description Delete the unused versions of dropped variants, items or evaluators
   * @summary A version a completion already used is kept: it is the frozen
   * record of what that completion sent.
   * @param {string[]} ownerIds - owners whose versions were dropped.
   * @param {...any} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   */
  private async deleteUnusedVersionsForOwners(
    ownerIds: string[],
    ...args: any[]
  ): Promise<void> {
    const wanted = new Set(ownerIds);
    if (!wanted.size) return;
    const versions = (
      await this.select<PromptStudioVersion>(PromptStudioVersion, ...args)
    ).filter(
      (version) =>
        wanted.has(version.ownerId) &&
        (version.usedAt === undefined || version.usedAt === null)
    );
    for (const version of versions) {
      await this.deleteRow(PromptStudioVersion, version.id, ...args);
    }
  }

  private async saveVersionRow(
    ownerId: string,
    body: string,
    ...args: any[]
  ): Promise<PromptStudioVersion> {
    if (typeof ownerId !== "string" || !ownerId.length) {
      throw new PromptStudioValidationError("version ownerId is required");
    }
    if (typeof body !== "string") {
      throw new PromptStudioValidationError("version body must be a string");
    }
    const head = await this.latestVersion(ownerId, ...args);
    const now = Date.now();
    if (!head) {
      return this.repo(PromptStudioVersion).create(
        new PromptStudioVersion({
          id: `version-${identifier()}`,
          ownerId,
          number: 1,
          body,
          createdAt: now,
          updatedAt: now,
        }),
        ...(args as [])
      );
    }
    if ((head.body ?? "") === body) return head;
    const used = head.usedAt !== undefined && head.usedAt !== null;
    if (used) {
      return this.repo(PromptStudioVersion).create(
        new PromptStudioVersion({
          id: `version-${identifier()}`,
          ownerId,
          number: head.number + 1,
          body,
          createdAt: now,
          updatedAt: now,
        }),
        ...(args as [])
      );
    }
    const updated = new PromptStudioVersion({
      ...head,
      body,
      updatedAt: now,
    });
    return this.repo(PromptStudioVersion).update(
      updated,
      ...(args as [])
    );
  }

  /** Save text for a variant, item or evaluator (unchanged text reuses the head; a changed unused head is updated in place). */
  async saveVersion(
    ownerId: string,
    body: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioVersion> {
    await this.logCtx(args, "saveVersion", true);
    return this.saveVersionRow(ownerId, body, ...args);
  }

  /** Save text for an owner of a project through that project's queue. */
  async saveOwnerVersion(
    projectId: string,
    ownerId: string,
    body: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioVersion> {
    await this.logCtx(args, "saveOwnerVersion", true);
    return this.withProjectQueue(projectId, () =>
      this.saveVersionRow(ownerId, body, ...args)
    );
  }

  async markVersionsUsed(
    versionIds: string[],
    ...args: any[]
  ): Promise<void> {
    const wanted = new Set(versionIds);
    const versions = (await this.select<PromptStudioVersion>(PromptStudioVersion, ...args)).filter(
      (version) => wanted.has(version.id) && version.usedAt === undefined
    );
    const now = Date.now();
    for (const version of versions) {
      await this.repo(PromptStudioVersion).update(
        new PromptStudioVersion({ ...version, usedAt: now, updatedAt: now }),
        ...(args as [])
      );
    }
  }

  // --------------------------------------------------------------- datasets

  async listDatasets(
    projectId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioDatasetSummary[]> {
    await this.logCtx(args, "listDatasets", true);
    await this.ensureProject(projectId, ...args);
    const datasets = (
      await this.select<PromptStudioDataset>(PromptStudioDataset, ...args)
    )
      .filter((dataset) => dataset.projectId === projectId)
      .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
    const items = await this.select<PromptStudioItem>(PromptStudioItem, ...args);
    return datasets.map((dataset) => ({
      id: dataset.id,
      projectId: dataset.projectId,
      name: dataset.name,
      prefix: dataset.prefix ?? "",
      suffix: dataset.suffix ?? "",
      createdAt: dataset.createdAt,
      updatedAt: dataset.updatedAt,
      itemCount: items.filter((item) => item.datasetId === dataset.id).length,
    }));
  }

  /** Create a dataset (used by spec 3 and by tests). */
  async createDataset(
    projectId: string,
    input: { name: string; prefix?: string; suffix?: string },
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioDataset> {
    await this.logCtx(args, "createDataset", true);
    await this.ensureProject(projectId, ...args);
    const now = Date.now();
    return this.repo(PromptStudioDataset).create(
      new PromptStudioDataset({
        id: `dataset-${identifier()}`,
        projectId,
        name: input.name,
        prefix: input.prefix ?? "",
        suffix: input.suffix ?? "",
        createdAt: now,
        updatedAt: now,
      }),
      ...(args as [])
    );
  }

  /** Create an item of a dataset and its first empty version. */
  async createItem(
    datasetId: string,
    input: { name?: string; order?: number },
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioItem> {
    await this.logCtx(args, "createItem", true);
    const dataset = await this.readRow<PromptStudioDataset>(
      PromptStudioDataset,
      datasetId,
      ...args
    );
    if (!dataset) {
      throw new PromptStudioNotFoundError(`Unknown dataset "${datasetId}"`);
    }
    const id = `item-${identifier()}`;
    const now = Date.now();
    const item = await this.repo(PromptStudioItem).create(
      new PromptStudioItem({
        id,
        datasetId,
        ...(input.name !== undefined ? { name: input.name } : {}),
        order: input.order ?? 0,
        createdAt: now,
        updatedAt: now,
      }),
      ...(args as [])
    );
    await this.saveVersionRow(item.id, "", ...(args as []));
    return item;
  }

  async itemNames(ids: string[], ...args: any[]): Promise<Map<string, string>> {
    const wanted = new Set(ids);
    const items = (await this.select<PromptStudioItem>(PromptStudioItem, ...args)).filter(
      (item) => wanted.has(item.id)
    );
    const names = new Map<string, string>();
    for (const item of items) {
      if (item.name !== undefined) names.set(item.id, item.name);
    }
    return names;
  }

  async versionsFor(ownerIds: string[], ...args: any[]): Promise<Map<string, PromptStudioVersion>> {
    return this.versionsForOwners(ownerIds, ...args);
  }

  async projectVariables(projectId: string, ...args: any[]): Promise<Record<string, string>> {
    const row = await this.readRow<PromptStudioProject>(
      PromptStudioProject,
      projectId,
      ...args
    );
    return row?.variables ? cloneJson(row.variables) : {};
  }

  /** Variables of a project as name/value pairs, in their stored order. */
  async listProjectVariables(
    projectId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioVariablePair[]> {
    await this.logCtx(args, "listProjectVariables", true);
    await this.ensureProject(projectId, ...args);
    const variables = await this.projectVariables(projectId, ...args);
    return Object.entries(variables).map(([name, value]) => ({ name, value }));
  }

  /** Replace the variables of a project; an empty list clears them. */
  async putProjectVariables(
    projectId: string,
    input: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioVariablePair[]> {
    await this.logCtx(args, "putProjectVariables", true);
    await this.ensureProject(projectId, ...args);
    const variables = validateProjectVariablesInput(input);
    await this.setProjectVariables(projectId, variables, ...args);
    return Object.entries(variables).map(([name, value]) => ({ name, value }));
  }

  // ------------------------------------------------------------- completions

  async createCompletion(
    row: PromptStudioCompletion,
    ...args: any[]
  ): Promise<PromptStudioCompletion> {
    return this.repo(PromptStudioCompletion).create(row, ...(args as []));
  }

  async readCompletion(id: string, ...args: any[]): Promise<PromptStudioCompletion | undefined> {
    return this.readRow<PromptStudioCompletion>(PromptStudioCompletion, id, ...args);
  }

  async updateCompletion(
    row: PromptStudioCompletion,
    ...args: any[]
  ): Promise<PromptStudioCompletion> {
    return this.repo(PromptStudioCompletion).update(row, ...(args as []));
  }

  async completionsForPrompt(promptId: string, ...args: any[]): Promise<PromptStudioCompletion[]> {
    return (await this.select<PromptStudioCompletion>(PromptStudioCompletion, ...args)).filter(
      (row) => row.promptId === promptId
    );
  }

  async allCompletions(...args: any[]): Promise<PromptStudioCompletion[]> {
    return this.select<PromptStudioCompletion>(PromptStudioCompletion, ...args);
  }

  completionView(row: PromptStudioCompletion): PromptStudioCompletionView {
    return {
      id: row.id,
      projectId: row.projectId,
      promptId: row.promptId,
      ...(row.batchId !== undefined ? { batchId: row.batchId } : {}),
      status: row.status,
      provider: row.provider,
      model: row.model,
      ...(row.answeredModel !== undefined ? { answeredModel: row.answeredModel } : {}),
      params: cloneJson(row.params ?? {}),
      sent: cloneJson(row.sent ?? []),
      hash: row.hash,
      fragments: cloneJson(row.fragments ?? []),
      variables: cloneJson(row.variables ?? []),
      refs: row.refs ?? "",
      ...(row.output !== undefined ? { output: row.output } : {}),
      ...(row.error !== undefined ? { error: row.error } : {}),
      ...(row.usage !== undefined ? { usage: cloneJson(row.usage) } : {}),
      ...(row.cost !== undefined ? { cost: row.cost } : {}),
      ...(row.currency !== undefined ? { currency: row.currency } : {}),
      priceKnown: row.priceKnown === true,
      ...(row.startedAt !== undefined ? { startedAt: row.startedAt } : {}),
      ...(row.durationMs !== undefined ? { durationMs: row.durationMs } : {}),
      ...(row.rating !== undefined ? { rating: row.rating } : {}),
      ...(row.archivedAt !== undefined ? { archivedAt: row.archivedAt } : {}),
      evaluations: cloneJson(row.evaluations ?? []),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async listCompletions(
    promptId: string,
    pageQuery: unknown,
    limitQuery: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioCompletionPage> {
    await this.logCtx(args, "listCompletions", true);
    await this.requirePromptRow(promptId, ...args);
    const parse = (value: unknown, name: string, fallback: number, max?: number): number => {
      if (value === undefined || value === null || value === "") return fallback;
      if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        throw new PromptStudioValidationError(`${name} must be a positive integer`);
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed) || parsed < 1 || (max !== undefined && parsed > max)) {
        throw new PromptStudioValidationError(
          max !== undefined
            ? `${name} must be a positive integer up to ${max}`
            : `${name} must be a positive integer`
        );
      }
      return parsed;
    };
    const page = parse(pageQuery, "page", 1);
    const limit = parse(
      limitQuery,
      "limit",
      PROMPT_STUDIO_LIMITS.completionsPage,
      PROMPT_STUDIO_LIMITS.completionsPageMax
    );
    const rows = (await this.completionsForPrompt(promptId, ...args)).sort(
      (left, right) => right.createdAt - left.createdAt || right.id.localeCompare(left.id)
    );
    const costsByCurrency = new Map<string, number>();
    for (const row of rows) {
      if (
        row.priceKnown !== true ||
        typeof row.cost !== "number" ||
        !Number.isFinite(row.cost) ||
        typeof row.currency !== "string" ||
        !row.currency.length
      ) {
        continue;
      }
      costsByCurrency.set(
        row.currency,
        (costsByCurrency.get(row.currency) ?? 0) + row.cost
      );
    }
    const costs: PromptStudioCostTotal[] = [...costsByCurrency.entries()]
      .map(([currency, cost]) => ({ currency, cost }))
      .sort((left, right) => left.currency.localeCompare(right.currency));
    const unpricedCount = rows.filter(
      (row) => row.status === "done" && row.priceKnown !== true
    ).length;
    const start = (page - 1) * limit;
    return {
      rows: rows.slice(start, start + limit).map((row) => this.completionView(row)),
      total: rows.length,
      costs,
      unpricedCount,
    };
  }

  // ------------------------------------------------------------- model info

  async modelInfo(
    providerValue: unknown,
    modelValue: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioModelInfo> {
    await this.logCtx(args, "modelInfo", true);
    if (
      typeof providerValue !== "string" ||
      !providerValue.trim().length ||
      typeof modelValue !== "string" ||
      !modelValue.trim().length
    ) {
      throw new PromptStudioValidationError("provider and model are required");
    }
    const provider = providerValue.trim();
    const model = modelValue.trim();
    let llm: LlmLike | undefined;
    try {
      llm = Service.get<any>("harness-llm") as LlmLike;
    } catch {
      llm = undefined;
    }
    let cost: CostLike | undefined;
    try {
      cost = Service.get<any>("harness-cost") as CostLike;
    } catch {
      cost = undefined;
    }
    const descriptor = llm?.providerDescriptor?.(provider);
    const known =
      !!descriptor &&
      Array.isArray(descriptor.models) &&
      descriptor.models.includes(model);
    const price = cost?.priceFor?.(provider, model);
    const contextValue =
      descriptor?.modelCapabilities?.[model]?.contextWindow ??
      llm?.contextWindow?.(provider, model);
    const contextWindow =
      typeof contextValue === "number" && Number.isFinite(contextValue) && contextValue > 0
        ? contextValue
        : "unknown";
    let efforts: string[] = [];
    let supportedParameters: string[] = [];
    let protocol: string | undefined;
    let maxTemperature: number | undefined;
    if (known) {
      const capabilities = await this.capabilitiesFor(provider, model);
      efforts = capabilities.efforts ?? [];
      supportedParameters = capabilities.supported ?? [];
      protocol = capabilities.protocol;
      maxTemperature = capabilities.maxTemperature;
    }
    return {
      provider,
      model,
      priceKnown: !!price,
      ...(price
        ? {
            inputPerMillion: price.inputPerMillion,
            outputPerMillion: price.outputPerMillion,
            currency: price.currency,
          }
        : {}),
      contextWindow,
      efforts: [...efforts],
      supportedParameters,
      ...(protocol ? { protocol } : {}),
      ...(maxTemperature !== undefined ? { maxTemperature } : {}),
    };
  }

  /** Store the variables of a prompt (used by spec 2 and by tests). */
  async setPromptVariables(
    promptId: string,
    variables: Record<string, string>,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioPromptView> {
    await this.logCtx(args, "setPromptVariables", true);
    const prompt = await this.requirePromptRow(promptId, ...args);
    return this.withProjectQueue(prompt.projectId, async () => {
      const current = await this.requirePromptRow(promptId, ...args);
      const updated = await this.repo(PromptStudioPrompt).update(
        new PromptStudioPrompt({
          ...current,
          variables: cloneJson(variables ?? {}),
          updatedAt: Date.now(),
        }),
        ...(args as [])
      );
      return this.view(updated as PromptStudioPrompt, ...args);
    });
  }

  /** Store the variables of a project. */
  async setProjectVariables(
    projectId: string,
    variables: Record<string, string>,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioProject> {
    await this.logCtx(args, "setProjectVariables", true);
    await this.ensureProject(projectId, ...args);
    return this.withProjectQueue(projectId, async () => {
      const current = await this.readRow<PromptStudioProject>(
        PromptStudioProject,
        projectId,
        ...args
      );
      const now = Date.now();
      const row = new PromptStudioProject({
        id: projectId,
        variables: cloneJson(variables ?? {}),
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      });
      return current
        ? this.repo(PromptStudioProject).update(row, ...(args as []))
        : this.repo(PromptStudioProject).create(row, ...(args as []));
    });
  }

  /** Create an evaluator with its first config version (used by spec 5 and by tests). */
  async createEvaluator(
    promptId: string,
    input: {
      name: string;
      description?: string;
      kind: string;
      enabled?: boolean;
      order?: number;
      body?: string;
    },
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioEvaluator> {
    await this.logCtx(args, "createEvaluator", true);
    const prompt = await this.requirePromptRow(promptId, ...args);
    return this.withProjectQueue(prompt.projectId, async () => {
      const id = `evaluator-${identifier()}`;
      const now = Date.now();
      const created = await this.repo(PromptStudioEvaluator).create(
        new PromptStudioEvaluator({
          id,
          promptId,
          name: input.name,
          description: input.description ?? "",
          kind: input.kind,
          enabled: input.enabled !== false,
          order: input.order ?? 0,
          createdAt: now,
          updatedAt: now,
        }),
        ...(args as [])
      );
      await this.saveVersionRow(id, input.body ?? "", ...(args as []));
      return created as PromptStudioEvaluator;
    });
  }

  /** Read the evaluators of a prompt with their latest config text. */
  async listEvaluators(
    promptId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<Array<Record<string, any>>> {
    await this.logCtx(args, "listEvaluators", true);
    const rows = (
      await this.select<PromptStudioEvaluator>(PromptStudioEvaluator, ...args)
    )
      .filter((row) => row.promptId === promptId)
      .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
    const versions = await this.latestVersions(
      rows.map((row) => row.id),
      ...args
    );
    return rows.map((row) => ({
      id: row.id,
      promptId: row.promptId,
      name: row.name,
      description: row.description,
      kind: row.kind,
      enabled: row.enabled,
      order: row.order,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      ...(versions.get(row.id) ? { text: versions.get(row.id)!.body } : {}),
    }));
  }

  /** Compose a prompt inside the project queue and freeze the completion fields. */
  async composeAndCreate(
    promptId: string,
    build: (
      prompt: PromptStudioPrompt,
      composed: ComposedPrompt
    ) => Promise<PromptStudioCompletion>
  ): Promise<PromptStudioCompletion> {
    const prompt = await this.requirePromptRow(promptId);
    return this.withProjectQueue(prompt.projectId, async () => {
      const current = await this.requirePromptRow(promptId);
      const activeIds = [
        ...new Set(
          (current.messages ?? []).flatMap((message) =>
            (message.blocks ?? []).map((block) => block.activeId)
          )
        ),
      ];
      const dataIds = [
        ...new Set(
          (current.messages ?? []).flatMap((message) =>
            (message.blocks ?? [])
              .filter((block) => block.kind === "data")
              .map((block) => block.activeId)
          )
        ),
      ];
      const versions = await this.versionsForOwners(activeIds);
      const projectVariables = await this.projectVariables(current.projectId);
      const itemNames = await this.itemNames(dataIds);
      const composed = composePrompt(current, versions, projectVariables, itemNames);
      return build(current, composed);
    });
  }

}

export { cloneJson, identifier, isPlainObject };
