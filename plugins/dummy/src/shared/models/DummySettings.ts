import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { max, min, Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { parseSelectOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import { DUMMY_SETTINGS_TABLE } from "../constants/tables.js";
import { DUMMY_PING_REPLY } from "../ping.js";

/** How the answer is written. */
export const DUMMY_LETTERS = ["asTyped", "upper"] as const;
export type DummyLetters = (typeof DUMMY_LETTERS)[number];

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_DUMMY_SETTINGS = {
  id: "dummy",
  reply: DUMMY_PING_REPLY,
  repeat: 1,
  letters: "asTyped" as DummyLetters,
  lines: false,
};

/**
 * The stored row and the form of the settings page at once, one field of each kind: text, number, select and switch. Both forms
 * of the page draw this class: alone in one card (`settings` of `DummyPlugin`), or as one card among others (`DummyLayoutModel`).
 * Every copy with settings keeps this class. It changes the names, the table, the `@panel` and its copy in `package.json`, and
 * replaces the fields. A new option is one more field here, with its default and its rule in `settings.service.ts`; never a second
 * model. A plugin with no settings deletes this file and `backend/settings.*`.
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

  /** How many times the answer is written, 1 to 10; the page checks it too, and shows the error under the field. */
  @required()
  @min(1)
  @max(10)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "dummy.settings.repeat",
    helperText: "dummy.settings.repeatHint",
    type: "number",
  })
  repeat!: number;

  /** How the answer is written. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "dummy.settings.letters",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(DUMMY_LETTERS, { label: "dummy.settings.letterOptions" }),
  })
  letters!: DummyLetters;

  /** Whether each repetition has a line of its own. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "dummy.settings.lines",
    helperText: "dummy.settings.linesHint",
    switcher: true,
  })
  lines!: boolean;
}
