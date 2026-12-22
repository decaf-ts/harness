/**
 * @module app/models/SkillPreferencesSettings
 * @description Form model of the core Skills settings section.
 * @summary Decorated settings form rendered by the settings page: the catalog description cap
 * (number), the excluded skill names and custom skill roots as comma-separated text, and the
 * root-watching toggle. The backend stores lists while the form edits text, so this module also
 * carries the list/text conversion helpers and the default values shared with the server.
 */
import "reflect-metadata";
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import {
  DEFAULT_SKILL_PREFERENCES,
  SKILL_CATALOG_DESCRIPTION_MAX_LENGTH,
  SKILL_CATALOG_DESCRIPTION_MIN_LENGTH,
} from "@decaf-ts/harness/shared";

/**
 * @description Parse a comma-separated list field into its trimmed entries
 * @summary Empty text and empty entries are dropped, so an empty field yields an empty list.
 * @param {unknown} value - Raw text field value from the form.
 * @return {string[]} The trimmed, non-empty entries.
 * @function parseSkillListText
 */
export function parseSkillListText(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * @description Render a stored string list as comma-separated text for the form
 * @param {unknown} value - Stored list value.
 * @return {string} The comma-separated text, or an empty string when the value is not a list.
 * @function skillListToText
 */
export function skillListToText(value: unknown): string {
  return Array.isArray(value) ? value.map((entry) => String(entry)).join(", ") : "";
}

/**
 * @description Decorated Skills settings form model
 * @summary Renders the catalog description cap as a number field (3 to 2000), the excluded
 * skill names and custom skill roots as comma-separated text fields, and watching as a switch.
 * @class SkillPreferencesSettings
 * @memberOf module:app/models/SkillPreferencesSettings
 */
@uimodel("ngx-decaf-crud-form", { class: "dcfh-skills-settings-model" })
@model()
export class SkillPreferencesSettings extends Model {
  constructor(data?: ModelArg<SkillPreferencesSettings>) {
    super(data);
  }

  /** Maximum characters of a skill description shown in the model catalog (3 to 2000). */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.skills.catalogDescriptionMaxLength.label",
    type: "number",
    helperText: "settings.skills.catalogDescriptionMaxLength.description",
    min: SKILL_CATALOG_DESCRIPTION_MIN_LENGTH,
    max: SKILL_CATALOG_DESCRIPTION_MAX_LENGTH,
    required: true,
  })
  catalogDescriptionMaxLength: number =
    DEFAULT_SKILL_PREFERENCES.catalogDescriptionMaxLength;

  /** Excluded skill names as comma-separated kebab-case text. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.skills.excludedSkills.label",
    type: "text",
    helperText: "settings.skills.excludedSkills.description",
  })
  excludedSkills: string = "";

  /** Custom skill roots as comma-separated absolute paths. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.skills.customRoots.label",
    type: "text",
    helperText: "settings.skills.customRoots.description",
  })
  customRoots: string = "";

  /** Whether skill roots are watched for changes. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "settings.skills.watch.label",
    helperText: "settings.skills.watch.description",
    switcher: true,
  })
  watch: boolean = DEFAULT_SKILL_PREFERENCES.watch;
}
