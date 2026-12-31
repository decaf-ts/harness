import { createHash, timingSafeEqual } from "node:crypto";
import { isSignedIn } from "./remote-visitor";

/**
 * @description Decaf service key for the server-side approval access verifier
 * @type {string}
 * @const APPROVAL_ACCESS_SERVICE_KEY
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const APPROVAL_ACCESS_SERVICE_KEY = "harness-approval-access";

/**
 * @description Header carrying a human approval credential or single-use token
 * @type {string}
 * @const APPROVAL_TOKEN_HEADER
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const APPROVAL_TOKEN_HEADER = "x-harness-approval-token";

/**
 * @description Header carrying the optional confirmation PIN the user set
 * @type {string}
 * @const APPROVAL_PIN_HEADER
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const APPROVAL_PIN_HEADER = "x-harness-approval-pin";

/**
 * @description Header carrying the desktop session secret
 * @type {string}
 * @const APPROVAL_DESKTOP_SECRET_HEADER
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const APPROVAL_DESKTOP_SECRET_HEADER = "x-harness-desktop-secret";

/**
 * @description Environment values relevant to human approval authentication
 * @interface ApprovalAccessEnvironment
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface ApprovalAccessEnvironment {
  readonly HARNESS__APPROVAL__TOKEN?: string;
  readonly HARNESS__APPROVAL__ACTOR?: string;
  readonly HARNESS__APPROVAL__NONCE_TTL_MS?: string;
  readonly HARNESS__AUTH__TOKEN?: string;
  readonly HARNESS__HOST__TOKEN?: string;
  readonly HARNESS__HOST__DESKTOP_SECRET?: string;
  readonly HARNESS__HOST__DESKTOP__SECRET?: string;
  readonly [key: string]: string | undefined;
}

/**
 * @description Resolved approval access configuration
 * @interface ApprovalAccessConfig
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface ApprovalAccessConfig {
  readonly approvalToken: string;
  readonly authToken: string;
  readonly hostToken: string;
  readonly desktopSecret: string;
  readonly actor: string;
  readonly nonceTtlMs: number;
}

/**
 * @description How a human approval credential was verified
 * @typedef ApprovalCredentialSource
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export type ApprovalCredentialSource =
  | "approval-token"
  | "auth-token"
  | "host-token"
  | "desktop-secret"
  | "nonce"
  | "loopback"
  | "device"
  | "session";

/**
 * @description Successful human approval access verification
 * @interface ApprovalAccessGrant
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface ApprovalAccessGrant {
  readonly allowed: true;
  readonly actor: string;
  readonly via: ApprovalCredentialSource;
}

/**
 * @description Refused human approval access verification
 * @interface ApprovalAccessDenied
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface ApprovalAccessDenied {
  readonly allowed: false;
  readonly status: 401;
  readonly reason: string;
}

/**
 * @description Outcome of verifying an approval request
 * @typedef ApprovalAccessDecision
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export type ApprovalAccessDecision = ApprovalAccessGrant | ApprovalAccessDenied;

/**
 * @description Request headers consumed by approval access verification
 * @typedef ApprovalAccessHeaders
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export type ApprovalAccessHeaders = Readonly<
  Record<string, string | string[] | undefined>
>;

/**
 * @description Actor identity carried by a server-issued single-use nonce
 * @interface ApprovalNonceGrant
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface ApprovalNonceGrant {
  readonly actor: string;
}

/**
 * @description Options for {@link verifyApprovalAccess}
 * @interface ApprovalAccessVerificationOptions
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface ApprovalAccessVerificationOptions {
  readonly environment?: ApprovalAccessEnvironment;
  readonly config?: ApprovalAccessConfig;
  readonly consumeNonce?: (token: string) => ApprovalNonceGrant | undefined;
}

const DEFAULT_ACTOR = "human";
const DEFAULT_NONCE_TTL_MS = 300_000;

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * @description Constant-time comparison of two credential strings
 * @param {string} provided The presented value.
 * @param {string} expected The configured value.
 * @return {boolean} true when both are non-empty and equal.
 * @function tokensMatch
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function tokensMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

function resolveNonceTtl(raw: unknown): number {
  const value = trimmed(raw);
  if (!value.length) return DEFAULT_NONCE_TTL_MS;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return DEFAULT_NONCE_TTL_MS;
  return Math.floor(numeric);
}

/**
 * @description Resolve approval credentials and actor from the environment
 * @param {ApprovalAccessEnvironment} [environment] Environment source, defaults to `process.env`.
 * @return {ApprovalAccessConfig} the resolved approval access configuration.
 * @function resolveApprovalAccessConfig
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function resolveApprovalAccessConfig(
  environment: ApprovalAccessEnvironment = process.env
): ApprovalAccessConfig {
  return {
    approvalToken: trimmed(environment.HARNESS__APPROVAL__TOKEN),
    authToken: trimmed(environment.HARNESS__AUTH__TOKEN),
    hostToken: trimmed(environment.HARNESS__HOST__TOKEN),
    desktopSecret:
      trimmed(environment.HARNESS__HOST__DESKTOP_SECRET) ||
      trimmed(environment.HARNESS__HOST__DESKTOP__SECRET),
    actor: trimmed(environment.HARNESS__APPROVAL__ACTOR) || DEFAULT_ACTOR,
    nonceTtlMs: resolveNonceTtl(environment.HARNESS__APPROVAL__NONCE_TTL_MS),
  };
}

/**
 * @description Whether any human approval credential is configured
 * @param {ApprovalAccessConfig} config The resolved configuration.
 * @return {boolean} true when at least one credential is configured.
 * @function approvalAccessConfigured
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function approvalAccessConfigured(
  config: ApprovalAccessConfig
): boolean {
  return Boolean(
    config.approvalToken ||
      config.authToken ||
      config.hostToken ||
      config.desktopSecret
  );
}

function headerValue(
  headers: ApprovalAccessHeaders | undefined,
  name: string
): string {
  if (!headers) return "";
  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(direct)) {
    const found = direct.find(
      (item) => typeof item === "string" && item.trim().length > 0
    );
    return trimmed(found);
  }
  if (typeof direct === "string") return direct.trim();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== name.toLowerCase()) continue;
    if (Array.isArray(value)) {
      const found = value.find(
        (item) => typeof item === "string" && item.trim().length > 0
      );
      return trimmed(found);
    }
    if (typeof value === "string") return value.trim();
  }
  return "";
}

function bearerToken(value: string): string {
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match ? match[1].trim() : "";
}

/**
 * @description Verify a human approval credential or single-use nonce
 * @summary Accepts a configured approval token, auth token, host token, or
 * desktop session secret in `x-harness-approval-token`, `Authorization: Bearer`,
 * or `x-harness-desktop-secret`, and falls back to a caller-supplied nonce
 * consumer. A loopback bind with no configured credential is denied: loopback
 * is not a human identity. The returned actor is derived from the verified
 * credential or nonce, never from the request body.
 * @param {ApprovalAccessHeaders} headers Request headers.
 * @param {ApprovalAccessVerificationOptions} [options] Config and nonce consumer overrides.
 * @return {ApprovalAccessDecision} the grant or refusal.
 * @function verifyApprovalAccess
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function verifyApprovalAccess(
  headers: ApprovalAccessHeaders | undefined,
  options: ApprovalAccessVerificationOptions = {}
): ApprovalAccessDecision {
  const config =
    options.config ?? resolveApprovalAccessConfig(options.environment);
  const approvalHeader = headerValue(headers, APPROVAL_TOKEN_HEADER);
  const authorization = headerValue(headers, "authorization");
  const bearer = bearerToken(authorization);
  const desktopHeader = headerValue(headers, APPROVAL_DESKTOP_SECRET_HEADER);

  if (
    config.desktopSecret &&
    tokensMatch(desktopHeader, config.desktopSecret)
  ) {
    return { allowed: true, actor: config.actor, via: "desktop-secret" };
  }

  // A session of the account is a human approval credential while no other
  // credential is the only way in: with the auth token set (the page no longer
  // holds it), or with neither an approval token nor a desktop secret set.
  if (
    isSignedIn({ headers: (headers ?? {}) as object }) &&
    (config.authToken || (!config.approvalToken && !config.desktopSecret))
  ) {
    return { allowed: true, actor: config.actor, via: "session" };
  }

  const staticSource = (
    candidate: string
  ): ApprovalCredentialSource | undefined => {
    if (config.approvalToken && tokensMatch(candidate, config.approvalToken)) {
      return "approval-token";
    }
    if (config.authToken && tokensMatch(candidate, config.authToken)) {
      return "auth-token";
    }
    if (config.hostToken && tokensMatch(candidate, config.hostToken)) {
      return "host-token";
    }
    return undefined;
  };

  if (approvalHeader) {
    const via = staticSource(approvalHeader);
    if (via) {
      return { allowed: true, actor: config.actor, via };
    }
    const nonceGrant = options.consumeNonce?.(approvalHeader);
    if (nonceGrant) {
      return { allowed: true, actor: nonceGrant.actor, via: "nonce" };
    }
  } else if (bearer) {
    const via = staticSource(bearer);
    if (via) {
      return { allowed: true, actor: config.actor, via };
    }
    const nonceGrant = options.consumeNonce?.(bearer);
    if (nonceGrant) {
      return { allowed: true, actor: nonceGrant.actor, via: "nonce" };
    }
  }

  if (!approvalAccessConfigured(config)) {
    return {
      allowed: false,
      status: 401,
      reason:
        "Human approval requires a configured approval credential (HARNESS__APPROVAL__TOKEN, HARNESS__AUTH__TOKEN, or HARNESS__HOST__DESKTOP_SECRET); loopback alone is not authentication",
    };
  }
  return {
    allowed: false,
    status: 401,
    reason: "A valid human approval credential is required",
  };
}
