/**
 * @module harness-prompt-studio/backend/services/evaluators
 * @description Evaluator routes and helpers of Prompt Studio
 * @summary One module owns the evaluator list, create, patch and delete routes, the six-evaluator
 * limit (`409`), the config version rule (an executed version never changes; saving changed
 * config creates the next version, an unused head is updated in place), the validation of every
 * kind (door 2), the regex guard through the core scoring seam, the judge provider and model
 * check and the save-time external URL check.
 */
import { randomUUID } from "node:crypto";
import { Service } from "@decaf-ts/core";
import type { PromptStudioEvaluatorView } from "../../shared/contracts.js";
import {
  PROMPT_STUDIO_EVALUATOR_KINDS,
  evaluatorRule,
  isPromptStudioEvaluatorKind,
  readEvaluatorConfig,
  validateEvaluatorConfig,
  type PromptStudioCodeConfig,
  type PromptStudioEvaluatorConfig,
  type PromptStudioExternalConfig,
  type PromptStudioJudgeConfig,
  type PromptStudioRegexConfig,
} from "../../shared/evaluators.js";
import {
  PromptStudioConflictError,
  PromptStudioNotFoundError,
  PromptStudioValidationError,
} from "../../shared/errors.js";
import { PromptStudioEvaluator } from "../../shared/models/PromptStudioEvaluator.js";
import { PromptStudioVersion } from "../../shared/models/PromptStudioVersion.js";
import { isPlainObject, validateName } from "../validation.js";
import { codeEvaluatorSyntaxError } from "./CodeEvaluatorRunner.js";
import { validateExternalUrl } from "./ExternalEvaluatorClient.js";
import type { PromptStudioService } from "./PromptStudioService.js";

/** Maximum evaluators one prompt keeps. */
export const PROMPT_STUDIO_EVALUATORS_MAX = 6;

function identifier(): string {
  return randomUUID();
}

function rejectUnknown(
  source: Record<string, unknown>,
  allowed: readonly string[],
  what: string
): void {
  for (const key of Object.keys(source)) {
    if (!allowed.includes(key)) {
      throw new PromptStudioValidationError(`${what} does not take "${key}"`);
    }
  }
}

/** The judge evaluator must name a configured provider and one of its models. */
function assertJudgeConfigured(config: PromptStudioJudgeConfig): void {
  let llm: any;
  try {
    llm = Service.get<any>("harness-llm");
  } catch {
    llm = undefined;
  }
  const descriptor = llm?.providerDescriptor?.(config.provider);
  const known =
    !!descriptor &&
    Array.isArray(descriptor.models) &&
    descriptor.models.includes(config.model);
  const configured =
    typeof llm?.isConfigured === "function" ? llm.isConfigured(config.provider) : true;
  if (!known || !configured) {
    throw new PromptStudioValidationError(
      `The judge needs a configured provider and model ("${config.provider}" / "${config.model}")`
    );
  }
}

/** A regex config passes the core guard (length and unsafe-pattern checks) at save. */
async function assertRegexSafe(
  config: PromptStudioRegexConfig,
  ...args: any[]
): Promise<void> {
  let evals: any;
  try {
    evals = Service.get<any>("harness-evals");
  } catch {
    evals = undefined;
  }
  if (!evals || typeof evals.scoreOutput !== "function") return;
  const result = await evals.scoreOutput(
    { id: "evaluator", kind: "regex", config: { pattern: config.pattern } },
    "",
    "",
    undefined,
    ...args
  );
  const reason = String(result?.reason ?? "");
  const guardRefusal =
    reason.startsWith("regex pattern exceeds") ||
    reason.startsWith("regex pattern is unsafe") ||
    reason.startsWith("invalid regex");
  if (
    (result?.status === "failed" || result?.status === "error") &&
    guardRefusal
  ) {
    throw new PromptStudioValidationError(reason);
  }
}

async function assertConfigAllowed(
  kind: string,
  config: PromptStudioEvaluatorConfig,
  ...args: any[]
): Promise<void> {
  if (kind === "regex") {
    await assertRegexSafe(config as PromptStudioRegexConfig, ...args);
  } else if (kind === "judge") {
    assertJudgeConfigured(config as PromptStudioJudgeConfig);
  } else if (kind === "external") {
    validateExternalUrl((config as PromptStudioExternalConfig).url);
  } else if (kind === "code") {
    const failure = codeEvaluatorSyntaxError((config as PromptStudioCodeConfig).code);
    if (failure) {
      throw new PromptStudioValidationError(`The code does not parse: ${failure}`);
    }
  }
}

