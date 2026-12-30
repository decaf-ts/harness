/**
 * @module harness-webhook/ui/helpers/settings-section
 * @description The "GitHub webhooks" tab of the Git settings page.
 */
import type { HarnessPluginApi } from "@decaf-ts/harness-core/ui/shell";
import {
  WebhookSettingsForm,
  webhookFormValues,
  webhookSettingsFromValues,
} from "../../shared/models/WebhookSettingsForm";
import { WebhookSettingsClient } from "../transport/webhook-settings.client";

const client = ({ baseUrl, token, pluginStatuses }: HarnessPluginApi): WebhookSettingsClient =>
  new WebhookSettingsClient(baseUrl, { token, pluginStatuses });

/** The tab, joined to the page of the `page` section by the registry of the application. */
export const WEBHOOK_SECTION = {
  key: "webhooks",
  page: "git",
  label: "settings.webhooks.tab",
  plugin: "webhook",
  model: WebhookSettingsForm,
  load: async (api: HarnessPluginApi): Promise<Record<string, unknown>> =>
    webhookFormValues(await client(api).settings()),
  save: async (api: HarnessPluginApi, values: Record<string, unknown>): Promise<void> => {
    await client(api).saveConfig(webhookSettingsFromValues(values));
  },
} as const;
