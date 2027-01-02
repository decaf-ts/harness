/**
 * @module harness-prompt-studio/backend/services/forgeFile
 * @description Conversion of a Promptmetheus Forge project export into the Prompt Studio project
 * file (door 1 of spec 6), reused by the project import (AC 24).
 * @summary A Forge export (`info.exportVersion` 4, `data.prompts.promptList`,
 * `data.variables.variableList`, `data.datasets.datasetList`, `data.outputs.outputList`) is
 * untrusted input: its HTML content becomes plain text through a small regex scanner that never
 * renders or executes it, `<variable id>` becomes `{{name}}`, text and data blocks, datasets,
 * project and prompt variables and model options are mapped to the project file shape. What
 * Prompt Studio cannot hold is reported as a notice instead of being dropped in silence. The
 * converted file goes through the same whole-file validation and import as a native project file,
 * so every record gets new ids and references are remapped there.
 */
import type {
  PromptStudioBlock,
  PromptStudioImportNotice,
  PromptStudioImportNoticeCode,
  PromptStudioMessage,
  PromptStudioParams,
} from "../../shared/contracts.js";
import { PROMPT_STUDIO_LIMITS } from "../../shared/constants.js";
import { PromptStudioUnprocessableError } from "../../shared/errors.js";
import { setOwnProperty } from "../../shared/own.js";
import {
  PROMPT_STUDIO_FILE_FORMAT,
  PROMPT_STUDIO_FILE_VERSION,
  type PromptStudioFileDataset,
  type PromptStudioFileItem,
  type PromptStudioFilePrompt,
  type PromptStudioProjectFile,
} from "../../shared/project-file.js";
import { isTemplateVarName } from "../../shared/template.js";

/** The Forge export version this converter reads. */
export const FORGE_EXPORT_VERSION = 4;

/** Converted project file and the notices of what Prompt Studio could not hold. */
export interface ForgeProjectConversion {
  /** The project file shape written under new ids by the project import. */
  file: PromptStudioProjectFile;
  /** What the model of Prompt Studio cannot hold, in the order found. */
  notices: PromptStudioImportNotice[];
}

function fail(message: string): never {
  throw new PromptStudioUnprocessableError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function recordAt(value: unknown, what: string): Record<string, unknown> {
  if (!isRecord(value)) fail(`${what} must be an object`);
  return value;
}

function arrayAt(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) fail(`${what} must be an array`);
  return value;
}

function stringAt(value: unknown, what: string): string {
  if (typeof value !== "string") fail(`${what} must be a string`);
  return value;
}

function optionalStringAt(value: unknown, what: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  return stringAt(value, what);
}

function idAt(value: unknown, what: string): string {
  const id = stringAt(value, what);
  if (!id.length) fail(`${what} must not be empty`);
  return id;
}

function booleanAt(value: unknown, what: string, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") fail(`${what} must be a boolean`);
  return value;
}

/** Notices found while converting, with names deduplicated and counts added up. */
class NoticeList {
  private readonly items: PromptStudioImportNotice[] = [];
  private readonly index = new Map<string, number>();

  add(code: PromptStudioImportNoticeCode, options: { name?: string; count?: number } = {}): void {
    if (options.count !== undefined) {
      if (options.count <= 0) return;
      const at = this.index.get(code);
      if (at !== undefined) {
        const current = this.items[at];
        this.items[at] = { ...current, count: (current.count ?? 0) + options.count };
        return;
      }
      this.index.set(code, this.items.length);
      this.items.push({ code, count: options.count });
      return;
    }
    const key = options.name !== undefined ? `${code}|${options.name}` : code;
    if (this.index.has(key)) return;
    this.index.set(key, this.items.length);
    this.items.push({ code, ...(options.name !== undefined ? { name: options.name } : {}) });
  }

  list(): PromptStudioImportNotice[] {
    return this.items.map((item) => ({ ...item }));
  }
}

/**
 * @description Decode the HTML entities a Forge content string can carry
 * @summary Named entities (`amp`, `lt`, `gt`, `quot`, `apos`, `nbsp`) and decimal or hexadecimal
 * numeric references are decoded once; anything unknown is left as written.
 * @param {string} text - the text after tag removal.
 * @return {string} the decoded text.
 */