function validateDescription(value: unknown, required: boolean): string | undefined {
  if (value === undefined) {
    if (required) return "";
    return undefined;
  }
  if (typeof value !== "string") {
    throw new PromptStudioValidationError("description must be a string");
  }
  if (value.length > 5000) {
    throw new PromptStudioValidationError("description must be at most 5000 characters");
  }
  return value;
}

/** View of one evaluator row with its head configuration version. */
export async function evaluatorView(
  studio: PromptStudioService,
  row: PromptStudioEvaluator,
  ...args: any[]
): Promise<PromptStudioEvaluatorView & { text?: string }> {
  const head = await studio.latestVersion(row.id, ...args);
  const body = head?.body ?? "";
  const parsed = readEvaluatorConfig(row.kind, body);
  const view: PromptStudioEvaluatorView & { text?: string } = {
    id: row.id,
    promptId: row.promptId,
    name: row.name,
    description: row.description ?? "",
    kind: row.kind,
    enabled: row.enabled !== false,
    order: row.order ?? 0,
    configVersion: head?.number ?? 1,
    versionId: head?.id ?? "",
    executed: head?.usedAt !== undefined && head?.usedAt !== null,
    config: (parsed ?? {}) as unknown as Record<string, unknown>,
    ...(head ? { text: body } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
  return view;
}

/**
 * @description List the evaluators of a prompt in their order
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} promptId - the prompt.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<Array<PromptStudioEvaluatorView & { text?: string }>>} the evaluators.
 * @function listEvaluators
 */
export async function listEvaluators(
  studio: PromptStudioService,
  promptId: string,
  ...args: any[]
): Promise<Array<PromptStudioEvaluatorView & { text?: string }>> {
  await studio.requirePromptRow(promptId, ...args);
  const rows = (await studio.select<PromptStudioEvaluator>(PromptStudioEvaluator, ...args))
    .filter((row) => row.promptId === promptId)
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
  const out: Array<PromptStudioEvaluatorView & { text?: string }> = [];
  for (const row of rows) out.push(await evaluatorView(studio, row, ...args));
  return out;
}

/**
 * @description Create an evaluator of a prompt with its config as version 1
 * @summary `404` for an unknown prompt, `400` for an invalid body, kind or config (and for an
 * unsafe regex, an unconfigured judge provider/model, a blocked external URL or code that does
 * not parse), `409` when the prompt already has six evaluators.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} promptId - the prompt.
 * @param {unknown} input - body with `name`, `kind`, `description?` and `config`.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioEvaluatorView>} the created evaluator.
 * @function createEvaluator
 */
export async function createEvaluator(
  studio: PromptStudioService,
  promptId: string,
  input: unknown,
  ...args: any[]
): Promise<PromptStudioEvaluatorView> {
  const prompt = await studio.requirePromptRow(promptId, ...args);
  if (!isPlainObject(input)) {
    throw new PromptStudioValidationError("The request body must be an object");
  }
  rejectUnknown(input, ["name", "kind", "description", "config"], "The evaluator body");
  const name = validateName(input.name, true)!;
  if (!isPromptStudioEvaluatorKind(input.kind)) {
    throw new PromptStudioValidationError(
      `kind must be one of ${PROMPT_STUDIO_EVALUATOR_KINDS.join(", ")}`
    );
  }
  const kind = input.kind;
  const description = input.description === undefined ? "" : input.description;
  if (typeof description !== "string") {
    throw new PromptStudioValidationError("description must be a string");
  }
  if (description.length > 5000) {
    throw new PromptStudioValidationError("description must be at most 5000 characters");
  }
  if (input.config === undefined) {
    throw new PromptStudioValidationError("config is required");
  }
  const config = validateEvaluatorConfig(kind, input.config);
  await assertConfigAllowed(kind, config, ...args);
  return studio.withProjectQueue(prompt.projectId, async () => {
    const existing = (
      await studio.select<PromptStudioEvaluator>(PromptStudioEvaluator, ...args)
    ).filter((row) => row.promptId === promptId);
    if (existing.length >= PROMPT_STUDIO_EVALUATORS_MAX) {
      throw new PromptStudioConflictError(
        `A prompt keeps at most ${PROMPT_STUDIO_EVALUATORS_MAX} evaluators`
      );
    }
    const id = `evaluator-${identifier()}`;
    const now = Date.now();
    const order = existing.length
      ? Math.max(...existing.map((row) => row.order ?? 0)) + 1
      : 0;
    const row = new PromptStudioEvaluator({
      id,
      promptId,
      name,
      description,
      kind,
      enabled: true,
      order,
      createdAt: now,
      updatedAt: now,
    });
    const created = (await studio.repo(PromptStudioEvaluator).create(row, ...(args as []))) as PromptStudioEvaluator;
    await studio.saveVersionRow(id, JSON.stringify(config), ...args);
    return evaluatorView(studio, created, ...args);
  });
}

interface EvaluatorPatch {
  name?: string;
  description?: string;
  enabled?: boolean;
  confirmCode?: boolean;
  config?: PromptStudioEvaluatorConfig;
  baseVersion?: number;
  baseUpdatedAt?: number;
}

/**
 * @description Update an evaluator: name, description, enabled and config
 * @summary Changing the config of a version with `usedAt` creates version `number + 1` and
 * leaves the old version unchanged; the unused head is updated in place. Code configs must
 * parse as the body of the evaluate function (`400` otherwise). An optional
 * `baseVersion` refuses a stale tab with `409` when the config version moved, and an optional
 * `baseUpdatedAt` (the row `updatedAt` the edit started from) refuses any stale tab with `409`
 * even when the version number did not move (an unexecuted head or a name, description or
 * enabled change), so a second tab never silently overwrites the first. Enabling a code
 * evaluator (`enabled: true`) additionally requires `confirmCode: true` and `baseUpdatedAt`
 * (`400` without either) so the person confirmed the code they saw; a stale `baseUpdatedAt`
 * answers `409` and the code is not enabled. `updatedAt` always moves forward.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} id - the evaluator id.
 * @param {unknown} input - patch body.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioEvaluatorView>} the stored evaluator.
 * @function patchEvaluator
 */
export async function patchEvaluator(
  studio: PromptStudioService,
  id: string,
  input: unknown,
  ...args: any[]
): Promise<PromptStudioEvaluatorView> {
  if (!isPlainObject(input)) {
    throw new PromptStudioValidationError("The request body must be an object");
  }
  rejectUnknown(
    input,
    ["name", "description", "enabled", "confirmCode", "config", "baseVersion", "baseUpdatedAt"],
    "The evaluator body"
  );
  const patch: EvaluatorPatch = {};
  if (input.name !== undefined) patch.name = validateName(input.name, true);
  if (input.description !== undefined) {
    patch.description = validateDescription(input.description, true);
  }
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") {
      throw new PromptStudioValidationError("enabled must be a boolean");
    }
    patch.enabled = input.enabled;
  }
  if (input.confirmCode !== undefined) {
    if (typeof input.confirmCode !== "boolean") {
      throw new PromptStudioValidationError("confirmCode must be a boolean");
    }
    patch.confirmCode = input.confirmCode;
  }
  if (input.baseVersion !== undefined) {
    if (
      typeof input.baseVersion !== "number" ||
      !Number.isInteger(input.baseVersion) ||
      input.baseVersion < 1
    ) {
      throw new PromptStudioValidationError("baseVersion must be a positive integer");
    }
    patch.baseVersion = input.baseVersion;
  }
  if (input.baseUpdatedAt !== undefined) {
    if (
      typeof input.baseUpdatedAt !== "number" ||
      !Number.isInteger(input.baseUpdatedAt) ||
      input.baseUpdatedAt < 0
    ) {
      throw new PromptStudioValidationError("baseUpdatedAt must be a non-negative integer");
    }
    patch.baseUpdatedAt = input.baseUpdatedAt;
  }
  if (input.config !== undefined) {
    patch.config = input.config as PromptStudioEvaluatorConfig;
  }
  const found = await studio.readRow<PromptStudioEvaluator>(PromptStudioEvaluator, id, ...args);
  if (!found) {
    throw new PromptStudioNotFoundError(`Unknown evaluator "${id}"`);
  }
  if (patch.config !== undefined) {
    patch.config = validateEvaluatorConfig(found.kind, patch.config);
    await assertConfigAllowed(found.kind, patch.config, ...args);
  }
  const prompt = await studio.requirePromptRow(found.promptId, ...args);
  return studio.withProjectQueue(prompt.projectId, async () => {
    const current = await studio.readRow<PromptStudioEvaluator>(
      PromptStudioEvaluator,
      id,
      ...args
    );
    if (!current) {
      throw new PromptStudioNotFoundError(`Unknown evaluator "${id}"`);
    }
    const head = await studio.latestVersion(id, ...args);
    if (patch.enabled === true && current.kind === "code") {
      if (patch.confirmCode !== true) {
        throw new PromptStudioValidationError(
          "Enabling a code evaluator requires confirmCode: true"
        );
      }
      if (patch.baseUpdatedAt === undefined) {
        throw new PromptStudioValidationError(
          "Enabling a code evaluator requires baseUpdatedAt"
        );
      }
    }
    if (
      patch.baseVersion !== undefined &&
      head &&
      head.number !== patch.baseVersion
    ) {
      throw new PromptStudioConflictError(
        `Evaluator "${id}" was changed by another tab (version ${head.number}, base ${patch.baseVersion})`
      );
    }
    if (
      patch.baseUpdatedAt !== undefined &&
      current.updatedAt !== patch.baseUpdatedAt
    ) {
      throw new PromptStudioConflictError(
        `Evaluator "${id}" was changed by another tab (updated ${current.updatedAt}, base ${patch.baseUpdatedAt})`
      );
    }
    if (patch.config !== undefined) {
      await studio.saveVersionRow(id, JSON.stringify(patch.config), ...args);
    }
    const updatedAt = Math.max(Date.now(), (current.updatedAt ?? 0) + 1);
    const update = new PromptStudioEvaluator({
      ...current,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      updatedAt,
    });
    const stored = (await studio.repo(PromptStudioEvaluator).update(update, ...(args as []))) as PromptStudioEvaluator;
    return evaluatorView(studio, stored, ...args);
  });
}

