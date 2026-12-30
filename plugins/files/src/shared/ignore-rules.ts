/**
 * @module harness-files/shared/ignore-rules
 * @description Text conversion and validation of the Files ignore-rule fields.
 * @summary The Files settings form edits the two rule lists as text: global rules as a
 * comma-separated list (`a, b, /^regex/i`) and workspace rules as
 * `workspace: rules; workspace: rules`. This module converts between text and the backend
 * shape and provides the decorator-validation validators that reject invalid or unsafe
 * regular expressions before the form submits. The validators judge text only: the stored row
 * holds lists, which the settings service checks.
 */
import {
  apply,
  Metadata,
  propMetadata,
} from "@decaf-ts/decoration";
import {
  innerValidationDecorator,
  validator,
  Validator,
} from "@decaf-ts/decorator-validation";
import type { FileIgnoreRuleInput, WorkspaceIgnoreFiles } from "./contracts";
import { normalizeIgnoreRule } from "./defaults";
import { FilesValidationError } from "./errors";
import {
  excludedPatternProblem,
  MAX_EXCLUDED_PATTERN_LENGTH,
  MAX_EXCLUDED_PATTERNS,
} from "./excluded-patterns";

/** Validation key of the global ignore-rules text field. */
const IGNORE_RULES_KEY = "filesIgnoreRulesText";
/** Validation key of the workspace ignore-rules text field. */
const WORKSPACE_IGNORE_RULES_KEY = "filesWorkspaceIgnoreRulesText";
/** Validation key of the excluded-patterns text field. */
const EXCLUDED_PATTERNS_KEY = "filesExcludedPatternsText";

/** Message of a failure as a field shows it, without the name and code of the error. */
function fieldMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^(\[[^\]]*\])+\s*/u, "");
}

/** Text shown for one ignore rule. Regex rules render as `/pattern/` or `/pattern/i`. */
function ruleText(rule: unknown): string {
  if (typeof rule === "string") return rule;
  const value = rule as { kind?: unknown; pattern?: unknown; caseSensitive?: unknown } | null;
  if (typeof value?.pattern !== "string") return "";
  if (value.kind === "regex") {
    return `/${value.pattern}/${value.caseSensitive === true ? "" : "i"}`;
  }
  return value.pattern;
}

/** Global ignore rules as comma-separated text. */
export function rulesToText(rules: unknown): string {
  return Array.isArray(rules)
    ? rules.map(ruleText).filter(Boolean).join(", ")
    : "";
}

/** Workspace ignore rules as `workspace: rule, rule; workspace: rule`. */
export function workspaceRulesToText(entries: unknown): string {
  if (!Array.isArray(entries)) return "";
  return entries
    .map(
      (entry: { workspace?: unknown; ignoreFiles?: unknown }) =>
        `${String(entry?.workspace ?? "")}: ${rulesToText(entry?.ignoreFiles)}`
    )
    .join("; ");
}

/**
 * Splits rule text on commas without splitting a regex literal (`/a,b/`). A slash only
 * opens a regex at the start of an entry.
 */
