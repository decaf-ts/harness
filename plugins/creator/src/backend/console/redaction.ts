import {
  collectSecretEnvironmentValues,
  redactDeep,
  redactSecrets,
  secretReferences,
  scanSecretKinds,
  REDACTED,
} from "@decaf-ts/harness-plugin-sdk";
import type { CreatorSecretScan } from "./types.js";

export {
  collectSecretEnvironmentValues,
  redactDeep,
  redactSecrets,
  secretReferences,
  scanSecretKinds,
  REDACTED,
};

/**
 * @description Scans text for secrets without returning the secret values.
 * @summary Reports the kinds of well-known tokens, assigned secrets, and
 * environment secret values found, plus any `env:`/`secret:` references.
 * @param {string} value The text to scan.
 * @param {NodeJS.ProcessEnv} [environment] Environment source, defaults to `process.env`.
 * @return {CreatorSecretScan} the scan result (kinds and references only).
 * @function scanSecrets
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function scanSecrets(
  value: string,
  environment: NodeJS.ProcessEnv = process.env
): CreatorSecretScan {
  if (typeof value !== "string") {
    return { found: false, kinds: [], secretReferences: [] };
  }
  const kinds = scanSecretKinds(value, environment);
  return {
    found: kinds.length > 0,
    kinds,
    secretReferences: secretReferences(value),
  };
}

/**
 * @description Coerces an optional string value to text.
 * @param {unknown} value The candidate value.
 * @param {string} [fallback] Text returned when `value` is not a string, defaults to `""`.
 * @return {string} the value when it is a string, otherwise `fallback`.
 * @function maskText
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function maskText(
  value: unknown,
  fallback = ""
): string {
  if (typeof value !== "string") return fallback;
  return value;
}