/**
 * @description Delete an evaluator and its config versions
 * @summary Completed evaluations keep their frozen name, kind, version and rule: they read after
 * the evaluator is deleted.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} id - the evaluator id.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<void>}
 * @function deleteEvaluator
 */
export async function deleteEvaluator(
  studio: PromptStudioService,
  id: string,
  ...args: any[]
): Promise<void> {
  const found = await studio.readRow<PromptStudioEvaluator>(PromptStudioEvaluator, id, ...args);
  if (!found) {
    throw new PromptStudioNotFoundError(`Unknown evaluator "${id}"`);
  }
  const prompt = await studio.requirePromptRow(found.promptId, ...args);
  await studio.withProjectQueue(prompt.projectId, async () => {
    const versions = (
      await studio.select<PromptStudioVersion>(PromptStudioVersion, ...args)
    ).filter((version) => version.ownerId === id);
    for (const version of versions) {
      await studio.deleteRow(PromptStudioVersion, version.id, ...args);
    }
    await studio.deleteRow(PromptStudioEvaluator, id, ...args);
  });
}

/** Runtime view of one enabled evaluator, read for a completion run. */
export interface EvaluatorRuntime {
  id: string;
  versionId: string;
  name: string;
  kind: string;
  configVersion: number;
  config: PromptStudioEvaluatorConfig | undefined;
  rawConfig: unknown;
  rule: string;
}

