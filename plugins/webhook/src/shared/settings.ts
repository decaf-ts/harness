/**
 * @module harness-webhook/shared/settings
 * @description Webhook settings defaults and validation.
 * @summary Pure helpers shared by the backend and the Webhooks settings
 * section: the default configuration and the single validator that disables
 * `Save` in the UI and matches the manifest JSON schema on the server.
 */
import {
  isWebhookPath,
  WEBHOOK_PATH_PATTERN,
} from "@decaf-ts/harness-plugin-sdk/webhook-path";
import type { WebhookSettings } from "./contracts.js";

export { WEBHOOK_PATH_PATTERN };
/** Pattern for the source id. */
export const WEBHOOK_SOURCE_PATTERN = /^[A-Za-z0-9._-]+$/;
/** Pattern for the secret environment variable name. */
export const WEBHOOK_SECRET_ENV_PATTERN = /^[A-Z_][A-Z0-9_]*$/;
/** Smallest accepted body ceiling in bytes. */
export const WEBHOOK_MIN_BODY_BYTES = 1024;
/** Largest accepted body ceiling in bytes. */
export const WEBHOOK_MAX_BODY_BYTES = 26_214_400;
/** Longest accepted source id and secret variable name. */
export const WEBHOOK_MAX_NAME_LENGTH = 128;
/** Longest accepted route path. */
export const WEBHOOK_MAX_PATH_LENGTH = 256;

/** Marker the server uses for redacted values in config snapshots. */
export const WEBHOOK_REDACTED_VALUE = "***redacted***";

/**
 * @description Whether a value is the server's redaction marker
 * @param {unknown} value - candidate value.
 * @return {boolean} true when the value is the redaction marker.
 * @function isRedactedWebhookValue
 */
export function isRedactedWebhookValue(value: unknown): boolean {
  return (
    typeof value === "string" && value.trim() === WEBHOOK_REDACTED_VALUE
  );
}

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
  const textValue = (key: string, fallback: string): string => {
    const value = record[key];
    return typeof value === "string" && !isRedactedWebhookValue(value)
      ? value
      : fallback;
  };
  return {
    enabled:
      typeof record['enabled'] === "boolean"
        ? record['enabled']
        : DEFAULT_WEBHOOK_SETTINGS.enabled,
    source: textValue("source", DEFAULT_WEBHOOK_SETTINGS.source),
    path: textValue("path", DEFAULT_WEBHOOK_SETTINGS.path),
    secretEnv: textValue("secretEnv", DEFAULT_WEBHOOK_SETTINGS.secretEnv),
    maxBodyBytes:
      typeof record['maxBodyBytes'] === "number" &&
      !isRedactedWebhookValue(record['maxBodyBytes'])
        ? record['maxBodyBytes']
        : DEFAULT_WEBHOOK_SETTINGS.maxBodyBytes,
  };
}

/**
 * @description Validate a webhook settings document
 * @summary The single validation table shared by the settings section (which
 * disables `Save`) and the server-side manifest schema:
 * - source: non-empty `[A-Za-z0-9._-]+`
 * - path: exact `/webhooks/github/` plus one segment of letters, digits, `.`,
 *   `_`, `-` (excluding `.` and `..`), from the shared plugin SDK rule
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
    !WEBHOOK_SOURCE_PATTERN.test(value['source']) ||
    value['source'].length > WEBHOOK_MAX_NAME_LENGTH
  ) {
    errors["source"] = "invalid-source";
  }
  if (typeof value['path'] !== "string" || !isWebhookPath(value['path']) || value['path'].length > WEBHOOK_MAX_PATH_LENGTH) {
    errors["path"] = "invalid-path";
  }
  if (
    typeof value['secretEnv'] !== "string" ||
    !WEBHOOK_SECRET_ENV_PATTERN.test(value['secretEnv']) ||
    value['secretEnv'].length > WEBHOOK_MAX_NAME_LENGTH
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