function decodeHtmlEntities(text: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    mdash: "—",
    ndash: "–",
    hellip: "…",
    lsquo: "‘",
    rsquo: "’",
    ldquo: "“",
    rdquo: "”",
    bull: "•",
    middot: "·",
    times: "×",
    divide: "÷",
    copy: "©",
    reg: "®",
    trade: "™",
  };
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = hex ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return Object.prototype.hasOwnProperty.call(named, body) ? named[body] : match;
  });
}

/**
 * @description Convert the untrusted HTML content of a Forge block, item or affix to plain text
 * @summary Scripts, styles and comments are removed whole, every `<variable id="...">` is
 * replaced by the text the resolver answers for its id, `<br>` and block tags become line breaks,
 * the remaining tags are stripped before entities are decoded (so escaped markup stays text), and
 * the lines are trimmed and blank lines collapsed. Nothing is rendered or executed.
 * @param {string} html - the HTML content of the Forge record.
 * @param {(id: string) => string} resolveVariable - replacement text for a variable id.
 * @return {string} the plain text.
 * @function forgeHtmlToText
 */
export function forgeHtmlToText(html: string, resolveVariable: (id: string) => string): string {
  let text = html ?? "";
  text = text.replace(/<!--[\s\S]*?-->/g, "");
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  const replacements: string[] = [];
  text = text.replace(
    /<variable\b([^>]*?)(?:\/\s*>|>\s*<\/variable\s*>)/gi,
    (_match, attributes: string) => {
      const found = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributes);
      if (!found) return "";
      replacements.push(resolveVariable(found[1] ?? found[2] ?? ""));
      return `\uE000${replacements.length - 1}\uE001`;
    }
  );
  text = text.replace(/<br\s*\/?>/gi, "\n");
  const block =
    "p|div|li|ul|ol|h[1-6]|tr|table|tbody|thead|tfoot|blockquote|pre|section|article|header|footer";
  text = text.replace(new RegExp(`</?(?:${block})\\b[^>]*>`, "gi"), "\n");
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, "");
  text = decodeHtmlEntities(text);
  text = text.replace(/\uE000(\d+)\uE001/g, (_match, index: string) => {
    return replacements[Number(index)] ?? "";
  });
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim());
  return lines.join("\n").replace(/\n{2,}/g, "\n").trim();
}

/** One variable of the Forge export, with its scope already read. */
interface ForgeVariable {
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly validName: boolean;
  readonly prompt?: string;
}

function parseVariables(list: unknown[], notices: NoticeList): Map<string, ForgeVariable> {
  const map = new Map<string, ForgeVariable>();
  list.forEach((entry, index) => {
    const what = `variableList[${index}]`;
    const source = recordAt(entry, what);
    const id = idAt(source.id, `${what}.id`);
    if (map.has(id)) fail(`${what}.id repeats variable "${id}"`);
    const name = stringAt(source.name, `${what}.name`).trim();
    if (!name.length) fail(`${what}.name must not be blank`);
    const rawValue = source.value;
    let value: string;
    if (rawValue === undefined || rawValue === null) value = "";
    else if (typeof rawValue === "string") value = rawValue;
    else fail(`${what}.value must be a string`);
    const prompt = optionalStringAt(source.prompt, `${what}.prompt`);
    const fragment = optionalStringAt(source.fragment, `${what}.fragment`);
    if ((prompt !== undefined) !== (fragment !== undefined)) {
      fail(`${what} must set both prompt and fragment for a local variable`);
    }
    if (prompt !== undefined && (!prompt.length || !fragment!.length)) {
      fail(`${what} must set both prompt and fragment for a local variable`);
    }
    const validName = isTemplateVarName(name);
    if (!validName) notices.add("unsupportedVariable", { name });
    map.set(id, {
      id,
      name,
      value,
      validName,
      ...(prompt !== undefined && prompt.length ? { prompt } : {}),
    });
  });
  return map;
}

/** Resolver of `<variable id>` tags to `{{name}}`; an unknown id is reported and removed. */
function variableResolver(
  variables: ReadonlyMap<string, ForgeVariable>,
  notices: NoticeList
): (id: string) => string {
  const cache = new Map<string, string>();
  return (id: string): string => {
    const cached = cache.get(id);
    if (cached !== undefined) return cached;
    const variable = variables.get(id);
    let replacement: string;
    if (!variable) {
      notices.add("unknownVariable", { name: id });
      replacement = "";
    } else {
      // An invalid name stays literal text: the template scanner ignores it.
      replacement = `{{${variable.name}}}`;
    }
    cache.set(id, replacement);
    return replacement;
  };
}

