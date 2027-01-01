import { PROMPT_STUDIO_LIMITS } from "../shared/constants.js";
import type { PromptStudioMessage } from "../shared/contracts.js";
import { PromptStudioValidationError } from "../shared/errors.js";
import { setOwnProperty } from "../shared/own.js";
import { isTemplateVarName } from "../shared/template.js";

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function messageVariantIds(messages: PromptStudioMessage[]): string[] {
  const ids: string[] = [];
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      for (const variant of block.variants ?? []) ids.push(variant.id);
    }
  }
  return ids;
}

export function variantExists(messages: PromptStudioMessage[], id: string): boolean {
  return messageVariantIds(messages).includes(id);
}

export function validateName(value: unknown, required: boolean): string | undefined {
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

export function validateMessages(value: unknown): PromptStudioMessage[] {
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

export function validateVariables(value: unknown): Record<string, string> {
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
    setOwnProperty(out, name, raw);
  }
  return out;
}

export function validateProjectVariablesInput(value: unknown): Record<string, string> {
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
    setOwnProperty(out, entry.name, entry.value);
  }
  return out;
}

/** Variant ids of the text blocks of every message, in reading order. */
export function textVariantIds(messages: PromptStudioMessage[]): string[] {
  const ids: string[] = [];
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (block.kind !== "text") continue;
      for (const variant of block.variants ?? []) ids.push(variant.id);
    }
  }
  return ids;
}

export function validateTexts(value: unknown): Record<string, string> {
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

/** Dataset fields accepted on create and patch. */
export interface PromptStudioDatasetInput {
  name?: string;
  prefix?: string;
  suffix?: string;
  /** `updatedAt` of the dataset the editor was based on, on patch only. */
  baseUpdatedAt?: number;
}

function validateBaseUpdatedAt(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new PromptStudioValidationError("baseUpdatedAt must be a non-negative integer");
  }
  return value;
}

function rejectUnknownKeys(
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

/**
 * @description Validate the body of `POST /prompt-studio/projects/:projectId/datasets`
 * @summary Accepts `name`, `prefix` and `suffix`; an absent body or name creates a default
 * dataset and absent affixes start empty. An unknown field, a non-string field, a blank name or a
 * name longer than 200 characters answers `400`.
 * @param {unknown} input - the request body.
 * @return {PromptStudioDatasetInput} the validated fields.
 * @function validateDatasetCreateInput
 */
export function validateDatasetCreateInput(input: unknown): PromptStudioDatasetInput {
  const body = input === undefined || input === null ? {} : input;
  if (!isPlainObject(body)) {
    throw new PromptStudioValidationError("The request body must be an object");
  }
  rejectUnknownKeys(body, ["name", "prefix", "suffix"], "The dataset body");
  const out: PromptStudioDatasetInput = {};
  const name = validateName(body.name, false);
  if (name !== undefined) out.name = name;
  for (const key of ["prefix", "suffix"] as const) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "string") {
      throw new PromptStudioValidationError(`${key} must be a string`);
    }
    out[key] = body[key] as string;
  }
  return out;
}

/**
 * @description Validate the body of `PATCH /prompt-studio/datasets/:id`
 * @summary Accepts `name`, `prefix`, `suffix` and the optional `baseUpdatedAt` (the dataset
 * `updatedAt` the editor was based on); an unknown field, a non-string field, a blank name, a
 * name longer than 200 characters or a `baseUpdatedAt` that is not a non-negative integer
 * answers `400`.
 * @param {unknown} input - the request body.
 * @return {PromptStudioDatasetInput} the validated fields.
 * @function validateDatasetPatchInput
 */
