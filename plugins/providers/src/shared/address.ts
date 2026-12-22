/**
 * @module harness-providers/shared/address
 * @description The one rule for the address of a provider, used by the form and by the server.
 */

/** Why an address cannot be used. */
export type ProviderAddressProblem = "required" | "insecure" | "invalid";

/** The address to keep, or why there is none. */
export type ProviderAddress =
  | { address: string; problem?: undefined }
  | { address?: undefined; problem: ProviderAddressProblem };

/** Endpoints people paste whole: the requests add them to the base by themselves. */
const ENDPOINT =
  /\/(?:chat\/completions|responses|messages|models\/[^/]+:(?:stream)?generateContent)$/i;

/**
 * @description Read what a person typed as the address of a provider
 * @summary No scheme means `https://`; `http://` is refused. A full endpoint is cut to
 * its base, and the trailing slash goes. An address with a user, a query or a fragment
 * is refused, since it could carry a key. The protocol of the provider is not looked at.
 * @param {unknown} value - the typed text.
 * @return {ProviderAddress} the address, or the problem.
 * @function providerAddress
 * @category Providers
 */
export function providerAddress(value: unknown): ProviderAddress {
  const typed = typeof value === "string" ? value.trim() : "";
  if (!typed) return { problem: "required" };
  if (/^http:\/\//i.test(typed)) return { problem: "insecure" };
  const text = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed)
    ? typed
    : `https://${typed}`;
  if (/[\s?#]/.test(text)) return { problem: "invalid" };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { problem: "invalid" };
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    return { problem: "invalid" };
  }
  const slashless = (path: string): string => path.replace(/\/+$/, "");
  return {
    address:
      url.origin + slashless(slashless(url.pathname).replace(ENDPOINT, "")),
  };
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
