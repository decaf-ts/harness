const PROVIDER_SECRET_PREFIX = "HARNESS_PROVIDER_";
const PROVIDER_SECRET_SUFFIX = "_API_KEY";
const PROVIDER_SECRET_NAMESPACE = /^HARNESS_PROVIDER_/i;

/**
 * @description Reports whether a secret name is in the reserved provider
 * credential namespace.
 * @summary The namespace prefix `HARNESS_PROVIDER_` is matched
 * case-insensitively against the trimmed name; non-string input returns `false`
 * instead of throwing.
 * @param {string} name - candidate secret name to inspect.
 * @returns {boolean} `true` when `name` belongs to the reserved provider
 * credential namespace, otherwise `false`.
 * @function isReservedProviderSecretName
 * @memberOf module:harness
 */
export function isReservedProviderSecretName(name: string): boolean {
  return (
    typeof name === "string" &&
    PROVIDER_SECRET_NAMESPACE.test(name.trim())
  );
}

/**
 * @description Derive the lossless provider-owned secret name for a provider
 * id.
 * @summary Trims the provider id and encodes each byte of its UTF-8 form as two
 * uppercase hexadecimal digits, yielding
 * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY`. Because the
 * encoding is lossless, punctuation and case are preserved and distinct
 * provider ids never collapse into the same secret name. Blank or non-string
 * ids return an empty string.
 * @param {string} providerId - provider identifier to encode.
 * @returns {string} the derived `HARNESS_PROVIDER_<HEX>_API_KEY` name, or an
 * empty string when `providerId` is blank or not a string.
 * @function providerSecretName
 * @memberOf module:harness
 * @example
 * ```typescript
 * import { providerSecretName } from "@decaf-ts/harness";
 *
 * providerSecretName("pdm.ai");
 * // "HARNESS_PROVIDER_70646D2E6169_API_KEY"
 * ```
 */
export function providerSecretName(providerId: string): string {
  const id = typeof providerId === "string" ? providerId.trim() : "";
  if (!id) return "";
  let encoded = "";
  for (const byte of new TextEncoder().encode(id)) {
    encoded += byte.toString(16).padStart(2, "0").toUpperCase();
  }
  return `${PROVIDER_SECRET_PREFIX}${encoded}${PROVIDER_SECRET_SUFFIX}`;
}
