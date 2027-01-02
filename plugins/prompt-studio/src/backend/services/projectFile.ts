/**
 * @module harness-prompt-studio/backend/services/projectFile
 * @description Whole-file validation of the Prompt Studio project file (door 1 of spec 6).
 * @summary Every record of a project file is checked before anything is written: the format and
 * version, the variables, every dataset with its items and versions, every prompt with its
 * messages, blocks, variants, texts, versions and evaluators, and every completion when present.
 * Any invalid record answers `422` and writes nothing. Shared validators that raise `400` are
 * mapped to `422` here, since the whole file is what is refused. Times must be real dates, token
 * counts and costs must be non-negative, a priced completion must carry its cost and currency, a
 * completion still `queued` or `running` is imported as `interrupted`, data blocks must name a
 * dataset and items the file defines, and a file nested deeper than the depth limit is refused.
 */
import type {
  PromptStudioFileCompletion,
  PromptStudioFileDataset,
  PromptStudioFileEvaluator,
  PromptStudioFileItem,
  PromptStudioFilePrompt,
  PromptStudioFileVersion,
  PromptStudioProjectFile,
} from "../../shared/project-file.js";
import {
  PROMPT_STUDIO_FILE_FORMAT,
  PROMPT_STUDIO_FILE_VERSION,
} from "../../shared/project-file.js";
import type {
  PromptStudioCompletionStatus,
  PromptStudioMessage,
  PromptStudioParams,
  PromptStudioRating,
  PromptStudioEvaluationState,
  PromptStudioFragment,
  PromptStudioSentMessage,
  PromptStudioUsage,
  PromptStudioVariableValue,
  PromptStudioVariables,
} from "../../shared/contracts.js";
import { PROMPT_STUDIO_RATINGS } from "../../shared/contracts.js";
import {
  PROMPT_STUDIO_EVALUATOR_KINDS,
  isPromptStudioEvaluatorKind,
  validateEvaluatorConfig,
} from "../../shared/evaluators.js";
import {
  PromptStudioUnprocessableError,
  PromptStudioValidationError,
} from "../../shared/errors.js";
import { validateParams } from "../../shared/params.js";
import { setOwnProperty } from "../../shared/own.js";
import { codeEvaluatorSyntaxError } from "./CodeEvaluatorRunner.js";
import {
  validateMessages,
  validateName,
  validateVariables,
} from "../validation.js";

const COMPLETION_STATUSES: readonly PromptStudioCompletionStatus[] = [
  "queued",
  "running",
  "done",
  "failed",
  "cancelled",
  "interrupted",
];

const EVALUATION_STATUSES: readonly PromptStudioEvaluationState["status"][] = [
  "running",
  "passed",
  "failed",
  "error",
];

function fail(message: string): never {
  throw new PromptStudioUnprocessableError(message);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function objectAt(value: unknown, what: string): Record<string, unknown> {
  if (!isObject(value)) fail(`${what} must be an object`);
  return value;
}

function stringAt(value: unknown, what: string, nonEmpty = false): string {
  if (typeof value !== "string") fail(`${what} must be a string`);
  if (nonEmpty && !value.length) fail(`${what} must not be empty`);
  return value;
}

function optionalString(value: unknown, what: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  return stringAt(value, what);
}

/** Largest value a JavaScript `Date` accepts (epoch milliseconds). */
const MAX_DATE_MS = 8_640_000_000_000_000;

/** Largest nesting depth accepted in a project file record. */
export const PROMPT_STUDIO_FILE_MAX_DEPTH = 64;

function timeAt(value: unknown, what: string): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_DATE_MS
  ) {
    fail(`${what} must be a valid time no later than ${MAX_DATE_MS}`);
  }
  return value;
}

function optionalTime(value: unknown, what: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  return timeAt(value, what);
}

function integerAt(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    fail(`${what} must be an integer`);
  }
  return value;
}

function nonNegativeIntegerAt(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    fail(`${what} must be a non-negative integer`);
  }
  return value;
}

/** Refuse an input nested deeper than {@link PROMPT_STUDIO_FILE_MAX_DEPTH} without recursing. */
function assertDepth(value: unknown): void {
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  while (stack.length) {
    const { value: current, depth } = stack.pop()!;
    if (!current || typeof current !== "object") continue;
    if (depth >= PROMPT_STUDIO_FILE_MAX_DEPTH) {
      fail(`The project file is nested too deeply (at most ${PROMPT_STUDIO_FILE_MAX_DEPTH} levels)`);
    }
    for (const child of Array.isArray(current) ? current : Object.values(current)) {
      if (child && typeof child === "object") stack.push({ value: child, depth: depth + 1 });
    }
  }
}

