import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { max, min, Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { SIDE_PANEL_SETTINGS_TABLE } from "../constants/tables.js";

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_SIDE_PANEL_SETTINGS = {
  id: "side-panel",
  closedTabs: 8,
  openInNewConversation: false,
  closeWithLastTab: true,
};

/**
 * The stored row and the form of the side panel settings page at once. Its defaults are what the panel does
 * without a saved row: it remembers 8 closed tabs, a new conversation starts closed and the panel closes with
 * its last tab.
 * `decaf.plugin.settings` of package.json repeats the `@panel`, for when the plugin is off.
 */
@table(SIDE_PANEL_SETTINGS_TABLE)
@panel({
  id: "side-panel.settings",
  slot: "sidebar",
  title: "sidePanel.settings.title",
  description: "sidePanel.settings.description",
  order: 20,
})
@uimodel("ngx-decaf-crud-form")
@model()
export class SidePanelSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Settings of the side panel.";

  constructor(data?: ModelArg<SidePanelSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_SIDE_PANEL_SETTINGS);
  }

  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "sidePanel.settings.id" })
  id!: string;

  /** How many closed tabs "New tab" offers again, 0 to 50; a smaller number holds at once. */
  @required()
  @min(0)
  @max(50)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "sidePanel.settings.closedTabs",
    helperText: "sidePanel.settings.closedTabsHint",
    type: "number",
  })
  closedTabs!: number;

  /** Whether an empty conversation starts with the panel open on "New tab". */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "sidePanel.settings.openInNewConversation",
    helperText: "sidePanel.settings.openInNewConversationHint",
    switcher: true,
  })
  openInNewConversation!: boolean;

  /** Whether the panel closes with its last tab. Off, it stays open on "New tab". */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "sidePanel.settings.closeWithLastTab",
    helperText: "sidePanel.settings.closeWithLastTabHint",
    switcher: true,
  })
  closeWithLastTab!: boolean;
}