/** Name of a prompt or dataset: fallback when blank, cut and reported above the name limit. */
function nameAt(
  value: unknown,
  fallback: string,
  what: string,
  notices: NoticeList
): string {
  const raw = optionalStringAt(value, what);
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.length) return fallback;
  if (trimmed.length > PROMPT_STUDIO_LIMITS.nameMax) {
    const cut = trimmed.slice(0, PROMPT_STUDIO_LIMITS.nameMax);
    notices.add("nameTruncated", { name: cut });
    return cut;
  }
  return trimmed;
}

/** Item name, cut and reported above the name limit. */
function itemNameAt(
  value: unknown,
  what: string,
  notices: NoticeList
): string | undefined {
  const raw = optionalStringAt(value, what);
  if (raw === undefined) return undefined;
  if (raw.length > PROMPT_STUDIO_LIMITS.nameMax) {
    const cut = raw.slice(0, PROMPT_STUDIO_LIMITS.nameMax);
    notices.add("nameTruncated", { name: cut });
    return cut;
  }
  return raw;
}

function readDatasetItem(
  entry: unknown,
  what: string,
  index: number,
  datasetName: string,
  toText: (html: string) => string,
  notices: NoticeList,
  seen: Set<string>
): PromptStudioFileItem {
  const source = recordAt(entry, what);
  const id = idAt(source.id, `${what}.id`);
  if (seen.has(id)) fail(`${what}.id repeats item "${id}"`);
  seen.add(id);
  const name = itemNameAt(source.name, `${what}.name`, notices);
  const active = booleanAt(source.active, `${what}.active`, true);
  if (!active) {
    notices.add("inactiveDatasetItem", {
      name: name && name.length ? name : `${datasetName} #${index + 1}`,
    });
  }
  const content = optionalStringAt(source.content, `${what}.content`) ?? "";
  return {
    id,
    ...(name !== undefined ? { name } : {}),
    order: index,
    versions: [{ number: 1, body: toText(content) }],
  };
}

function readDataset(
  entry: unknown,
  what: string,
  fallbackName: string,
  toText: (html: string) => string,
  notices: NoticeList
): PromptStudioFileDataset {
  const source = recordAt(entry, what);
  const id = idAt(source.id, `${what}.id`);
  const name = nameAt(source.name, fallbackName, `${what}.name`, notices);
  const description = optionalStringAt(source.description, `${what}.description`);
  if (description !== undefined && toText(description).trim().length) {
    notices.add("datasetDescription", { name });
  }
  const prefix = toText(optionalStringAt(source.prefix, `${what}.prefix`) ?? "");
  const suffix = toText(optionalStringAt(source.suffix, `${what}.suffix`) ?? "");
  const itemsRaw = source.items === undefined ? [] : arrayAt(source.items, `${what}.items`);
  const seen = new Set<string>();
  const items = itemsRaw.map((item, index) =>
    readDatasetItem(item, `${what}.items[${index}]`, index, name, toText, notices, seen)
  );
  return { id, name, prefix, suffix, items };
}

function readPromptParams(
  value: unknown,
  what: string,
  notices: NoticeList
): PromptStudioParams {
  if (value === undefined || value === null) return {};
  const source = recordAt(value, what);
  const known = new Set([
    "maxTokens",
    "temperature",
    "topP",
    "frequencyPenalty",
    "presencePenalty",
    "stopSequences",
  ]);
  for (const key of Object.keys(source)) {
    if (!known.has(key)) notices.add("unsupportedOption", { name: key });
  }
  const params: Record<string, unknown> = {};
  for (const key of ["maxTokens", "temperature", "topP", "frequencyPenalty", "presencePenalty"] as const) {
    const raw = source[key];
    if (raw === undefined || raw === null) continue;
    params[key] = raw;
  }
  const stopSequences = source.stopSequences;
  if (stopSequences !== undefined && stopSequences !== null) {
    if (!Array.isArray(stopSequences) || stopSequences.some((entry) => typeof entry !== "string")) {
      fail(`${what}.stopSequences must be an array of strings`);
    }
    const stops = stopSequences as string[];
    const max = PROMPT_STUDIO_LIMITS.maxStop;
    if (stops.length > max) notices.add("stopTruncated", { count: stops.length - max });
    const kept = stops.slice(0, max);
    if (kept.length) params.stop = kept;
  }
  return params as PromptStudioParams;
}

