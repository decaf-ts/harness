/**
 * @module harness-webhook/ui
 * @description Client entry of the webhook plugin (`@decaf-ts/harness-webhook/ui`).
 * @summary Exports the Webhooks settings component, the default HTTP client,
 * the injection token and helper that replace it, and the shared contracts.
 */
export { DcfHarnessWebhookSettingsComponent } from "./components/harness-webhook-settings/harness-webhook-settings.component";
export {
  HarnessWebhookClientError,
  HarnessWebhookHttpError,
  WebhookSettingsClient,
  WEBHOOK_PLUGIN_ID,
  WEBHOOK_PLUGIN_PACKAGE,
} from "./transport/webhook-settings.client";
export type { WebhookSettingsClientOptions } from "./transport/webhook-settings.client";
export {
  WEBHOOK_SETTINGS_TRANSPORT,
  provideWebhookSettingsTransport,
} from "./transport/webhook-settings.transport";
export type {
  GitHubWebhookEvent,
  VerifiedWebhookDelivery,
  WebhookModelSelection,
  WebhookPluginStatus,
  WebhookRule,
  WebhookSessionRequest,
  WebhookSettings,
  WebhookSettingsResponse,
  WebhookSettingsTransport,
} from "../shared/contracts";
export {
  DEFAULT_WEBHOOK_SETTINGS,
  normalizeWebhookSettings,
  validateWebhookSettings,
  WEBHOOK_MAX_BODY_BYTES,
  WEBHOOK_MIN_BODY_BYTES,
  WEBHOOK_PATH_PATTERN,
  WEBHOOK_SECRET_ENV_PATTERN,
  WEBHOOK_SOURCE_PATTERN,
} from "../shared/settings";
export type {
  WebhookValidationErrorCode,
  WebhookValidationResult,
} from "../shared/settings";
