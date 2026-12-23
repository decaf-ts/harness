import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { DUMMY_SETTINGS_TABLE } from "../constants/tables.js";
import { DUMMY_PING_REPLY } from "../ping.js";

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_DUMMY_SETTINGS = { id: "dummy", reply: DUMMY_PING_REPLY, repeat: 1 };

/**
 * The stored row and the form of the settings page at once.
 * `decaf.plugin.settings` of package.json repeats the `@panel`, for when the plugin is off.
 */
@table(DUMMY_SETTINGS_TABLE)
@panel({
  id: "dummy.settings",
  slot: "sidebar",
  title: "dummy.settings.title",
  description: "dummy.settings.description",
  order: 200,
})
@uimodel("ngx-decaf-crud-form")
@model()
export class DummySettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Settings of the example plugin.";

  constructor(data?: ModelArg<DummySettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_DUMMY_SETTINGS);
  }

  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "dummy.settings.id" })
  id!: string;

  /** What `GET /dummy/ping` answers. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "dummy.settings.reply", type: "text" })
  reply!: string;

  /** How many times the answer is written, 1 to 10. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "dummy.settings.repeat", type: "number" })
  repeat!: number;
}