/** Everything the prompt conversion shares with the datasets and variables of the export. */
interface ForgePromptContext {
  readonly variables: ReadonlyMap<string, ForgeVariable>;
  /** Local variables (both `prompt` and `fragment` set) by the prompt id they belong to. */
  readonly localVariables: ReadonlyMap<string, readonly ForgeVariable[]>;
  readonly datasets: PromptStudioFileDataset[];
  readonly datasetById: Map<string, PromptStudioFileDataset>;
  readonly toText: (html: string) => string;
  readonly notices: NoticeList;
  readonly promptIds: Set<string>;
}

function readPrompt(
  entry: unknown,
  index: number,
  context: ForgePromptContext
): PromptStudioFilePrompt {
  const what = `promptList[${index}]`;
  const source = recordAt(entry, what);
  const id = idAt(source.id, `${what}.id`);
  if (context.promptIds.has(id)) fail(`${what}.id repeats prompt "${id}"`);
  context.promptIds.add(id);
  const name = nameAt(source.name, `Prompt ${index + 1}`, `${what}.name`, context.notices);
  const modelRaw = optionalStringAt(source.model, `${what}.model`);
  const model = modelRaw !== undefined && modelRaw.trim().length ? modelRaw.trim() : undefined;
  const params = readPromptParams(source.options, `${what}.options`, context.notices);
  if (source.outputs !== undefined && source.outputs !== null) {
    arrayAt(source.outputs, `${what}.outputs`);
  }
  const declaredVariables =
    source.variables === undefined || source.variables === null
      ? []
      : arrayAt(source.variables, `${what}.variables`);
  declaredVariables.forEach((entryValue, at) => {
    const variableId = idAt(entryValue, `${what}.variables[${at}]`);
    if (!context.variables.has(variableId)) {
      context.notices.add("unknownVariable", { name: variableId });
    }
  });
  const promptVariables: Record<string, string> = {};
  for (const variable of context.localVariables.get(id) ?? []) {
    if (!variable.validName) continue;
    if (Object.prototype.hasOwnProperty.call(promptVariables, variable.name)) {
      if (promptVariables[variable.name] !== variable.value) {
        context.notices.add("conflictingVariable", { name: variable.name });
      }
      continue;
    }
    setOwnProperty(promptVariables, variable.name, variable.value);
  }

  const texts: Record<string, string> = {};
  const versions: Record<string, number> = {};
  const blockIds = new Set<string>();
  const variantIds = new Set<string>();
  const messages: PromptStudioMessage[] = [{ role: "system", blocks: [] }];
  const pushBlock = (role: "system" | "user", block: PromptStudioBlock): void => {
    const last = messages[messages.length - 1];
    if (last.role === role) last.blocks.push(block);
    else messages.push({ role, blocks: [block] });
  };

  const convertBlock = (
    blockEntry: unknown,
    blockWhat: string,
    defaultRole: "system" | "user"
  ): { role: "system" | "user"; block: PromptStudioBlock } => {
    const block = recordAt(blockEntry, blockWhat);
    const blockId = idAt(block.id, `${blockWhat}.id`);
    if (blockIds.has(blockId)) fail(`${blockWhat}.id repeats block "${blockId}"`);
    blockIds.add(blockId);
    const actor = optionalStringAt(block.actor, `${blockWhat}.actor`);
    if (actor !== undefined && actor !== "system" && actor !== "user") {
      fail(`${blockWhat}.actor must be "system" or "user"`);
    }
    const role = actor ?? defaultRole;
    const muted = !booleanAt(block.active, `${blockWhat}.active`, true);
    const rawName = optionalStringAt(block.name, `${blockWhat}.name`);
    const blockName = rawName !== undefined && rawName.trim().length ? rawName : undefined;
    const label = blockName ?? `${name} block ${blockIds.size}`;
    const optionSet = recordAt(block.optionSet, `${blockWhat}.optionSet`);
    const activeOptionId = optionalStringAt(block.activeOptionId, `${blockWhat}.activeOptionId`);
    if (block.type === "text") {
      const items = arrayAt(optionSet.items, `${blockWhat}.optionSet.items`);
      if (!items.length) fail(`${blockWhat} must have at least one text option`);
      const variants = items.map((entryValue, at) => {
        const itemWhat = `${blockWhat}.optionSet.items[${at}]`;
        const item = recordAt(entryValue, itemWhat);
        const variantId = idAt(item.id, `${itemWhat}.id`);
        if (variantIds.has(variantId)) fail(`${itemWhat}.id repeats variant "${variantId}"`);
        variantIds.add(variantId);
        const variantName = optionalStringAt(item.name, `${itemWhat}.name`);
        const content = optionalStringAt(item.content, `${itemWhat}.content`) ?? "";
        const body = context.toText(content);
        setOwnProperty(texts, variantId, body);
        setOwnProperty(versions, variantId, 1);
        return {
          id: variantId,
          ...(variantName !== undefined && variantName.length ? { name: variantName } : {}),
        };
      });
      let activeId = variants[0].id;
      if (activeOptionId !== undefined) {
        if (variants.some((variant) => variant.id === activeOptionId)) activeId = activeOptionId;
        else context.notices.add("activeFallback", { name: label });
      }
      return {
        role,
        block: {
          id: blockId,
          ...(blockName !== undefined ? { name: blockName } : {}),
          kind: "text",
          muted,
          activeId,
          variants,
        },
      };
    }
    if (block.type === "data") {
      const datasetId = idAt(optionSet.id, `${blockWhat}.optionSet.id`);
      if (!context.datasetById.has(datasetId)) {
        const synthesized = readDataset(
          optionSet,
          `${blockWhat}.optionSet`,
          `Dataset ${context.datasets.length + 1}`,
          context.toText,
          context.notices
        );
        context.datasets.push(synthesized);
        context.datasetById.set(datasetId, synthesized);
      }
      const dataset = context.datasetById.get(datasetId)!;
      let activeId = "item-unset";
      if (dataset.items.length) {
        const itemIds = dataset.items.map((item) => item.id);
        if (activeOptionId !== undefined && itemIds.includes(activeOptionId)) {
          activeId = activeOptionId;
        } else {
          activeId = itemIds[0];
          if (activeOptionId !== undefined) {
            context.notices.add("activeFallback", { name: label });
          }
        }
      } else if (activeOptionId !== undefined) {
        context.notices.add("activeFallback", { name: label });
      }
      return {
        role,
        block: {
          id: blockId,
          ...(blockName !== undefined ? { name: blockName } : {}),
          kind: "data",
          datasetId,
          muted,
          activeId,
          variants: [],
        },
      };
    }
    fail(`${blockWhat}.type must be "text" or "data"`);
  };

  const systemBlocks =
    source.systemBlocks === undefined || source.systemBlocks === null
      ? []
      : arrayAt(source.systemBlocks, `${what}.systemBlocks`);
  systemBlocks.forEach((blockEntry, at) => {
    const converted = convertBlock(blockEntry, `${what}.systemBlocks[${at}]`, "system");
    pushBlock(converted.role, converted.block);
  });
  const blocks =
    source.blocks === undefined || source.blocks === null
      ? []
      : arrayAt(source.blocks, `${what}.blocks`);
  blocks.forEach((blockEntry, at) => {
    const converted = convertBlock(blockEntry, `${what}.blocks[${at}]`, "user");
    pushBlock(converted.role, converted.block);
  });
  if (!messages.some((message) => message.role === "user")) {
    messages.push({ role: "user", blocks: [] });
  }

  return {
    id,
    name,
    ...(model !== undefined ? { model } : {}),
    params,
    variables: promptVariables,
    messages,
    texts,
    versions,
    evaluators: [],
  };
}

