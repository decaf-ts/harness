/**
 * @module harness-webhook/backend/services/WebhookSettingsService
 * @description The stored webhook settings (`harness-webhook-settings`).
 */
import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { WebhookSettings } from "../../shared/contracts.js";
import { WEBHOOK_SETTINGS_ID } from "../../shared/constants/tables.js";
import { WebhookValidationError } from "../../shared/errors.js";
import { WebhookSettingsForm } from "../../shared/models/WebhookSettingsForm.js";
import {
  DEFAULT_WEBHOOK_SETTINGS,
  normalizeWebhookSettings,
  validateWebhookSettings,
} from "../../shared/settings.js";

/**
 * @description Keep the webhook settings and serve them live
 * @summary The deployment's plugin configuration is the value only while no row exists; after a
 * save the row wins. The ingress reads {@link snapshot} on every delivery.
 * @class WebhookSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-webhook-settings")
export class WebhookSettingsService extends Service {
  private persistence?: ModelService<WebhookSettingsForm>;
  private seed: WebhookSettings = normalizeWebhookSettings(undefined);
  private stored?: WebhookSettings;

  constructor() {
    super();
  }

  /**
   * @description Take the deployment's values and read the saved row
   * @param {unknown} config - effective plugin configuration.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} rejects when the row cannot be read, so the plugin stays closed.
   */
  async configure(config: unknown, ...args: MaybeContextualArg<any>): Promise<void> {
    await this.logCtx(args, "configure", true);
    this.configureSeed(config);
    this.persistence = undefined;
    this.stored = undefined;
    const row = await this.row(...args);
    if (row) this.stored = this.project(row);
  }

  /**
   * @description Replace the values used while no row exists
   * @param {unknown} config - effective plugin configuration.
   * @return {void}
   */
  configureSeed(config: unknown): void {
    this.seed = normalizeWebhookSettings(config);
  }

  /**
   * @description The settings in force now
   * @return {WebhookSettings} the saved row, else the deployment's values.
   */
  snapshot(): WebhookSettings {
    return { ...(this.stored ?? this.seed) };
  }

  /**
   * @description Validate and save the settings; they apply at once
   * @param {unknown} body - a whole {@link WebhookSettings} document.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<WebhookSettings>} the saved settings.
   * @throws {WebhookValidationError} (400) an invalid or unknown field.
   */
  async save(body: unknown, ...args: MaybeContextualArg<any>): Promise<WebhookSettings> {
    const { log, ctxArgs } = (await this.logCtx(args, "save", true)).for(this.save);
    const { errors } = validateWebhookSettings(body);
    const invalid = Object.keys(errors);
    if (body && typeof body === "object") {
      invalid.push(...Object.keys(body).filter((key) => !(key in DEFAULT_WEBHOOK_SETTINGS)));
    }
    if (invalid.length) {
      throw new WebhookValidationError(`Invalid webhook settings: ${invalid.join(", ")}`);
    }
    const { enabled, ...settings } = body as WebhookSettings;
    const next = new WebhookSettingsForm({
      id: WEBHOOK_SETTINGS_ID,
      ...settings,
      ingress: enabled,
      updatedAt: Date.now(),
    });
    const saved = (await this.row(...args))
      ? await this.repo().update(next, ...ctxArgs)
      : await this.repo().create(next, ...ctxArgs);
    this.stored = this.project(saved);
    log.info("Saved webhook settings", { enabled });
    return this.snapshot();
  }

  private project(row: WebhookSettingsForm): WebhookSettings {
    return normalizeWebhookSettings({
      enabled: row.ingress,
      source: row.source,
      path: row.path,
      secretEnv: row.secretEnv,
      maxBodyBytes: row.maxBodyBytes,
    });
  }

  private async row(...args: MaybeContextualArg<any>): Promise<WebhookSettingsForm | undefined> {
    try {
      return await this.repo().read(WEBHOOK_SETTINGS_ID, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private repo(): ModelService<WebhookSettingsForm> {
    this.persistence ??= ModelService.forModel<WebhookSettingsForm, ModelService<WebhookSettingsForm>>(
      WebhookSettingsForm
    );
    return this.persistence;
  }
}