/** Run a shared validator, turning its `400` into the `422` of an invalid file record. */
function asFileError<T>(what: string, work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof PromptStudioUnprocessableError) throw error;
    if (error instanceof PromptStudioValidationError) {
      fail(`${what}: ${error.message}`);
    }
    throw error;
  }
}

function validateFileVersionRows(value: unknown, what: string): PromptStudioFileVersion[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(`${what} must be an array`);
  const seen = new Set<number>();
  return value.map((entry, index) => {
    const source = objectAt(entry, `${what}[${index}]`);
    const number = integerAt(source.number, `${what}[${index}].number`);
    if (number < 1) fail(`${what}[${index}].number must be a positive integer`);
    if (seen.has(number)) fail(`${what} repeats version number ${number}`);
    seen.add(number);
    const body = stringAt(source.body, `${what}[${index}].body`);
    const id = optionalString(source.id, `${what}[${index}].id`);
    const usedAt = optionalTime(source.usedAt, `${what}[${index}].usedAt`);
    const createdAt = optionalTime(source.createdAt, `${what}[${index}].createdAt`);
    const updatedAt = optionalTime(source.updatedAt, `${what}[${index}].updatedAt`);
    return {
      ...(id !== undefined ? { id } : {}),
      number,
      body,
      ...(usedAt !== undefined ? { usedAt } : {}),
      ...(createdAt !== undefined ? { createdAt } : {}),
      ...(updatedAt !== undefined ? { updatedAt } : {}),
    };
  });
}

function validateFileItem(value: unknown, what: string): PromptStudioFileItem {
  const source = objectAt(value, what);
  const id = stringAt(source.id, `${what}.id`, true);
  const name = optionalString(source.name, `${what}.name`);
  if (name !== undefined && name.length > 200) fail(`${what}.name must be at most 200 characters`);
  const order = integerAt(source.order, `${what}.order`);
  const createdAt = optionalTime(source.createdAt, `${what}.createdAt`);
  const updatedAt = optionalTime(source.updatedAt, `${what}.updatedAt`);
  if (!Array.isArray(source.versions)) fail(`${what}.versions must be an array`);
  const versions = validateFileVersionRows(source.versions, `${what}.versions`);
  return {
    id,
    ...(name !== undefined ? { name } : {}),
    order,
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
    versions,
  };
}

function validateFileDataset(value: unknown, what: string): PromptStudioFileDataset {
  const source = objectAt(value, what);
  const id = stringAt(source.id, `${what}.id`, true);
  const name = asFileError(`${what}.name`, () => validateName(source.name, true))!;
  const prefix = optionalString(source.prefix, `${what}.prefix`) ?? "";
  const suffix = optionalString(source.suffix, `${what}.suffix`) ?? "";
  const createdAt = optionalTime(source.createdAt, `${what}.createdAt`);
  const updatedAt = optionalTime(source.updatedAt, `${what}.updatedAt`);
  if (!Array.isArray(source.items)) fail(`${what}.items must be an array`);
  const items = source.items.map((item, index) =>
    validateFileItem(item, `${what}.items[${index}]`)
  );
  return {
    id,
    name,
    prefix,
    suffix,
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
    items,
  };
}