/**
 * @description Tell a Forge project export from a Prompt Studio project file
 * @summary A Forge export has no `format` and carries `info` and `data` objects; a native
 * project file always names its `format`. Anything else falls to the native validation, which
 * refuses it with `422`.
 * @param {unknown} value - the parsed import body.
 * @return {boolean} true when the body looks like a Forge export.
 * @function isForgeExport
 */
export function isForgeExport(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && value.format === undefined && isRecord(value.info) && isRecord(value.data);
}

/**
 * @description Convert a Forge project export into the Prompt Studio project file
 * @summary The whole export is checked as it is converted: `info.exportVersion` must be `4`,
 * every collection must be present, and any malformed record answers `422` before anything is
 * written. HTML content is reduced to plain text, `<variable id>` becomes `{{name}}`, text and
 * data blocks keep their variants, disabled blocks become muted, model options map to the
 * parameters Prompt Studio takes, project variables become project variables and local ones
 * (`prompt` and `fragment` set) become prompt variables. What cannot be held (outputs, dataset
 * descriptions, inactive dataset items, unsupported variable names or options, extra stop
 * sequences, unknown active choices) is listed in `notices`.
 * @param {unknown} input - the parsed Forge export.
 * @return {ForgeProjectConversion} the project file and its notices.
 * @throws {PromptStudioUnprocessableError} for an invalid Forge export or record.
 * @function convertForgeProject
 */
