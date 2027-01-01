/**
 * @module shared/settings/SkillSettings
 * @description Model of the Skills settings: the stored row and the form of the page.
 * @summary Drawn by the shared settings card and stored by the server in `harness_skill_settings`;
 * callers keep reading and writing the `skills` group of `/settings` ({@link SkillPreferences}).
 * `excludedSkills` has no form field: the switches of the skill list write it.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  max,
  min,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import {
  DEFAULT_SKILL_CATALOG_DESCRIPTION_LENGTH,
  SKILL_CATALOG_DESCRIPTION_MAX_LENGTH,
  SKILL_CATALOG_DESCRIPTION_MIN_LENGTH,
} from "./skill-preferences";
import { HARNESS_SKILL_SETTINGS_TABLE } from "../constants/tables";
import type { SkillPreferences } from "./skill-preferences";

/**
 * @description Decorated Skills settings model
 * @summary One row with a fixed id. The server closes the generated routes with `expose("never")`,
 * as the row names folders whose skills are loaded.
 * @class SkillSettings
 * @extends Model
 */
@table(HARNESS_SKILL_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcf-skill-settings-model" })
@model()
export class SkillSettings extends Model {
  constructor(data?: ModelArg<SkillSettings>) {
    super(data);
  }

  /** Fixed id of the only row. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.menu.skills",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  /** Maximum description length rendered in the session catalog. */
  @required()
  @min(SKILL_CATALOG_DESCRIPTION_MIN_LENGTH)
  @max(SKILL_CATALOG_DESCRIPTION_MAX_LENGTH)
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.skills.catalogDescriptionMaxLength.label",
    helperText: "settings.skills.catalogDescriptionMaxLength.description",
    type: "number",
  })
  catalogDescriptionMaxLength: number = DEFAULT_SKILL_CATALOG_DESCRIPTION_LENGTH;

  /** Absolute custom skill folders: a list in the row, comma-separated text in the form. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.skills.customRoots.label",
    helperText: "settings.skills.customRoots.description",
    type: "text",
    kind: "folders",
  })
  customRoots: string | string[] = "";

  /** Whether skill roots are watched for changes. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "settings.skills.watch.label",
    helperText: "settings.skills.watch.description",
    switcher: true,
  })
  watch: boolean = true;

  /** Skill names omitted from the catalog, the `skill` tool and `/name`. */
  @list(String)
  @prop()
  excludedSkills!: string[];

  /** Millisecond timestamp of the last save. */
  @prop()
  updatedAt!: number;
}

/**
 * @description Form values of the stored skill preferences
 * @param {SkillPreferences} preferences - the stored group.
 * @return {Record<string, unknown>} values of {@link SkillSettings}.
 * @function skillSettingsValues
 */
export function skillSettingsValues(
  preferences: SkillPreferences
): Record<string, unknown> {
  return {
    catalogDescriptionMaxLength: preferences.catalogDescriptionMaxLength,
    customRoots: preferences.customRoots.join(", "),
    watch: preferences.watch,
  };
}

/**
 * @description Skill preferences of the submitted form values
 * @param {Record<string, unknown>} values - values of {@link SkillSettings}.
 * @param {SkillPreferences} current - the stored group; its `excludedSkills` are kept.
 * @return {SkillPreferences} the group to store.
 * @function skillPreferencesFromValues
 */
export function skillPreferencesFromValues(
  values: Record<string, unknown>,
  current: SkillPreferences
): SkillPreferences {
  return {
    ...current,
    catalogDescriptionMaxLength: Number(values["catalogDescriptionMaxLength"]),
    customRoots: String(values["customRoots"] ?? "")
      .split(",")
      .map((root) => root.trim())
      .filter(Boolean),
    watch: values["watch"] === true,
  };
}