function validateFileEvaluator(value: unknown, what: string): PromptStudioFileEvaluator {
  const source = objectAt(value, what);
  const id = stringAt(source.id, `${what}.id`, true);
  const name = asFileError(`${what}.name`, () => validateName(source.name, true))!;
  const description = optionalString(source.description, `${what}.description`) ?? "";
  if (description.length > 5000) fail(`${what}.description must be at most 5000 characters`);
  if (!isPromptStudioEvaluatorKind(source.kind)) {
    fail(`${what}.kind must be one of ${PROMPT_STUDIO_EVALUATOR_KINDS.join(", ")}`);
  }
  const kind = source.kind;
  if (source.enabled !== undefined && typeof source.enabled !== "boolean") {
    fail(`${what}.enabled must be a boolean`);
  }
  const enabled = source.enabled !== false;
  const order = source.order === undefined ? 0 : integerAt(source.order, `${what}.order`);
  if (source.config === undefined) fail(`${what}.config is required`);
  const config = asFileError(`${what}.config`, () =>
    validateEvaluatorConfig(kind, source.config)
  );
  if (kind === "code") {
    const failure = codeEvaluatorSyntaxError((config as { code: string }).code);
    if (failure) fail(`${what}.config.code does not parse: ${failure}`);
  }
  const createdAt = optionalTime(source.createdAt, `${what}.createdAt`);
  const updatedAt = optionalTime(source.updatedAt, `${what}.updatedAt`);
  let versions: PromptStudioFileVersion[] | undefined;
  if (source.versions !== undefined) {
    versions = validateFileVersionRows(source.versions, `${what}.versions`);
    for (let index = 0; index < versions.length; index += 1) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(versions[index].body);
      } catch {
        fail(`${what}.versions[${index}].body must be a JSON configuration`);
      }
      const versionConfig = asFileError(`${what}.versions[${index}].body`, () =>
        validateEvaluatorConfig(kind, parsed)
      );
      if (kind === "code") {
        const failure = codeEvaluatorSyntaxError((versionConfig as { code: string }).code);
        if (failure) {
          fail(`${what}.versions[${index}].body.code does not parse: ${failure}`);
        }
      }
    }
  }
  return {
    id,
    name,
    description,
    kind,
    enabled,
    order,
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
    config,
    ...(versions !== undefined ? { versions } : {}),
  };
}

function validateFilePrompt(
  value: unknown,
  what: string,
  datasets: ReadonlyMap<string, ReadonlySet<string>>,
  itemOwner: ReadonlyMap<string, string>
): PromptStudioFilePrompt {
  const source = objectAt(value, what);
  const id = stringAt(source.id, `${what}.id`, true);
  const name = asFileError(`${what}.name`, () => validateName(source.name, true))!;
  const notes = optionalString(source.notes, `${what}.notes`);
  const provider = optionalString(source.provider, `${what}.provider`);
  if (provider !== undefined && !provider.trim().length) {
    fail(`${what}.provider must not be blank`);
  }
  const model = optionalString(source.model, `${what}.model`);
  if (model !== undefined && !model.trim().length) {
    fail(`${what}.model must not be blank`);
  }
  const params = asFileError(`${what}.params`, () => validateParams(source.params ?? {}));
  const variables = asFileError(`${what}.variables`, () =>
    validateVariables(source.variables ?? {})
  );
  const messages: PromptStudioMessage[] = asFileError(`${what}.messages`, () =>
    validateMessages(source.messages)
  );
  for (const message of messages) {
    for (const block of message.blocks ?? []) {
      if (block.kind !== "data") continue;
      const items = block.datasetId ? datasets.get(block.datasetId) : undefined;
      if (!block.datasetId || !items) {
        fail(`${what}.messages data block "${block.id}" names unknown dataset "${block.datasetId ?? ""}"`);
      }
      if (items.size) {
        if (!items.has(block.activeId)) {
          fail(`${what}.messages data block "${block.id}" names unknown item "${block.activeId}"`);
        }
      } else {
        const owner = itemOwner.get(block.activeId);
        if (owner !== undefined && owner !== block.datasetId) {
          fail(`${what}.messages data block "${block.id}" names an item of another dataset`);
        }
      }
    }
  }
  const variantIds = new Set<string>();
  for (const message of messages) {
    for (const block of message.blocks ?? []) {
      for (const variant of block.variants ?? []) variantIds.add(variant.id);
    }
  }
  const texts: Record<string, string> = {};
  if (source.texts !== undefined) {
    const raw = objectAt(source.texts, `${what}.texts`);
    for (const [variantId, body] of Object.entries(raw)) {
      if (!variantIds.has(variantId)) {
        fail(`${what}.texts names unknown variant "${variantId}"`);
      }
      if (typeof body !== "string") fail(`${what}.texts["${variantId}"] must be a string`);
      setOwnProperty(texts, variantId, body);
    }
  }
  const versions: Record<string, number> = {};
  if (source.versions !== undefined) {
    const raw = objectAt(source.versions, `${what}.versions`);
    for (const [variantId, number] of Object.entries(raw)) {
      if (!variantIds.has(variantId)) {
        fail(`${what}.versions names unknown variant "${variantId}"`);
      }
      if (typeof number !== "number" || !Number.isInteger(number) || number < 1) {
        fail(`${what}.versions["${variantId}"] must be a positive integer`);
      }
      setOwnProperty(versions, variantId, number);
    }
  }
  let variantVersions: Record<string, PromptStudioFileVersion[]> | undefined;
  if (source.variantVersions !== undefined) {
    const raw = objectAt(source.variantVersions, `${what}.variantVersions`);
    variantVersions = {};
    for (const [variantId, rows] of Object.entries(raw)) {
      if (!variantIds.has(variantId)) {
        fail(`${what}.variantVersions names unknown variant "${variantId}"`);
      }
      setOwnProperty(
        variantVersions,
        variantId,
        validateFileVersionRows(rows, `${what}.variantVersions["${variantId}"]`)
      );
    }
  }
  const createdAt = optionalTime(source.createdAt, `${what}.createdAt`);
  const updatedAt = optionalTime(source.updatedAt, `${what}.updatedAt`);
  let evaluators: PromptStudioFileEvaluator[] = [];
  if (source.evaluators !== undefined) {
    if (!Array.isArray(source.evaluators)) fail(`${what}.evaluators must be an array`);
    evaluators = source.evaluators.map((entry, index) =>
      validateFileEvaluator(entry, `${what}.evaluators[${index}]`)
    );
  }
  return {
    id,
    name,
    ...(notes !== undefined ? { notes } : {}),
    ...(provider !== undefined ? { provider: provider.trim() } : {}),
    ...(model !== undefined ? { model: model.trim() } : {}),
    params,
    variables,
    messages,
    texts,
    versions,
    ...(variantVersions !== undefined ? { variantVersions } : {}),
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
    evaluators,
  };
}

