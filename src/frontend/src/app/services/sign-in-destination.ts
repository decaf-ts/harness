/**
 * @module app/services/sign-in-destination
 * @description Where a person goes after signing in, from the `returnTo` of the login address.
 * @summary Only a path that starts with one `/` and holds no `\` or ASCII control character is
 * accepted; anything else gives Home.
 */

/** Address after signing in when nothing valid was asked for. */
export const SIGN_IN_HOME = "/home";

/**
 * @description Whether the text holds an ASCII control character (below 0x20 or 0x7F)
 * @param {string} value - text to inspect.
 * @return {boolean} true when a control character is present.
 */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * @description Accepts a return address only when it is an application path
 * @param {string | null | undefined} value - the `returnTo` value.
 * @param {string} [fallback] - address when it is not a safe path.
 * @return {string} the address to load.
 * @function safeReturnTo
 */
export function safeReturnTo(value: string | null | undefined, fallback = SIGN_IN_HOME): string {
  const target = typeof value === "string" ? value.trim() : "";
  if (
    !target.startsWith("/") ||
    target.startsWith("//") ||
    target.includes("\\") ||
    hasControlCharacter(target)
  ) {
    return fallback;
  }
  return target;
}

/**
 * @description Reads the address after signing in from the login URL
 * @param {string} [url] - the login URL, with its `returnTo` query parameter.
 * @return {string} the address to load.
 * @function signInDestination
 */
export function signInDestination(url: string | undefined = globalThis.location?.href): string {
  if (!url) return SIGN_IN_HOME;
  try {
    const parsed = new URL(url, "http://harness.local");
    return safeReturnTo(parsed.searchParams.get("returnTo"));
  } catch {
    return SIGN_IN_HOME;
  }
}
