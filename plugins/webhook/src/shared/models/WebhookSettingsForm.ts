/**
 * @module harness-webhook/shared/models/WebhookSettingsForm
 * @description Model of the Webhooks settings: the stored row and the form of the page.
 * @summary Drawn by the shared settings card and stored by the `harness-webhook-settings` service in
 * `harness_webhook_settings`; this module converts between the form values and
 * {@link WebhookSettings}. The patterns are given
 * as `source` text: the form also hands them to the Angular validator, which does not read the
 * `/.../` text the decorator makes of a `RegExp`.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  max,
  min,
  model,
  pattern,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import type { WebhookSettings, WebhookSettingsResponse } from "../contracts.js";
import {
  DEFAULT_WEBHOOK_SETTINGS,
  WEBHOOK_MAX_BODY_BYTES,
  WEBHOOK_MIN_BODY_BYTES,
  WEBHOOK_PATH_PATTERN,
  WEBHOOK_SECRET_ENV_PATTERN,
  WEBHOOK_SOURCE_PATTERN,
  normalizeWebhookSettings,
} from "../settings.js";
import { WEBHOOK_SETTINGS_TABLE } from "../constants/tables.js";

/**
 * @description Decorated Webhooks settings model
 * @summary One row with a fixed id. Only the name of the secret's environment variable is kept.
 * The backend closes the generated routes with `expose("never")`, as the row decides what may enter.
 * @class WebhookSettingsForm
 * @extends Model
 */
@table(WEBHOOK_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcf-webhook-settings-model" })
@model()
export class WebhookSettingsForm extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Settings of the webhook ingress.";

  constructor(data?: ModelArg<WebhookSettingsForm>) {
    super(data);
  }

  /** Fixed id of the only row. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.webhooks.tab" })
  id!: string;

  /** The switch of the plugin in the settings page; never stored. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.webhooks.plugin", switcher: true })
  enabled?: boolean;

  /**
   * The stored `enabled` value, which opens the GitHub route. The settings card reserves the name
   * `enabled` for the switch of the plugin itself (above).
   */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.webhooks.enabled",
    switcher: true,
  })
  ingress: boolean = DEFAULT_WEBHOOK_SETTINGS.enabled;

  /** Adapter instance id carried to rules. */
  @required()
  @pattern(WEBHOOK_SOURCE_PATTERN.source)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.webhooks.source",
    helperText: "settings.webhooks.sourceHint",
    type: "text",
  })
  source: string = DEFAULT_WEBHOOK_SETTINGS.source;

  /** Exact route path. */
  @required()
  @pattern(WEBHOOK_PATH_PATTERN.source)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.webhooks.path",
    helperText: "settings.webhooks.pathHint",
    type: "text",
  })
  path: string = DEFAULT_WEBHOOK_SETTINGS.path;

  /** Name of the environment variable holding the secret, never its value. */
  @required()
  @pattern(WEBHOOK_SECRET_ENV_PATTERN.source)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.webhooks.secretEnv",
    helperText: "settings.webhooks.secretEnvHint",
    type: "text",
  })
  secretEnv: string = DEFAULT_WEBHOOK_SETTINGS.secretEnv;

  /** Raw body ceiling in bytes. */
  @required()
  @min(WEBHOOK_MIN_BODY_BYTES)
  @max(WEBHOOK_MAX_BODY_BYTES)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.webhooks.maxBodyBytes",
    helperText: "settings.webhooks.maxBodyHint",
    type: "number",
  })
  maxBodyBytes: number = DEFAULT_WEBHOOK_SETTINGS.maxBodyBytes;

  /** Ids of the registered rules, read-only. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.webhooks.rulesTitle",
    type: "text",
    readonly: true,
  })
  rules: string = "";

  /** Millisecond timestamp of the last save. */
  @required()
  @prop()
  updatedAt!: number;
}

/**
 * @description Form values of a settings response
 * @param {WebhookSettingsResponse} response - answer of `GET /webhooks/settings`.
 * @return {Record<string, unknown>} values of {@link WebhookSettingsForm}.
 * @function webhookFormValues
 */
export function webhookFormValues(
  response: WebhookSettingsResponse
): Record<string, unknown> {
  const { enabled, ...settings } = normalizeWebhookSettings(response.settings);
  return { ...settings, ingress: enabled, rules: response.rules.join(", ") };
}

/**
 * @description Settings document of the submitted form values
 * @param {Record<string, unknown>} values - values of {@link WebhookSettingsForm}.
 * @return {WebhookSettings} the document the configuration route validates.
 * @function webhookSettingsFromValues
 */
export function webhookSettingsFromValues(
  values: Record<string, unknown>
): WebhookSettings {
  const text = (key: string): string => String(values[key] ?? "").trim();
  return {
    enabled: values["ingress"] === true,
    source: text("source"),
    path: text("path"),
    secretEnv: text("secretEnv"),
    maxBodyBytes: Number(values["maxBodyBytes"]),
  };
}
