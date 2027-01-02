/**
 * @module harness-prompt-studio/backend/services/forgeFile
 * @description Conversion of a Promptmetheus Forge project export into the Prompt Studio project
 * file (door 1 of spec 6), reused by the project import (AC 24).
 * @summary A Forge export (`info.exportVersion` 4, `data.prompts.promptList`,
 * `data.variables.variableList`, `data.datasets.datasetList`, `data.outputs.outputList`) is
 * untrusted input: its HTML content becomes plain text through a single-pass linear scanner that
 * never renders or executes it, `<variable id>` becomes `{{name}}`, text and data blocks,
 * datasets, project and prompt variables and model options are mapped to the project file shape.
 * What Prompt Studio cannot hold is reported as a notice instead of being dropped in silence. The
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

/** Largest HTML content string accepted per Forge block, item or affix (characters). */
const FORGE_CONTENT_MAX_CHARS = PROMPT_STUDIO_LIMITS.itemTextMax;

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

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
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

const BLOCK_TAGS: ReadonlySet<string> = new Set([
  "p",
  "div",
  "li",
  "ul",
  "ol",
  "tr",
  "table",
  "tbody",
  "thead",
  "tfoot",
  "blockquote",
  "pre",
  "section",
  "article",
  "header",
  "footer",
]);

function isBlockTag(name: string): boolean {
  if (BLOCK_TAGS.has(name)) return true;
  return (
    name.length === 2 &&
    name.charCodeAt(0) === 104 &&
    name.charCodeAt(1) >= 49 &&
    name.charCodeAt(1) <= 54
  );
}

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isHexDigit(code: number): boolean {
  return isAsciiDigit(code) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

function isWordCode(code: number): boolean {
  return isAsciiLetter(code) || isAsciiDigit(code) || code === 95;
}

function isSpaceCode(code: number): boolean {
  return code === 32 || (code >= 9 && code <= 13);
}

function asciiLowerCode(code: number): number {
  return code >= 65 && code <= 90 ? code + 32 : code;
}

function asciiLowerSlice(source: string, start: number, end: number): string {
  let out = "";
  for (let i = start; i < end; i += 1) {
    out += String.fromCharCode(asciiLowerCode(source.charCodeAt(i)));
  }
  return out;
}

function matchesAsciiWordCI(source: string, at: number, word: string): boolean {
  if (at + word.length > source.length) return false;
  for (let index = 0; index < word.length; index += 1) {
    if (asciiLowerCode(source.charCodeAt(at + index)) !== word.charCodeAt(index)) return false;
  }
  return true;
}

/** Whether a numeric reference decodes to a usable text code point (no control character or lone surrogate). */
function isAllowedTextCodePoint(code: number): boolean {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return false;
  if (code >= 0xd800 && code <= 0xdfff) return false;
  if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return false;
  if (code === 0x7f || (code >= 0x80 && code <= 0x9f)) return false;
  return true;
}

/**
 * @description Decode the HTML entities a Forge content string can carry
 * @summary Named entities (`amp`, `lt`, `gt`, `quot`, `apos`, `nbsp` and a few typographic
 * entities) and decimal or hexadecimal numeric references are decoded once in a single linear
 * pass; anything unknown, a reference to a control character or a lone surrogate stays as
 * written.
 * @param {string} text - the text after tag removal.
 * @return {string} the decoded text.
 */
function decodeHtmlEntities(text: string): string {
  const length = text.length;
  const parts: string[] = [];
  let last = 0;
  let i = 0;
  while (i < length) {
    if (text.charCodeAt(i) !== 38) {
      i += 1;
      continue;
    }
    let j = i + 1;
    let replacement: string | undefined;
    if (text.charCodeAt(j) === 35) {
      j += 1;
      const hex = text.charCodeAt(j) === 120 || text.charCodeAt(j) === 88;
      if (hex) j += 1;
      const digitsStart = j;
      while (j < length && (hex ? isHexDigit(text.charCodeAt(j)) : isAsciiDigit(text.charCodeAt(j)))) {
        j += 1;
      }
      if (j > digitsStart && text.charCodeAt(j) === 59) {
        const code = Number.parseInt(text.slice(digitsStart, j), hex ? 16 : 10);
        if (isAllowedTextCodePoint(code)) replacement = String.fromCodePoint(code);
      }
    } else {
      const nameStart = j;
      while (j < length && isAsciiLetter(text.charCodeAt(j))) j += 1;
      if (j > nameStart && text.charCodeAt(j) === 59) {
        const name = text.slice(nameStart, j);
        if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name)) {
          replacement = NAMED_ENTITIES[name];
        }
      }
    }
    if (replacement !== undefined) {
      parts.push(text.slice(last, i), replacement);
      i = j + 1;
      last = i;
    } else {
      i += 1;
    }
  }
  if (!parts.length) return text;
  parts.push(text.slice(last));
  return parts.join("");
}