/**
 * @description Read the enabled evaluators of a prompt with their head config, in order
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} promptId - the prompt.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<EvaluatorRuntime[]>} the enabled evaluators.
 * @function enabledEvaluators
 */
export async function enabledEvaluators(
  studio: PromptStudioService,
  promptId: string,
  ...args: any[]
): Promise<EvaluatorRuntime[]> {
  const rows = (await studio.select<PromptStudioEvaluator>(PromptStudioEvaluator, ...args))
    .filter((row) => row.promptId === promptId && row.enabled !== false)
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
  if (!rows.length) return [];
  const heads = await studio.versionsForOwners(
    rows.map((row) => row.id),
    ...args
  );
  return rows.map((row) => {
    const head = heads.get(row.id);
    const body = head?.body ?? "";
    const parsed = readEvaluatorConfig(row.kind, body);
    const rawConfig = parsed ?? safeParse(body);
    return {
      id: row.id,
      versionId: head?.id ?? "",
      name: row.name,
      kind: row.kind,
      configVersion: head?.number ?? 1,
      config: parsed,
      rawConfig,
      rule: evaluatorRule(row.kind, rawConfig),
    };
  });
}

function safeParse(body: string): unknown {
  try {
    return JSON.parse(body || "null");
  } catch {
    return undefined;
  }
}
