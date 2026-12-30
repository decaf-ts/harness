/**
 * @module harness-providers/shared/address
 * @description The one rule for the address of a provider, used by the form and by the server.
 */

/** Why an address cannot be used. */
export type ProviderAddressProblem = "required" | "invalid";

/** The scheme of an address; a row stores it apart from the rest. */
export type ProviderScheme = "http" | "https";

/** The address to use, whole and in the two parts a row stores, or why there is none. */
export type ProviderAddress =
  | { address: string; scheme: ProviderScheme; location: string; problem?: undefined }
  | { address?: undefined; scheme?: undefined; location?: undefined; problem: ProviderAddressProblem };

/** A text that starts with a scheme. */
const SCHEMED = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Endpoints people paste whole: the requests add them to the base by themselves. */
const ENDPOINT =
  /\/(?:chat\/completions|responses|messages|models\/[^/]+:(?:stream)?generateContent)$/i;

/**
 * @description Read what a person typed as the address of a provider
 * @summary `http` and `https` are accepted, on any host; no scheme means `https://`. A full
 * endpoint is cut to its base, and the trailing slash goes. Another scheme, and an address with
 * a user, a query or a fragment, are refused, since the last three could carry a key. The
 * protocol of the provider is not looked at.
 * @param {unknown} value - the typed text.
 * @return {ProviderAddress} the address with its `scheme` and `location` (host, port and path),
 * or the problem.
 * @function providerAddress
 * @category Providers
 */
export function providerAddress(value: unknown): ProviderAddress {
  const typed = typeof value === "string" ? value.trim() : "";
  if (!typed) return { problem: "required" };
  const text = SCHEMED.test(typed) ? typed : `https://${typed}`;
  if (/[\s?#]/.test(text)) return { problem: "invalid" };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { problem: "invalid" };
  }
  const scheme = url.protocol.slice(0, -1);
  if ((scheme !== "http" && scheme !== "https") || url.username || url.password) {
    return { problem: "invalid" };
  }
  const slashless = (path: string): string => path.replace(/\/+$/, "");
  const location = url.host + slashless(slashless(url.pathname).replace(ENDPOINT, ""));
  return { address: composeProviderAddress(scheme, location), scheme, location };
}

/**
 * @description The whole address of a stored row
 * @summary The one place the two parts become a URL again. A stored address that already has a
 * scheme is returned as it is; one with neither is `https`.
 * @param {ProviderScheme | undefined} scheme - the stored scheme.
 * @param {string} location - the stored host, port and path.
 * @return {string} the URL, or the empty text of a row with no address.
 * @function composeProviderAddress
 * @category Providers
 */
export function composeProviderAddress(
  scheme: ProviderScheme | undefined,
  location: string
): string {
  if (!location || SCHEMED.test(location)) return location;
  return `${scheme ?? "https"}://${location}`;
}

/**
 * @description Whether an address moved to another origin: scheme, host or port
 * @summary A stored key belongs to the origin it was saved with, so the server and the form ask for
 * it again when this answers true. A changed path is the same origin.
 * @param {string} saved - the address of the row.
 * @param {string} next - the address that replaces it.
 * @return {boolean} true when the origins differ, or one of two different addresses is not a URL.
 * @function providerHostChanged
 * @category Providers
 */
export function providerHostChanged(saved: string, next: string): boolean {
  const origin = (address: string): string => {
    try {
      return new URL(address).origin;
    } catch {
      return address;
    }
  };
  return origin(saved) !== origin(next);
}

/** Host of Google's own Gemini API: its paths start with a version people often leave out. */
const GEMINI_HOST = "generativelanguage.googleapis.com";

/**
 * @description The base the requests of a protocol are appended to
 * @summary The one place the stored address changes before a request, for the chat, the model
 * listing and the tests; the stored address stays what the user typed. Anthropic addresses are
 * published with and without `/v1`, so one trailing `/v1` is dropped and then added. Gemini's
 * public host takes `/v1beta` when the address names no version. Other addresses are used as typed.
 * @param {string} protocol - the protocol of the provider.
 * @param {string} address - an address {@link providerAddress} accepted.
 * @return {string} the base, without a trailing slash.
 * @function providerApiBase
 * @category Providers
 */
export function providerApiBase(protocol: string | undefined, address: string): string {
  const base = address.replace(/\/+$/, "");
  if (protocol === "anthropic-messages") return `${base.replace(/\/v1$/i, "")}/v1`;
  if (protocol !== "google-generative-ai") return base;
  const url = new URL(base);
  return url.hostname === GEMINI_HOST && !/\/v\d+(?:alpha|beta)?(?:\/|$)/i.test(url.pathname)
    ? `${base}/v1beta`
    : base;
}

/**
 * @description The headers an Anthropic-format address reads its key from
 * @summary Anthropic reads `x-api-key`. A gateway speaking the same format may document only a
 * bearer token, so any other host gets both. Chat, listing and tests use this one rule.
 * @param {string} address - an address {@link providerAddress} accepted.
 * @param {string} key - the key of the provider.
 * @return {Record<string, string>} the key headers.
 * @function anthropicKeyHeaders
 * @category Providers
 */
export function anthropicKeyHeaders(address: string, key: string): Record<string, string> {
  return {
    "x-api-key": key,
    ...(new URL(address).hostname === "api.anthropic.com" ? {} : { authorization: `Bearer ${key}` }),
  };
}