export function validateDatasetPatchInput(input: unknown): PromptStudioDatasetInput {
  if (!isPlainObject(input)) {
    throw new PromptStudioValidationError("The request body must be an object");
  }
  rejectUnknownKeys(input, ["name", "prefix", "suffix", "baseUpdatedAt"], "The dataset body");
  const out: PromptStudioDatasetInput = {};
  if (input.name !== undefined) out.name = validateName(input.name, true)!;
  for (const key of ["prefix", "suffix"] as const) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== "string") {
      throw new PromptStudioValidationError(`${key} must be a string`);
    }
    out[key] = input[key] as string;
  }
  const baseUpdatedAt = validateBaseUpdatedAt(input.baseUpdatedAt);
  if (baseUpdatedAt !== undefined) out.baseUpdatedAt = baseUpdatedAt;
  return out;
}

/** Item fields accepted on create. */
export interface PromptStudioItemCreateInput {
  text?: string;
  name?: string;
  order?: number;
}

/** Item fields accepted on patch. */
export interface PromptStudioItemPatchInput {
  text?: string;
  name?: string;
  baseVersion?: number;
  /** `updatedAt` of the item the editor was based on. */
  baseUpdatedAt?: number;
}

function validateItemName(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new PromptStudioValidationError("name must be a string");
  }
  if (value.length > PROMPT_STUDIO_LIMITS.nameMax) {
    throw new PromptStudioValidationError(
      `name must be at most ${PROMPT_STUDIO_LIMITS.nameMax} characters`
    );
  }
  return value;
}

function validateItemText(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new PromptStudioValidationError("text must be a string");
  }
  return value;
}

/**
 * @description Validate the body of `POST /prompt-studio/datasets/:id/items`
 * @summary Accepts `text` and `name`; a non-string field or an unknown field answers `400`.
 * @param {unknown} input - the request body.
 * @return {PromptStudioItemCreateInput} the validated fields.
 * @function validateItemCreateInput
 */
export function validateItemCreateInput(input: unknown): PromptStudioItemCreateInput {
  const body = input === undefined || input === null ? {} : input;
  if (!isPlainObject(body)) {
    throw new PromptStudioValidationError("The request body must be an object");
  }
  rejectUnknownKeys(body, ["text", "name", "order"], "The item body");
  const out: PromptStudioItemCreateInput = {};
  const text = validateItemText(body.text);
  if (text !== undefined) out.text = text;
  const name = validateItemName(body.name);
  if (name !== undefined) out.name = name;
  if (body.order !== undefined) {
    if (typeof body.order !== "number" || !Number.isInteger(body.order)) {
      throw new PromptStudioValidationError("order must be an integer");
    }
    out.order = body.order;
  }
  return out;
}

/**
 * @description Validate the body of `PATCH /prompt-studio/items/:id`
 * @summary Accepts `text`, `name`, the optional `baseVersion` (the head version number the
 * editor was based on) and the optional `baseUpdatedAt` (the item `updatedAt` the editor was
 * based on); a non-string text or name, a `baseVersion` that is not a positive integer, a
 * `baseUpdatedAt` that is not a non-negative integer or an unknown field answers `400`.
 * @param {unknown} input - the request body.
 * @return {PromptStudioItemPatchInput} the validated fields.
 * @function validateItemPatchInput
 */
export function validateItemPatchInput(input: unknown): PromptStudioItemPatchInput {
  if (!isPlainObject(input)) {
    throw new PromptStudioValidationError("The request body must be an object");
  }
  rejectUnknownKeys(input, ["text", "name", "baseVersion", "baseUpdatedAt"], "The item body");
  const out: PromptStudioItemPatchInput = {};
  const text = validateItemText(input.text);
  if (text !== undefined) out.text = text;
  const name = validateItemName(input.name);
  if (name !== undefined) out.name = name;
  if (input.baseVersion !== undefined) {
    if (
      typeof input.baseVersion !== "number" ||
      !Number.isInteger(input.baseVersion) ||
      input.baseVersion < 1
    ) {
      throw new PromptStudioValidationError("baseVersion must be a positive integer");
    }
    out.baseVersion = input.baseVersion;
  }
  const baseUpdatedAt = validateBaseUpdatedAt(input.baseUpdatedAt);
  if (baseUpdatedAt !== undefined) out.baseUpdatedAt = baseUpdatedAt;
  return out;
}
