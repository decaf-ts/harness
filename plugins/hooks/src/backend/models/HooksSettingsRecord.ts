/**
 * @module harness-hooks/backend/models/HooksSettingsRecord
 * @description Stored settings of the hooks plugin.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { HOOKS_SETTINGS_TABLE } from "../../shared/constants/tables.js";
import type { HooksSettings } from "../../shared/contracts.js";

/**
 * @description The settings the Hooks screen edits, as one row
 * @summary Wraps {@link HooksSettings}, whose fields are declared only in `shared/`. Its `sources`
 * are the hook files to read, not the hooks themselves (`UserHookRecord`) nor their trust
 * (`HookTrustRecord`). Written only by `HooksSettingsService`; no CRUD route is generated, as the
 * row decides what may run.
 * @class HooksSettingsRecord
 * @extends Model
 * @category Plugins
 */
@table(HOOKS_SETTINGS_TABLE)
@model()
@expose("never")
export class HooksSettingsRecord extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Settings of the command hooks.";

  constructor(data?: ModelArg<HooksSettingsRecord>) {
    super(data);
  }

  /** Fixed id of the only row. */
  @pk()
  id!: string;

  /** The whole settings document. */
  @required()
  @prop()
  settings!: HooksSettings;

  /** Millisecond timestamp of the last save. */
  @required()
  @prop()
  updatedAt!: number;
}
