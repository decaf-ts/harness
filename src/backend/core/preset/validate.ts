import type {
  PresetCompositionRow,
  PresetDefinition,
  PresetPersona,
} from "./types";
import { PresetValidationError } from "./errors";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Trim a preset id and reject an empty or non-string value.
 */
export function normalizePresetId(id: unknown): string {
  if (!isNonEmptyString(id)) {
    throw new PresetValidationError("A preset id must be a non-empty string");
  }
  return id.trim();
}

/**
 * Validate a parsed composition row list, including nested groups.
 * Returns the first problem, or undefined when the list is well formed.
 */
export function entryListProblem(
  rows: unknown,
  at = ""
): string | undefined {
  if (!Array.isArray(rows)) {
    return at === ""
      ? "the composition must be a top-level list of plugin rows"
      : `group ${at} must hold a list of plugin rows`;
  }
  for (const [index, row] of rows.entries()) {
    const label =
      at === ""
        ? `row ${index + 1}`
        : `${at} row ${index + 1}`;
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      return `${label} is not a plugin row (expected a map with a "name")`;
    }
    const { name, group, config } = row as {
      name?: unknown;
      group?: unknown;
      config?: unknown;
    };
    if (!isNonEmptyString(name)) {
      return `${label} names no plugin (a "name" string is required)`;
    }
    if (group === true) {
      const nested = entryListProblem(config, label);
      if (nested !== undefined) return nested;
    }
  }
  return undefined;
}

/**
 * Normalize and validate an optional persona contribution.
 */
export function normalizePersona(
  persona: PresetPersona | undefined
): PresetPersona | undefined {
  if (persona === undefined) return undefined;
  if (typeof persona !== "object" || persona === null) {
    throw new PresetValidationError("A preset persona must be an object");
  }
  if (typeof persona.prefix !== "string") {
    throw new PresetValidationError("A preset persona prefix must be a string");
  }
  if (persona.suffix !== undefined && typeof persona.suffix !== "string") {
    throw new PresetValidationError("A preset persona suffix must be a string");
  }
  if (
    persona.complete !== undefined &&
    typeof persona.complete !== "boolean"
  ) {
    throw new PresetValidationError(
      "A preset persona complete flag must be a boolean"
    );
  }
  return {
    prefix: persona.prefix,
    ...(persona.suffix === undefined ? {} : { suffix: persona.suffix }),
    ...(persona.complete === undefined ? {} : { complete: persona.complete }),
  };
}

/**
 * Collect every validation problem for one preset definition.
 */
export function validatePresetDefinition(
  definition: PresetDefinition
): string[] {
  const problems: string[] = [];
  if (typeof definition !== "object" || definition === null) {
    return ["a preset definition must be an object"];
  }
  if (!isNonEmptyString(definition.id)) {
    problems.push('the preset id must be a non-empty string');
  }
  if (
    definition.order !== undefined &&
    !Number.isFinite(definition.order)
  ) {
    problems.push('the preset order must be a finite number');
  }
  if (
    definition.default !== undefined &&
    typeof definition.default !== "boolean"
  ) {
    problems.push('the preset default flag must be a boolean');
  }
  if (
    definition.readOnly !== undefined &&
    typeof definition.readOnly !== "boolean"
  ) {
    problems.push('the preset readOnly flag must be a boolean');
  }
  try {
    normalizePersona(definition.persona);
  } catch (error: unknown) {
    problems.push(
      error instanceof Error ? error.message : String(error)
    );
  }
  if (definition.plugins !== undefined) {
    const problem = entryListProblem(definition.plugins);
    if (problem !== undefined) problems.push(problem);
  }
  return problems;
}

/**
 * Throw a {@link PresetValidationError} when the definition is invalid.
 */
export function assertValidPresetDefinition(
  definition: PresetDefinition
): void {
  const problems = validatePresetDefinition(definition);
  if (problems.length > 0) {
    throw new PresetValidationError(
      `Invalid preset "${String(
        (definition as PresetDefinition | undefined)?.id
      )}": ${problems.join("; ")}`
    );
  }
}

/**
 * Return a detached copy of a composition row list.
 */
export function cloneComposition(
  rows: PresetCompositionRow[] | undefined
): PresetCompositionRow[] {
  return (rows ?? []).map((row) => ({
    ...row,
    ...(row.group === true && Array.isArray(row.config)
      ? { config: cloneComposition(row.config as PresetCompositionRow[]) }
      : {}),
  }));
}