function validateFileCompletion(
  value: unknown,
  what: string,
  promptIds: ReadonlySet<string>
): PromptStudioFileCompletion {
  const source = objectAt(value, what);
  const id = stringAt(source.id, `${what}.id`, true);
  const promptId = stringAt(source.promptId, `${what}.promptId`, true);
  if (!promptIds.has(promptId)) fail(`${what}.promptId names no prompt of the file`);
  const status = source.status;
  if (typeof status !== "string" || !COMPLETION_STATUSES.includes(status as PromptStudioCompletionStatus)) {
    fail(`${what}.status must be one of ${COMPLETION_STATUSES.join(", ")}`);
  }
  // A completion still queued or running in the source installation never resumes here: an
  // imported one lands `interrupted` like the ones a restart leaves behind.
  const importedStatus = status as PromptStudioCompletionStatus;
  const normalizedStatus: PromptStudioCompletionStatus =
    importedStatus === "queued" || importedStatus === "running"
      ? "interrupted"
      : importedStatus;
  const provider = stringAt(source.provider, `${what}.provider`);
  const model = stringAt(source.model, `${what}.model`);
  const answeredModel = optionalString(source.answeredModel, `${what}.answeredModel`);
  const batchId = optionalString(source.batchId, `${what}.batchId`);
  const params = asFileError(`${what}.params`, () => validateParams(source.params ?? {}));
  if (!Array.isArray(source.sent)) fail(`${what}.sent must be an array`);
  const sent: PromptStudioSentMessage[] = source.sent.map((entry, index) => {
    const message = objectAt(entry, `${what}.sent[${index}]`);
    if (message.role !== "system" && message.role !== "user") {
      fail(`${what}.sent[${index}].role must be "system" or "user"`);
    }
    return { role: message.role, text: stringAt(message.text, `${what}.sent[${index}].text`) };
  });
  const hash = stringAt(source.hash, `${what}.hash`);
  if (!Array.isArray(source.fragments)) fail(`${what}.fragments must be an array`);
  const fragments: PromptStudioFragment[] = source.fragments.map((entry, index) => {
    const fragment = objectAt(entry, `${what}.fragments[${index}]`);
    const role = fragment.role;
    if (role !== "system" && role !== "user") {
      fail(`${what}.fragments[${index}].role must be "system" or "user"`);
    }
    const blockId = stringAt(fragment.blockId, `${what}.fragments[${index}].blockId`);
    const refId = stringAt(fragment.refId, `${what}.fragments[${index}].refId`);
    const versionId = stringAt(fragment.versionId, `${what}.fragments[${index}].versionId`);
    const versionNumber = integerAt(
      fragment.versionNumber,
      `${what}.fragments[${index}].versionNumber`
    );
    const text = stringAt(fragment.text, `${what}.fragments[${index}].text`);
    const blockName = optionalString(fragment.blockName, `${what}.fragments[${index}].blockName`);
    const refName = optionalString(fragment.refName, `${what}.fragments[${index}].refName`);
    const template = optionalString(fragment.template, `${what}.fragments[${index}].template`);
    return {
      role,
      blockId,
      ...(blockName !== undefined ? { blockName } : {}),
      refId,
      ...(refName !== undefined ? { refName } : {}),
      versionId,
      versionNumber,
      text,
      ...(template !== undefined ? { template } : {}),
    };
  });
  if (!Array.isArray(source.variables)) fail(`${what}.variables must be an array`);
  const variables: PromptStudioVariableValue[] = source.variables.map((entry, index) => {
    const variable = objectAt(entry, `${what}.variables[${index}]`);
    const scope = variable.scope;
    if (scope !== "project" && scope !== "prompt") {
      fail(`${what}.variables[${index}].scope must be "project" or "prompt"`);
    }
    return {
      name: stringAt(variable.name, `${what}.variables[${index}].name`),
      scope,
      value: stringAt(variable.value, `${what}.variables[${index}].value`),
    };
  });
  const refs = stringAt(source.refs, `${what}.refs`);
  const output = optionalString(source.output, `${what}.output`);
  const error = optionalString(source.error, `${what}.error`);
  let usage: PromptStudioUsage | undefined;
  if (source.usage !== undefined && source.usage !== null) {
    const raw = objectAt(source.usage, `${what}.usage`);
    const inputTokens = nonNegativeIntegerAt(raw.inputTokens, `${what}.usage.inputTokens`);
    const outputTokens = nonNegativeIntegerAt(raw.outputTokens, `${what}.usage.outputTokens`);
    usage = { inputTokens, outputTokens };
    for (const key of [
      "totalTokens",
      "cacheReadTokens",
      "cacheWriteTokens",
      "reasoningTokens",
    ] as const) {
      if (raw[key] !== undefined) {
        Object.assign(usage, { [key]: nonNegativeIntegerAt(raw[key], `${what}.usage.${key}`) });
      }
    }
    if (raw.serviceTier !== undefined) {
      usage.serviceTier = stringAt(raw.serviceTier, `${what}.usage.serviceTier`);
    }
  }
  let cost: number | undefined;
  if (source.cost !== undefined && source.cost !== null) {
    if (typeof source.cost !== "number" || !Number.isFinite(source.cost)) {
      fail(`${what}.cost must be a finite number`);
    }
    if (source.cost < 0) fail(`${what}.cost must not be negative`);
    cost = source.cost;
  }
  const currency = optionalString(source.currency, `${what}.currency`);
  if (typeof source.priceKnown !== "boolean") {
    fail(`${what}.priceKnown must be a boolean`);
  }
  if (source.priceKnown === true) {
    if (cost === undefined) fail(`${what}.cost is required when priceKnown is true`);
    if (!currency || !currency.trim().length) {
      fail(`${what}.currency is required when priceKnown is true`);
    }
  }
  const startedAt = optionalTime(source.startedAt, `${what}.startedAt`);
  const durationMs = optionalTime(source.durationMs, `${what}.durationMs`);
  let rating: PromptStudioRating | undefined;
  if (source.rating !== undefined && source.rating !== null) {
    if (
      typeof source.rating !== "string" ||
      !(PROMPT_STUDIO_RATINGS as readonly string[]).includes(source.rating)
    ) {
      fail(`${what}.rating must be one of ${PROMPT_STUDIO_RATINGS.join(", ")}`);
    }
    rating = source.rating as PromptStudioRating;
  }
  const archivedAt = optionalTime(source.archivedAt, `${what}.archivedAt`);
  let evaluations: PromptStudioEvaluationState[] = [];
  if (source.evaluations !== undefined) {
    if (!Array.isArray(source.evaluations)) fail(`${what}.evaluations must be an array`);
    evaluations = source.evaluations.map((entry, index) => {
      const evaluation = objectAt(entry, `${what}.evaluations[${index}]`);
      const statusValue = evaluation.status;
      if (
        typeof statusValue !== "string" ||
        !EVALUATION_STATUSES.includes(statusValue as PromptStudioEvaluationState["status"])
      ) {
        fail(`${what}.evaluations[${index}].status must be one of ${EVALUATION_STATUSES.join(", ")}`);
      }
      const state: PromptStudioEvaluationState = {
        evaluatorId: stringAt(evaluation.evaluatorId, `${what}.evaluations[${index}].evaluatorId`),
        versionId: stringAt(evaluation.versionId, `${what}.evaluations[${index}].versionId`),
        status: statusValue as PromptStudioEvaluationState["status"],
      };
      for (const key of ["reason", "evaluatorName", "kind", "rule"] as const) {
        if (evaluation[key] !== undefined) {
          state[key] = stringAt(evaluation[key], `${what}.evaluations[${index}].${key}`);
        }
      }
      for (const key of ["configVersion"] as const) {
        if (evaluation[key] !== undefined) {
          state[key] = integerAt(evaluation[key], `${what}.evaluations[${index}].${key}`);
        }
      }
      if (evaluation.score !== undefined) {
        if (typeof evaluation.score !== "number" || !Number.isFinite(evaluation.score)) {
          fail(`${what}.evaluations[${index}].score must be a finite number`);
        }
        state.score = evaluation.score;
      }
      if (evaluation.config !== undefined) state.config = evaluation.config;
      return state;
    });
  }
  const createdAt = timeAt(source.createdAt, `${what}.createdAt`);
  const updatedAt = timeAt(source.updatedAt, `${what}.updatedAt`);
  return {
    id,
    promptId,
    ...(batchId !== undefined ? { batchId } : {}),
    status: normalizedStatus,
    provider,
    model,
    ...(answeredModel !== undefined ? { answeredModel } : {}),
    params: params as PromptStudioParams,
    sent,
    hash,
    fragments,
    variables,
    refs,
    ...(output !== undefined ? { output } : {}),
    ...(error !== undefined ? { error } : {}),
    ...(usage !== undefined ? { usage } : {}),
    ...(cost !== undefined ? { cost } : {}),
    ...(currency !== undefined ? { currency } : {}),
    priceKnown: source.priceKnown,
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
    ...(rating !== undefined ? { rating } : {}),
    ...(archivedAt !== undefined ? { archivedAt } : {}),
    evaluations,
    createdAt,
    updatedAt,
  };
}

