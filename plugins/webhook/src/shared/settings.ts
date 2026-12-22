/**
 * @module harness-webhook/shared/settings
 * @description Webhook settings defaults and validation.
 * @summary Pure helpers shared by the backend and the Webhooks settings
 * section: the default configuration and the single validator that disables
 * `Save` in the UI and matches the manifest JSON schema on the server.
 */
import type { WebhookSettings } from "./contracts.js";

/** Path rule for `POST /webhooks/github/<segment>`. */
export const WEBHOOK_PATH_PATTERN = /^\/webhooks\/github\/[A-Za-z0-9._-]+$/;
/** Pattern for the source id. */
export const WEBHOOK_SOURCE_PATTERN = /^[A-Za-z0-9._-]+$/;
/** Pattern for the secret environment variable name. */
export const WEBHOOK_SECRET_ENV_PATTERN = /^[A-Z_][A-Z0-9_]*$/;
/** Smallest accepted body ceiling in bytes. */
export const WEBHOOK_MIN_BODY_BYTES = 1024;
/** Largest accepted body ceiling in bytes. */
export const WEBHOOK_MAX_BODY_BYTES = 26_214_400;

/** Default webhook configuration (matches the manifest defaults). */
export const DEFAULT_WEBHOOK_SETTINGS: WebhookSettings = {
  enabled: false,
  source: "primary",
  path: "/webhooks/github/primary",
  secretEnv: "HARNESS_GITHUB_WEBHOOK_SECRET",
  maxBodyBytes: 1_048_576,
};

/** Validation error codes returned by {@link validateWebhookSettings}. */
export type WebhookValidationErrorCode =
  | "invalid-boolean"
  | "invalid-source"
  | "invalid-path"
  | "invalid-secret-env"
  | "invalid-max-body";

/** Per-field validation result. */
export interface WebhookValidationResult {
  readonly valid: boolean;
  readonly errors: Record<string, WebhookValidationErrorCode>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * @description Merge a stored configuration over the defaults
 * @param {unknown} [raw] - stored or partial configuration.
 * @return {WebhookSettings} the normalized settings document.
 * @function normalizeWebhookSettings
 * @category Plugins
 */
export function normalizeWebhookSettings(raw: unknown): WebhookSettings {
  const record = isPlainObject(raw) ? raw : {};
  return {
    enabled:
      typeof record['enabled'] === "boolean"
        ? record['enabled']
        : DEFAULT_WEBHOOK_SETTINGS.enabled,
    source:
      typeof record['source'] === "string"
        ? record['source']
        : DEFAULT_WEBHOOK_SETTINGS.source,
    path:
      typeof record['path'] === "string"
        ? record['path']
        : DEFAULT_WEBHOOK_SETTINGS.path,
    secretEnv:
      typeof record['secretEnv'] === "string"
        ? record['secretEnv']
        : DEFAULT_WEBHOOK_SETTINGS.secretEnv,
    maxBodyBytes:
      typeof record['maxBodyBytes'] === "number"
        ? record['maxBodyBytes']
        : DEFAULT_WEBHOOK_SETTINGS.maxBodyBytes,
  };
}

/**
 * @description Validate a webhook settings document
 * @summary The single validation table shared by the settings section (which
 * disables `Save`) and the server-side manifest schema:
 * - source: non-empty `[A-Za-z0-9._-]+`
 * - path: `/webhooks/github/` plus one segment of letters, digits, `.`, `_`, `-`
 * - secretEnv: `^[A-Z_][A-Z0-9_]*$`
 * - maxBodyBytes: integer 1 024-26 214 400
 * @param {unknown} value - candidate settings document.
 * @return {WebhookValidationResult} validity and per-field error codes.
 * @function validateWebhookSettings
 * @category Plugins
 */
export function validateWebhookSettings(value: unknown): WebhookValidationResult {
  const errors: Record<string, WebhookValidationErrorCode> = {};
  if (!isPlainObject(value)) {
    return { valid: false, errors: { settings: "invalid-source" } };
  }
  if (typeof value['enabled'] !== "boolean") {
    errors["enabled"] = "invalid-boolean";
  }
  if (
    typeof value['source'] !== "string" ||
    !WEBHOOK_SOURCE_PATTERN.test(value['source'])
  ) {
    errors["source"] = "invalid-source";
  }
  if (typeof value['path'] !== "string" || !WEBHOOK_PATH_PATTERN.test(value['path'])) {
    errors["path"] = "invalid-path";
  }
  if (
    typeof value['secretEnv'] !== "string" ||
    !WEBHOOK_SECRET_ENV_PATTERN.test(value['secretEnv'])
  ) {
    errors["secretEnv"] = "invalid-secret-env";
  }
  if (
    typeof value['maxBodyBytes'] !== "number" ||
    !Number.isInteger(value['maxBodyBytes']) ||
    value['maxBodyBytes'] < WEBHOOK_MIN_BODY_BYTES ||
    value['maxBodyBytes'] > WEBHOOK_MAX_BODY_BYTES
  ) {
    errors["maxBodyBytes"] = "invalid-max-body";
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
