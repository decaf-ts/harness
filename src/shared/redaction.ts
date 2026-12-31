/**
 * @module shared/redaction
 * @description Secret masking of the harness, re-exported from the plugin SDK.
 * @summary The implementation lives in `@decaf-ts/harness-plugin-sdk/shared`
 * so a plugin backend can call it too: a plugin may not import the harness by
 * value.
 */
export {
  isSecretName,
  redactUrl,
  scrubSensitivePatterns,
  redactSensitiveText,
} from "@decaf-ts/harness-plugin-sdk/shared";