/**
 * @description Validate a whole Prompt Studio project file before anything is written
 * @summary `format` must be `prompt-studio` and `version` must be `1`; every dataset, item,
 * prompt, evaluator and completion must be valid. Any violation answers `422` with a message
 * naming the record and the field, and the caller writes nothing.
 * @param {unknown} input - the parsed request body.
 * @return {PromptStudioProjectFile} the validated file with normalized records.
 * @throws {PromptStudioUnprocessableError} for an invalid file or record.
 * @function validateProjectFile
 */
export function validateProjectFile(input: unknown): PromptStudioProjectFile {
  assertDepth(input);
  const source = objectAt(input, "The project file");
  if (source.format !== PROMPT_STUDIO_FILE_FORMAT) {
    fail(`format must be "${PROMPT_STUDIO_FILE_FORMAT}"`);
  }
  if (source.version !== PROMPT_STUDIO_FILE_VERSION) {
    fail(`version must be ${PROMPT_STUDIO_FILE_VERSION}`);
  }
  const variables: PromptStudioVariables = asFileError("variables", () =>
    validateVariables(source.variables ?? {})
  );
  if (!Array.isArray(source.datasets)) fail("datasets must be an array");
  const datasets = source.datasets.map((entry, index) =>
    validateFileDataset(entry, `datasets[${index}]`)
  );
  const datasetItems = new Map<string, Set<string>>();
  const itemOwner = new Map<string, string>();
  for (const dataset of datasets) {
    const items = datasetItems.get(dataset.id) ?? new Set<string>();
    for (const item of dataset.items) {
      if (itemOwner.has(item.id)) {
        fail(`datasets repeat item id "${item.id}"`);
      }
      items.add(item.id);
      itemOwner.set(item.id, dataset.id);
    }
    datasetItems.set(dataset.id, items);
  }
  if (!Array.isArray(source.prompts)) fail("prompts must be an array");
  const prompts = source.prompts.map((entry, index) =>
    validateFilePrompt(entry, `prompts[${index}]`, datasetItems, itemOwner)
  );
  const promptIds = new Set(prompts.map((prompt) => prompt.id));
  let completions: PromptStudioFileCompletion[] | undefined;
  if (source.completions !== undefined) {
    if (!Array.isArray(source.completions)) fail("completions must be an array");
    completions = source.completions.map((entry, index) =>
      validateFileCompletion(entry, `completions[${index}]`, promptIds)
    );
  }
  return {
    format: PROMPT_STUDIO_FILE_FORMAT,
    version: PROMPT_STUDIO_FILE_VERSION,
    variables,
    datasets,
    prompts,
    ...(completions !== undefined ? { completions } : {}),
  };
}
