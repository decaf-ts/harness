import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { HARNESS_SETTINGS_TABLE } from "../../../shared/constants/tables";

/**
 * @description Identifier of the singleton harness settings row
 * @const HARNESS_SETTINGS_ID
 * @category Server
 */
export const HARNESS_SETTINGS_ID = "global";

/**
 * @description Durable harness settings document
 * @summary A single persisted row that carries the user-tunable application
 * settings. Settings pages are decorated models rendered by the model
 * renderer, so plugins can extend the drawer by decorating this model rather
 * than by editing UI code.
 * @class Settings
 * @category Server
 * @example
 * ```typescript
 * const settings = new Settings({
 *   id: HARNESS_SETTINGS_ID,
 *   values: { guard: "ask" },
 *   updatedAt: new Date(),
 * });
 * ```
 */
@table(HARNESS_SETTINGS_TABLE)
@uimodel("div", { class: "dcfh-settings" })
@model()
export class Settings extends Model {
  constructor(data?: ModelArg<Settings>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.id.label",
    hidden: true,
  })
  id!: string;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.values.label",
  })
  values!: Record<string, any>;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.settings.updatedAt.label",
    type: "datetime",
  })
  updatedAt!: Date;
}

/**
 * @description Projection of a harness {@link Settings} row
 * @interface HarnessSettingsDocument
 * @category Server
 */
export interface HarnessSettingsDocument {
  id: string;
  values: Record<string, any>;
  updatedAt: Date;
}