/** Index just after the closing `</word ...>` of `word` at or after `from`, or `-1` when none. */
function findClosingTagEnd(source: string, word: string, from: number): number {
  const length = source.length;
  let i = from;
  while (i < length) {
    const lt = source.indexOf("</", i);
    if (lt < 0) return -1;
    if (matchesAsciiWordCI(source, lt + 2, word)) {
      let j = lt + 2 + word.length;
      while (j < length && isSpaceCode(source.charCodeAt(j))) j += 1;
      if (j < length && source.charCodeAt(j) === 62) return j + 1;
    }
    i = lt + 2;
  }
  return -1;
}

/** Index just after `</variable\s*>` starting at `at`, or `-1`. */
function variableClosingEndAt(source: string, at: number): number {
  const word = "</variable";
  if (!matchesAsciiWordCI(source, at, word)) return -1;
  const length = source.length;
  let j = at + word.length;
  while (j < length && isSpaceCode(source.charCodeAt(j))) j += 1;
  if (j < length && source.charCodeAt(j) === 62) return j + 1;
  return -1;
}

/**
 * @description Read the first `id="..."` or `id='...'` attribute of a tag body
 * @summary Linear scan of the attribute range; the first `id` word followed by `=`, quoted
 * with a matching closing quote, wins. Absent or malformed answers `undefined`.
 */
function parseIdAttribute(source: string, start: number, end: number): string | undefined {
  for (let i = start; i < end; i += 1) {
    if (asciiLowerCode(source.charCodeAt(i)) !== 105) continue;
    if (i + 1 >= end || asciiLowerCode(source.charCodeAt(i + 1)) !== 100) continue;
    const before = i > start ? source.charCodeAt(i - 1) : 32;
    if (isWordCode(before)) continue;
    const after = i + 2 < end ? source.charCodeAt(i + 2) : 32;
    if (isWordCode(after)) continue;
    let j = i + 2;
    while (j < end && isSpaceCode(source.charCodeAt(j))) j += 1;
    if (j >= end || source.charCodeAt(j) !== 61) continue;
    j += 1;
    while (j < end && isSpaceCode(source.charCodeAt(j))) j += 1;
    const quote = source.charCodeAt(j);
    if (quote !== 34 && quote !== 39) continue;
    let k = j + 1;
    while (k < end && source.charCodeAt(k) !== quote) k += 1;
    if (k >= end) continue;
    return source.slice(j + 1, k);
  }
  return undefined;
}

/**
 * @description Convert the untrusted HTML content of a Forge block, item or affix to plain text
 * @summary Single-pass linear scanner over the content; scripts, styles and comments are removed
 * whole, every `<variable id="...">` is replaced by the text the resolver answers for its id,
 * `<br>` and block tags become line breaks, the remaining tags are stripped before entities are
 * decoded (so escaped markup stays text), and the lines are trimmed and blank lines dropped.
 * Nothing is rendered or executed, no placeholder is stored inside the text, and a content
 * string over the per-content cap is refused.
 * @param {string} html - the HTML content of the Forge record.
 * @param {(id: string) => string} resolveVariable - replacement text for a variable id.
 * @return {string} the plain text.
 * @throws {PromptStudioUnprocessableError} when the content is longer than the cap.
 * @function forgeHtmlToText
 */