export function convertForgeProject(input: unknown): ForgeProjectConversion {
  const notices = new NoticeList();
  const source = recordAt(input, "The Forge export");
  const info = recordAt(source.info, "Forge export info");
  if (info.exportVersion !== FORGE_EXPORT_VERSION) {
    fail(`Forge exportVersion must be ${FORGE_EXPORT_VERSION}`);
  }
  const data = recordAt(source.data, "Forge export data");
  const variablesBlock = recordAt(data.variables, "Forge export data.variables");
  const variableList = arrayAt(
    variablesBlock.variableList,
    "Forge export data.variables.variableList"
  );
  const datasetsBlock = recordAt(data.datasets, "Forge export data.datasets");
  const datasetList = arrayAt(datasetsBlock.datasetList, "Forge export data.datasets.datasetList");
  const promptsBlock = recordAt(data.prompts, "Forge export data.prompts");
  const promptList = arrayAt(promptsBlock.promptList, "Forge export data.prompts.promptList");
  const outputsBlock =
    data.outputs === undefined || data.outputs === null
      ? undefined
      : recordAt(data.outputs, "Forge export data.outputs");
  const outputList =
    outputsBlock?.outputList === undefined || outputsBlock?.outputList === null
      ? []
      : arrayAt(outputsBlock.outputList, "Forge export data.outputs.outputList");
  if (outputList.length) notices.add("outputsSkipped", { count: outputList.length });

  const variables = parseVariables(variableList, notices);
  const resolve = variableResolver(variables, notices);
  const toText = (html: string): string => forgeHtmlToText(html, resolve);

  const projectVariables: Record<string, string> = {};
  const localVariables = new Map<string, ForgeVariable[]>();
  for (const variable of variables.values()) {
    if (variable.prompt !== undefined) {
      const locals = localVariables.get(variable.prompt) ?? [];
      locals.push(variable);
      localVariables.set(variable.prompt, locals);
      continue;
    }
    if (!variable.validName) continue;
    if (Object.prototype.hasOwnProperty.call(projectVariables, variable.name)) {
      if (projectVariables[variable.name] !== variable.value) {
        notices.add("conflictingVariable", { name: variable.name });
      }
      continue;
    }
    setOwnProperty(projectVariables, variable.name, variable.value);
  }

  const datasets: PromptStudioFileDataset[] = [];
  const datasetById = new Map<string, PromptStudioFileDataset>();
  datasetList.forEach((entry, index) => {
    const dataset = readDataset(
      entry,
      `datasetList[${index}]`,
      `Dataset ${index + 1}`,
      toText,
      notices
    );
    if (datasetById.has(dataset.id)) fail(`datasetList[${index}].id repeats dataset "${dataset.id}"`);
    datasets.push(dataset);
    datasetById.set(dataset.id, dataset);
  });

  const promptIds = new Set<string>();
  const context: ForgePromptContext = {
    variables,
    localVariables,
    datasets,
    datasetById,
    toText,
    notices,
    promptIds,
  };
  const prompts = promptList.map((entry, index) => readPrompt(entry, index, context));

  return {
    file: {
      format: PROMPT_STUDIO_FILE_FORMAT,
      version: PROMPT_STUDIO_FILE_VERSION,
      variables: projectVariables,
      datasets,
      prompts,
    },
    notices: notices.list(),
  };
}
