/**
 * @module shared/settings/skill-preferences
 * @description Skill catalog settings rules shared by the server and the client.
 * @summary Pure validation and normalisation of the `skills` settings group: the catalog
 * description cap, excluded skill names, custom skill roots and watching. The server
 * validates `PUT /settings` with these functions and the client reads the same defaults,
 * so both sides agree on the stored shape.
 */
import { HarnessError } from "../errors";
import { SKILL_NAME_PATTERN } from "../skills";

/** Minimum allowed catalog description length. */
export const SKILL_CATALOG_DESCRIPTION_MIN_LENGTH = 3;

/** Maximum allowed catalog description length. */
export const SKILL_CATALOG_DESCRIPTION_MAX_LENGTH = 2000;

/** Default catalog description length. */
export const DEFAULT_SKILL_CATALOG_DESCRIPTION_LENGTH = 500;

/** Maximum number of excluded skill names. */
export const SKILL_EXCLUDED_SKILLS_MAX = 200;

/** Maximum number of custom skill roots. */
export const SKILL_CUSTOM_ROOTS_MAX = 20;

/** Stored skills preferences group. */
export interface SkillPreferences {
  /** Maximum description length rendered in the session catalog. */
  catalogDescriptionMaxLength: number;
  /** Exact skill names omitted from the catalog, tool and `/name` invocation. */
  excludedSkills: string[];
  /** Absolute custom skill root directories. */
  customRoots: string[];
  /** Whether skill roots are watched for changes. */
  watch: boolean;
}

/** Default skills preferences read when the group is absent. */
export const DEFAULT_SKILL_PREFERENCES: Readonly<SkillPreferences> = {
  catalogDescriptionMaxLength: DEFAULT_SKILL_CATALOG_DESCRIPTION_LENGTH,
  excludedSkills: [],
  customRoots: [],
  watch: true,
};

function validationError(message: string): HarnessError {
  return new HarnessError(message, "ValidationError", 400);
}

/**
 * @description Whether a string is an absolute path on POSIX or Windows
 * @summary Shared code has no `node:path`; absolute means a leading `/`, a Windows drive
 * prefix (`C:\` or `C:/`) or a UNC prefix (`\\server`).
 * @param {unknown} value - the value to test.
 * @return {boolean} true when the value is an absolute path string.
 * @function isAbsoluteSkillRoot
 * @category Skills
 */
export function isAbsoluteSkillRoot(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (value.startsWith("/") ||
      /^[A-Za-z]:[\\/]/.test(value) ||
      value.startsWith("\\\\"))
  );
}

function normalizeCatalogDescriptionMaxLength(value: unknown): number {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_SKILL_PREFERENCES.catalogDescriptionMaxLength;
  }
  const count = typeof value === "string" ? Number(value) : value;
  if (
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < SKILL_CATALOG_DESCRIPTION_MIN_LENGTH ||
    count > SKILL_CATALOG_DESCRIPTION_MAX_LENGTH
  ) {
    throw validationError(
      `catalogDescriptionMaxLength must be a whole number between ${SKILL_CATALOG_DESCRIPTION_MIN_LENGTH} and ${SKILL_CATALOG_DESCRIPTION_MAX_LENGTH}`
    );
  }
  return count;
}

function normalizeExcludedSkills(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw validationError("excludedSkills must be an array of kebab-case skill names");
  }
  if (value.length > SKILL_EXCLUDED_SKILLS_MAX) {
    throw validationError(
      `excludedSkills must have at most ${SKILL_EXCLUDED_SKILLS_MAX} entries`
    );
  }
  return value.map((entry) => {
    if (typeof entry !== "string" || !SKILL_NAME_PATTERN.test(entry)) {
      throw validationError(
        `excludedSkills entries must be kebab-case skill names; got ${JSON.stringify(entry)}`
      );
    }
    return entry;
  });
}

function normalizeCustomRoots(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw validationError("customRoots must be an array of absolute paths");
  }
  if (value.length > SKILL_CUSTOM_ROOTS_MAX) {
    throw validationError(
      `customRoots must have at most ${SKILL_CUSTOM_ROOTS_MAX} entries`
    );
  }
  return value.map((entry) => {
    if (!isAbsoluteSkillRoot(entry)) {
      throw validationError(
        `customRoots entries must be absolute paths; got ${JSON.stringify(entry)}`
      );
    }
    return entry;
  });
}

function normalizeWatch(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "boolean") {
    throw validationError("watch must be a boolean");
  }
  return value;
}

/**
 * @description Normalise and validate the skills preferences group
 * @summary Absent groups and omitted fields read as defaults; invalid limits, names,
 * custom roots or watch values reject with a `ValidationError` (400) whose message starts
 * with the field name so the settings form can show it on its row.
 * @param {unknown} input - raw stored or submitted skills group.
 * @return {SkillPreferences} the complete normalized group.
 * @throws {HarnessError} `ValidationError` (400) on an invalid field.
 * @function normalizeSkillPreferences
 * @category Skills
 */
export function normalizeSkillPreferences(input: unknown): SkillPreferences {
  if (input === undefined || input === null) {
    return {
      ...DEFAULT_SKILL_PREFERENCES,
      excludedSkills: [],
      customRoots: [],
    };
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw validationError("skills settings must be an object");
  }
  const record = input as Record<string, unknown>;
  return {
    catalogDescriptionMaxLength: normalizeCatalogDescriptionMaxLength(
      record["catalogDescriptionMaxLength"]
    ),
    excludedSkills: normalizeExcludedSkills(record["excludedSkills"]),
    customRoots: normalizeCustomRoots(record["customRoots"]),
    watch: normalizeWatch(record["watch"]),
  };
}
