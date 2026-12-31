import type { IncomingMessage } from "node:http";

/** Prefix of the account session cookie; the suffix is the account's cookie key. */
export const SESSION_COOKIE_PREFIX = "harness_session_";

/**
 * @description Name of the session cookie of an account
 * @param {string} cookieKey - key stored on the account row.
 * @return {string} `harness_session_<cookieKey>`.
 * @function sessionCookieName
 * @category Server
 */
export function sessionCookieName(cookieKey: string): string {
  return `${SESSION_COOKIE_PREFIX}${cookieKey}`;
}

function parseCookies(header: string | string[] | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const raw = Array.isArray(header) ? header.join("; ") : (header ?? "");
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf("=");
    if (index <= 0) continue;
    const name = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!name || out.has(name)) continue;
    out.set(name, value);
  }
  return out;
}

/**
 * @description Read the session token sent for one account cookie key
 * @param {IncomingMessage["headers"]} headers - request headers.
 * @param {string} cookieKey - key stored on the account row.
 * @return {string | undefined} the raw token, when the cookie is present.
 * @function readSessionToken
 * @category Server
 */
export function readSessionToken(
  headers: IncomingMessage["headers"] | undefined,
  cookieKey: string
): string | undefined {
  const value = parseCookies(headers?.cookie).get(sessionCookieName(cookieKey));
  return value && value.length > 0 ? value : undefined;
}

/**
 * @description Read the account cookie key of any session cookie sent
 * @param {IncomingMessage["headers"]} headers - request headers.
 * @return {{ name: string; key: string; token: string } | undefined} the first
 * session cookie of the request, whatever key it carries.
 * @function readAnySessionCookie
 * @category Server
 */
export function readAnySessionCookie(
  headers: IncomingMessage["headers"] | undefined
): { name: string; key: string; token: string } | undefined {
  for (const [name, token] of parseCookies(headers?.cookie)) {
    if (!name.startsWith(SESSION_COOKIE_PREFIX)) continue;
    const key = name.slice(SESSION_COOKIE_PREFIX.length);
    if (!key || !token) continue;
    return { name, key, token };
  }
  return undefined;
}

/**
 * @description Whether a request arrived over HTTPS
 * @summary True when the socket is encrypted or a proxy forwarded `https`.
 * @param {IncomingMessage} request - the request.
 * @return {boolean} true when the cookie needs the `Secure` attribute.
 * @function isSecureRequest
 * @category Server
 */
export function isSecureRequest(request: IncomingMessage): boolean {
  const socket = request.socket as { encrypted?: boolean } | undefined;
  if (socket?.encrypted === true) return true;
  const raw = request.headers?.["x-forwarded-proto"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const first = (value ?? "").split(",", 1)[0].trim().toLowerCase();
  return first === "https";
}

/**
 * @description Build the `Set-Cookie` header of a session
 * @param {string} cookieKey - key stored on the account row.
 * @param {string} token - raw session token (32 random bytes, base64url).
 * @param {number} maxAge - seconds the browser keeps the cookie.
 * @param {boolean} secure - add `Secure` (request came over HTTPS).
 * @return {string} the header value.
 * @function formatSessionCookie
 * @category Server
 */
export function formatSessionCookie(
  cookieKey: string,
  token: string,
  maxAge: number,
  secure: boolean
): string {
  return `${sessionCookieName(cookieKey)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.max(
    0,
    Math.floor(maxAge)
  )}${secure ? "; Secure" : ""}`;
}

/**
 * @description Build the `Set-Cookie` header that clears a session cookie
 * @param {string} cookieKey - key of the cookie name to clear.
 * @param {boolean} secure - add `Secure` (request came over HTTPS).
 * @return {string} the header value.
 * @function clearSessionCookie
 * @category Server
 */
export function clearSessionCookie(cookieKey: string, secure: boolean): string {
  return `${sessionCookieName(cookieKey)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${
    secure ? "; Secure" : ""
  }`;
}