export function forgeHtmlToText(html: string, resolveVariable: (id: string) => string): string {
  const source = html ?? "";
  if (source.length > FORGE_CONTENT_MAX_CHARS) {
    fail(`Forge content must be at most ${FORGE_CONTENT_MAX_CHARS} characters`);
  }
  const parts: string[] = [];
  let textChunks: string[] = [];
  const flushText = (): void => {
    if (!textChunks.length) return;
    const joined = textChunks.join("");
    textChunks = [];
    parts.push(decodeHtmlEntities(joined));
  };
  const emitText = (chunk: string): void => {
    if (chunk.length) textChunks.push(chunk);
  };
  const emitVariable = (id: string): void => {
    flushText();
    parts.push(resolveVariable(id));
  };
  const closeMissing = new Set<string>();
  let noCommentClose = false;
  let noTagEnd = false;
  const length = source.length;
  let i = 0;
  while (i < length) {
    const lt = source.indexOf("<", i);
    if (lt < 0) {
      emitText(source.slice(i));
      break;
    }
    if (lt > i) emitText(source.slice(i, lt));
    i = lt;
    if (source.startsWith("<!--", i)) {
      const close = noCommentClose ? -1 : source.indexOf("-->", i + 4);
      if (close >= 0) {
        i = close + 3;
        continue;
      }
      noCommentClose = true;
      emitText("<");
      i += 1;
      continue;
    }
    const slash = source.charCodeAt(i + 1) === 47;
    const nameStart = slash ? i + 2 : i + 1;
    if (!isAsciiLetter(source.charCodeAt(nameStart))) {
      emitText("<");
      i += 1;
      continue;
    }
    const gt = noTagEnd ? -1 : source.indexOf(">", nameStart);
    if (gt < 0) {
      noTagEnd = true;
      emitText("<");
      i += 1;
      continue;
    }
    let nameEnd = nameStart;
    while (nameEnd < gt && isWordCode(source.charCodeAt(nameEnd))) nameEnd += 1;
    const name = asciiLowerSlice(source, nameStart, nameEnd);
    if (slash) {
      if (isBlockTag(name)) emitText("\n");
      i = gt + 1;
      continue;
    }
    if (name === "br") {
      let j = nameEnd;
      while (j < gt && isSpaceCode(source.charCodeAt(j))) j += 1;
      const selfClose = source.charCodeAt(j) === 47 && j + 1 === gt;
      if (j === gt || selfClose) emitText("\n");
      i = gt + 1;
      continue;
    }
    if (name === "script" || name === "style") {
      const close = closeMissing.has(name) ? -1 : findClosingTagEnd(source, name, gt + 1);
      if (close >= 0) {
        i = close;
        continue;
      }
      closeMissing.add(name);
      i = gt + 1;
      continue;
    }
    if (name === "variable") {
      let last = gt - 1;
      while (last >= nameEnd && isSpaceCode(source.charCodeAt(last))) last -= 1;
      const selfClosing = last >= nameEnd && source.charCodeAt(last) === 47;
      const id = parseIdAttribute(source, nameEnd, gt);
      if (selfClosing) {
        if (id !== undefined) emitVariable(id);
        i = gt + 1;
        continue;
      }
      let j = gt + 1;
      while (j < length && isSpaceCode(source.charCodeAt(j))) j += 1;
      const close = variableClosingEndAt(source, j);
      if (close >= 0) {
        if (id !== undefined) emitVariable(id);
        i = close;
        continue;
      }
      i = gt + 1;
      continue;
    }
    if (isBlockTag(name)) emitText("\n");
    i = gt + 1;
  }
  flushText();
  const lines = parts
    .join("")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.join("\n");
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

/** Resolver of `<variable id>` tags to `{{name}}`; an unknown or unusable id is reported once and removed. */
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
    } else if (!variable.validName) {
      // An unusable name never becomes a placeholder; the variable was already reported.
      replacement = "";
    } else {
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

/** Item ids taken across every dataset and the original-to-file item id map of each dataset. */
interface ForgeItemRegistry {
  readonly used: Set<string>;
  readonly byDataset: Map<string, Map<string, string>>;
}

/**
 * Make the item ids of one converted dataset unique across every dataset of the export, keeping
 * the original id of each item in the map the data blocks resolve their active choice through.
 */
function registerForgeDataset(
  dataset: PromptStudioFileDataset,
  registry: ForgeItemRegistry
): void {
  const ids = new Map<string, string>();
  for (const item of dataset.items) {
    const original = item.id;
    let unique = original;
    if (registry.used.has(unique)) {
      let suffix = 2;
      while (registry.used.has(`${original}#${suffix}`)) suffix += 1;
      unique = `${original}#${suffix}`;
      item.id = unique;
    }
    registry.used.add(unique);
    ids.set(original, unique);
  }
  registry.byDataset.set(dataset.id, ids);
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
  readonly itemRegistry: ForgeItemRegistry;
  /** Output ids the export defines in `data.outputs.outputList`. */
  readonly definedOutputIds: ReadonlySet<string>;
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
    const outputs = arrayAt(source.outputs, `${what}.outputs`);
    let skipped = 0;
    outputs.forEach((outputValue, at) => {
      const outputId = stringAt(outputValue, `${what}.outputs[${at}]`);
      if (!context.definedOutputIds.has(outputId)) skipped += 1;
    });
    if (skipped > 0) context.notices.add("outputsSkipped", { count: skipped });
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
        if (item.variables !== undefined && item.variables !== null) {
          const listed = arrayAt(item.variables, `${itemWhat}.variables`);
          listed.forEach((variableValue, variableAt) => {
            const variableId = stringAt(variableValue, `${itemWhat}.variables[${variableAt}]`);
            if (!context.variables.has(variableId)) {
              context.notices.add("unknownVariable", { name: variableId });
            }
          });
        }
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
        registerForgeDataset(synthesized, context.itemRegistry);
        context.datasets.push(synthesized);
        context.datasetById.set(datasetId, synthesized);
      }
      const dataset = context.datasetById.get(datasetId)!;
      const itemIds = context.itemRegistry.byDataset.get(datasetId) ?? new Map<string, string>();
      let activeId = "item-unset";
      if (dataset.items.length) {
        const mapped = activeOptionId !== undefined ? itemIds.get(activeOptionId) : undefined;
        if (mapped !== undefined) {
          activeId = mapped;
        } else {
          activeId = dataset.items[0].id;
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
 * written. HTML content is reduced to plain text by a linear scanner, `<variable id>` becomes
 * `{{name}}` (an unusable name removes its reference instead of creating a placeholder), item
 * ids are made unique across datasets with data blocks resolved to their own dataset's item,
 * text and data blocks keep their variants, disabled blocks become muted, model options map to
 * the parameters Prompt Studio takes, project variables become project variables and local ones
 * (`prompt` and `fragment` set) become prompt variables. What cannot be held (outputs, dataset
 * descriptions, inactive dataset items, unsupported variable names, unknown variable references
 * or output ids, local variables of an unknown prompt, conflicting variables, unsupported
 * options, extra stop sequences, unknown active choices) is listed in `notices`.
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
  const definedOutputIds = new Set<string>();
  for (const entry of outputList) {
    if (isRecord(entry) && typeof entry.id === "string" && entry.id.length) {
      definedOutputIds.add(entry.id);
    }
  }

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
  const itemRegistry: ForgeItemRegistry = { used: new Set<string>(), byDataset: new Map() };
  datasetList.forEach((entry, index) => {
    const dataset = readDataset(
      entry,
      `datasetList[${index}]`,
      `Dataset ${index + 1}`,
      toText,
      notices
    );
    if (datasetById.has(dataset.id)) fail(`datasetList[${index}].id repeats dataset "${dataset.id}"`);
    registerForgeDataset(dataset, itemRegistry);
    datasets.push(dataset);
    datasetById.set(dataset.id, dataset);
  });

  const promptIds = new Set<string>();
  const context: ForgePromptContext = {
    variables,
    localVariables,
    datasets,
    datasetById,
    itemRegistry,
    definedOutputIds,
    toText,
    notices,
    promptIds,
  };
  const prompts = promptList.map((entry, index) => readPrompt(entry, index, context));
  for (const [promptId, locals] of localVariables) {
    if (promptIds.has(promptId)) continue;
    for (const variable of locals) {
      if (variable.validName) notices.add("orphanLocalVariable", { name: variable.name });
    }
  }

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