function splitRuleEntries(text: string): string[] {
  const parts: string[] = [];
  let current = "";
  let atEntryStart = true;
  let inRegex = false;
  let escaped = false;
  for (const char of text) {
    if (inRegex) {
      current += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "/") inRegex = false;
      continue;
    }
    if (atEntryStart) {
      if (/\s/.test(char)) {
        current += char;
        continue;
      }
      atEntryStart = false;
      if (char === "/") {
        inRegex = true;
        current += char;
        continue;
      }
    }
    if (char === ",") {
      parts.push(current);
      current = "";
      atEntryStart = true;
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

/** Parses one rule entry and validates it with the backend normalizer. */
function parseRuleEntry(text: string): FileIgnoreRuleInput | undefined {
  const entry = text.trim();
  if (!entry) return undefined;
  if (entry.startsWith("/")) {
    const match = /^\/([\s\S]+)\/([a-z]*)$/.exec(entry);
    if (!match) {
      throw new FilesValidationError(`Invalid regular expression rule "${entry}"`);
    }
    const [, pattern, flags] = match;
    if (/[^i]/i.test(flags)) {
      throw new FilesValidationError(`Unsupported regular expression flags in rule "${entry}"`);
    }
    const rule: FileIgnoreRuleInput = {
      kind: "regex",
      pattern,
      caseSensitive: !flags.includes("i"),
    };
    normalizeIgnoreRule(rule);
    return rule;
  }
  normalizeIgnoreRule(entry);
  return entry;
}

/**
 * Parses global ignore-rules text into the backend list shape.
 * @throws {FilesValidationError} when a regex rule is malformed, unsafe, or does not compile.
 */
export function parseIgnoreRulesText(text: unknown): FileIgnoreRuleInput[] {
  if (typeof text !== "string" || !text.trim()) return [];
  const rules: FileIgnoreRuleInput[] = [];
  for (const part of splitRuleEntries(text)) {
    const rule = parseRuleEntry(part);
    if (rule !== undefined) rules.push(rule);
  }
  return rules;
}

/**
 * Parses workspace ignore-rules text (`workspace: rules; workspace: rules`) into the
 * backend list shape.
 * @throws {FilesValidationError} when an entry lacks `workspace: rules` or a rule is invalid.
 */
export function parseWorkspaceIgnoreRulesText(
  text: unknown
): WorkspaceIgnoreFiles[] {
  if (typeof text !== "string" || !text.trim()) return [];
  const entries: WorkspaceIgnoreFiles[] = [];
  let workspace = "";
  let rules = "";
  let phase: "workspace" | "rules" = "workspace";
  let inRegex = false;
  let escaped = false;
  let atEntryStart = false;

  const flush = (): void => {
    const name = workspace.trim();
    const ruleText = rules.trim();
    if (!name && !ruleText) {
      workspace = "";
      rules = "";
      return;
    }
    if (phase !== "rules" || !name) {
      throw new FilesValidationError(
        `Workspace ignore rules must use "workspace: rules": "${(name || ruleText).trim()}"`
      );
    }
    entries.push({
      workspace: name,
      ignoreFiles: parseIgnoreRulesText(ruleText),
    });
    workspace = "";
    rules = "";
  };

  for (let index = 0; index < text.length; index++) {
    const char = text[index] as string;
    if (phase === "workspace") {
      if (char === ":") {
        const next = text[index + 1];
        if (next === "\\" || next === "/") {
          workspace += char;
          continue;
        }
        phase = "rules";
        atEntryStart = true;
        if (next === " ") index++;
        continue;
      }
      if (char === ";") {
        if (workspace.trim()) flush();
        else workspace = "";
        phase = "workspace";
        continue;
      }
      workspace += char;
      continue;
    }
    if (inRegex) {
      rules += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "/") inRegex = false;
      continue;
    }
    if (atEntryStart) {
      if (/\s/.test(char)) {
        rules += char;
        continue;
      }
      atEntryStart = false;
      if (char === "/") {
        inRegex = true;
        rules += char;
        continue;
      }
    }
    if (char === ",") {
      rules += char;
      atEntryStart = true;
      continue;
    }
    if (char === ";") {
      flush();
      phase = "workspace";
      continue;
    }
    rules += char;
  }
  if (phase === "rules") flush();
  else if (workspace.trim()) flush();
  return entries;
}

/**
 * Validator of the global ignore-rules text field.
 * @class IgnoreRulesTextValidator
 */
@validator(IGNORE_RULES_KEY)
export class IgnoreRulesTextValidator extends Validator {
  constructor(message = "Invalid ignore rule") {
    super(message, "string", Array.name);
  }

  hasErrors(value: string): string | undefined {
    if (typeof value !== "string" || !value.trim()) return undefined;
    try {
      parseIgnoreRulesText(value);
      return undefined;
    } catch (error: unknown) {
      return fieldMessage(error);
    }
  }
}

/**
 * Validator of the workspace ignore-rules text field.
 * @class WorkspaceIgnoreRulesTextValidator
 */
@validator(WORKSPACE_IGNORE_RULES_KEY)
export class WorkspaceIgnoreRulesTextValidator extends Validator {
  constructor(message = "Invalid workspace ignore rule") {
    super(message, "string", Array.name);
  }

  hasErrors(value: string): string | undefined {
    if (typeof value !== "string" || !value.trim()) return undefined;
    try {
      parseWorkspaceIgnoreRulesText(value);
      return undefined;
    } catch (error: unknown) {
      return fieldMessage(error);
    }
  }
}

/** Property decorator validating global ignore-rules text. */
export function ignoreRulesText(message = "Invalid ignore rule"): PropertyDecorator {
  return ((target: object, propKey?: any) =>
    apply(
      propMetadata(Metadata.key(IGNORE_RULES_KEY, propKey), message),
      innerValidationDecorator(ignoreRulesText, IGNORE_RULES_KEY, {
        message,
        async: false,
      })
    )(target, propKey)) as PropertyDecorator;
}

/** Property decorator validating workspace ignore-rules text. */
export function workspaceIgnoreRulesText(
  message = "Invalid workspace ignore rule"
): PropertyDecorator {
  return ((target: object, propKey?: any) =>
    apply(
      propMetadata(Metadata.key(WORKSPACE_IGNORE_RULES_KEY, propKey), message),
      innerValidationDecorator(
        workspaceIgnoreRulesText,
        WORKSPACE_IGNORE_RULES_KEY,
        { message, async: false }
      )
    )(target, propKey)) as PropertyDecorator;
}

/** Excluded patterns as comma-separated text. */
export function patternsToText(patterns: unknown): string {
  return Array.isArray(patterns)
    ? patterns.filter((pattern): pattern is string => typeof pattern === "string").join(", ")
    : "";
}

/**
 * Parses the excluded-patterns text into the stored list shape.
 * @throws {FilesValidationError} when a pattern is too long, has too many wildcards or the list is too long.
 */
export function parsePatternsText(text: unknown): string[] {
  if (typeof text !== "string" || !text.trim()) return [];
  const patterns = text
    .split(/[,\n]/u)
    .map((value) => value.trim())
    .filter(Boolean);
  if (patterns.length > MAX_EXCLUDED_PATTERNS) {
    throw new FilesValidationError(`At most ${MAX_EXCLUDED_PATTERNS} patterns are allowed`);
  }
  for (const pattern of patterns) {
    const problem = excludedPatternProblem(pattern);
    if (problem === "too-long") {
      throw new FilesValidationError(
        `Pattern "${pattern}" exceeds ${MAX_EXCLUDED_PATTERN_LENGTH} characters`
      );
    }
    if (problem === "too-many-wildcards") {
      throw new FilesValidationError(`Pattern "${pattern}" has too many wildcards`);
    }
  }
  return patterns;
}

/** Text of a list of application ids, as the settings form edits it. */
export function idsToText(ids: unknown): string {
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string").join(", ")
    : "";
}

/** Parses the pinned-apps text into the stored list shape. */
export function parseIdsText(text: unknown): string[] {
  return typeof text === "string"
    ? text
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    : [];
}

/**
 * Validator of the excluded-patterns text field.
 * @class ExcludedPatternsTextValidator
 */
@validator(EXCLUDED_PATTERNS_KEY)
export class ExcludedPatternsTextValidator extends Validator {
  constructor(message = "Invalid excluded pattern") {
    super(message, "string", Array.name);
  }

  hasErrors(value: string): string | undefined {
    try {
      parsePatternsText(value);
      return undefined;
    } catch (error: unknown) {
      return fieldMessage(error);
    }
  }
}

/** Property decorator validating excluded-patterns text. */
export function excludedPatternsText(
  message = "Invalid excluded pattern"
): PropertyDecorator {
  return ((target: object, propKey?: any) =>
    apply(
      propMetadata(Metadata.key(EXCLUDED_PATTERNS_KEY, propKey), message),
      innerValidationDecorator(excludedPatternsText, EXCLUDED_PATTERNS_KEY, {
        message,
        async: false,
      })
    )(target, propKey)) as PropertyDecorator;
}
