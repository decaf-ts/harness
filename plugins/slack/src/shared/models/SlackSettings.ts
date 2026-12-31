/**
 * @module harness-slack/shared/models/SlackSettings
 * @description The one model of the Slack settings: what is stored and what the settings screen draws.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { SLACK_SETTINGS_TABLE } from "../constants/tables.js";

/** Fixed singleton id of the settings row. */
export const SLACK_SETTINGS_ID = "slack";

/** Panel id of the settings section. */
export const SLACK_SETTINGS_PANEL_ID = "slack.settings";

/** Vault name of the Slack app key. */
export const SLACK_SECRET_NAME = "HARNESS_SLACK_TOKEN";

/** Longest channel text accepted, in characters. */
export const SLACK_CHANNEL_MAX_LENGTH = 100;

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_SLACK_SETTINGS = {
  id: SLACK_SETTINGS_ID,
  enabled: true,
  credential: "",
  channel: "",
  waits: true,
  done: false,
  failed: true,
  notify: true,
  state: "",
};

/**
 * @description Persisted Slack plugin settings (one singleton row)
 * @summary `enabled` is the switch of the plugin, `credential` keeps only the
 * reference of the key in the vault and `state` is written by the service, never
 * taken from a save.
 * @param {ModelArg<SlackSettings>} [data] - optional initial values.
 * @class SlackSettings
 * @extends Model
 * @category Plugins
 */
// The `@panel` feeds the catalogue of the server, where the settings page reads the title and the order of the section.
// `decaf.plugin.settings` of package.json repeats them for when the plugin is off.
@table(SLACK_SETTINGS_TABLE)
@panel({
  id: SLACK_SETTINGS_PANEL_ID,
  pluginId: "slack",
  slot: "sidebar.settings",
  title: "slack.settings.title",
  description: "slack.settings.description",
  order: 212,
})
@uimodel("ngx-decaf-crud-form")
@model()
export class SlackSettings extends Model {
  /** Text the plugin catalogue shows for the model. */
  static readonly description = "Persisted Slack plugin settings.";

  constructor(data?: ModelArg<SlackSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_SLACK_SETTINGS);
  }

  /** Fixed singleton id; always {@link SLACK_SETTINGS_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "slack.settings.id" })
  id!: string;

  /** Whether the harness tells the channel anything. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.enabled",
    switcher: true,
  })
  enabled!: boolean;

  /** Reference of the app key in the vault, or the key itself while the form holds it. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.credential",
    helperText: "slack.settings.credentialHelp",
    type: "text",
  })
  credential!: string;

  /** Name with `#`, or id, of the channel the harness writes to. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.channel",
    helperText: "slack.settings.channelHelp",
    type: "text",
  })
  channel!: string;

  /** Tell when a card or a workflow waits for the person. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.waits",
    switcher: true,
  })
  waits!: boolean;

  /** Tell when a card is done or a workflow ended well. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.done",
    switcher: true,
  })
  done!: boolean;

  /** Tell when a card was blocked with nobody at work or a workflow failed. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.failed",
    switcher: true,
  })
  failed!: boolean;

  /** Tell what a Notify block of a workflow has to say. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.notify",
    switcher: true,
  })
  notify!: boolean;

  /** Last answer of Slack: `Sent, <hour>` or the reason of the last failure; written by the service. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "slack.settings.state",
    type: "text",
    disabled: true,
  })
  state!: string;
}
