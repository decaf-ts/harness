import "reflect-metadata";
import { createHash, timingSafeEqual } from "node:crypto";
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { HarnessError } from "../../../shared/errors";
import { env } from "../../core/config";
import {
  isSignedIn,
  remoteVisitorOf,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { accountExists } from "./account-gate";

/**
 * @description The request facts a remote-method authorization decision reads
 * @interface RemoteMethodRequest
 * @category Server
 */
export interface RemoteMethodRequest {
  readonly authorization?: string;
  readonly remoteAddress?: string;
  /** The admitted remote visitor, when the request came through the remote entry. */
  readonly visitor?: RemoteVisitor;
  /** Whether the account gate marked the request with a valid session. */
  readonly signedIn?: boolean;
  /** Whether a readable account exists (defaults to false for a pure decision). */
  readonly accountExists?: boolean;
}

/**
 * @description The outcome of a remote-method authorization decision
 * @interface RemoteMethodAccess
 * @category Server
 */
export interface RemoteMethodAccess {
  readonly allowed: boolean;
  readonly reason?: string;
  readonly status?: number;
}

/**
 * @description Whether a socket address is loopback
 * @summary Accepts IPv4 `127.0.0.0/8`, IPv6 `::1`, and the IPv4-mapped
 * `::ffff:127.0.0.1` form. An absent address is not loopback so callers fail
 * closed.
 * @param {string} [address] - the socket remote address.
 * @return {boolean} true when the address is loopback.
 * @function isLoopbackAddress
 * @category Server
 */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized === "::ffff:127.0.0.1" ||
    normalized.startsWith("127.")
  );
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * @description Constant-time comparison for bearer tokens
 * @param {string} provided - the presented token.
 * @param {string} expected - the configured token.
 * @return {boolean} true when the tokens match.
 * @function tokensMatch
 * @category Server
 */
export function tokensMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

/**
 * @description Extract a bearer token from an Authorization header value
 * @param {string} [authorization] - the raw header value.
 * @return {string | undefined} the token if the header is a bearer credential.
 * @function bearerToken
 * @category Server
 */
export function bearerToken(authorization?: string): string | undefined {
  if (typeof authorization !== "string") return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match ? match[1].trim() : undefined;
}

/**
 * @description Decide whether a remote method call is authorized
 * @summary Method-level access parity for the decaf HTTP surface. When
 * `HARNESS__AUTH__TOKEN` is configured it is required on every session remote
 * method, exactly like the stream guard. When no token is configured only a
 * loopback caller is trusted, so a non-loopback deployment fails closed instead
 * of exposing unauthenticated session mutation. The decision is pure so it can
 * be unit-tested without a Nest application.
 * @param {RemoteMethodRequest} request - the caller facts.
 * @param {string} configuredToken - the configured bearer token (may be empty).
 * @return {RemoteMethodAccess} the decision and, on refusal, its reason.
 * @function decideRemoteMethodAccess
 * @category Server
 */
export function decideRemoteMethodAccess(
  request: RemoteMethodRequest,
  configuredToken: string
): RemoteMethodAccess {
  // An admitted device is signed in; its Host and Origin were judged by the entry.
  if (request.visitor) return { allowed: true };
  // A session cookie of the account, resolved by the account gate.
  if (request.signedIn) return { allowed: true };
  const token = (configuredToken ?? "").trim();
  if (token.length > 0) {
    if (tokensMatch(bearerToken(request.authorization) ?? "", token)) {
      return { allowed: true };
    }
    return {
      allowed: false,
      status: 401,
      reason: "A valid bearer token is required for harness remote methods",
    };
  }
  if (isLoopbackAddress(request.remoteAddress) && request.accountExists !== true) {
    return { allowed: true };
  }
  return {
    allowed: false,
    status: 401,
    reason: request.accountExists
      ? "A signed-in session or HARNESS__AUTH__TOKEN is required for harness remote methods"
      : "Remote harness methods require HARNESS__AUTH__TOKEN when the caller is not loopback",
  };
}

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

/**
 * @description Method-level auth guard for the session remote surface
 * @summary Applies {@link decideRemoteMethodAccess} to every request routed to
 * the guarded controller. The configured token comes from
 * `HARNESS__AUTH__TOKEN`, matching the live-event-stream guard; a refusal is a
 * decaf `HarnessError` with status 401, so the harness exception filter owns the
 * response envelope.
 * @class RemoteMethodGuard
 * @category Server
 */
@Injectable()
export class RemoteMethodGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers?: Record<string, string | string[] | undefined>;
      socket?: { remoteAddress?: string };
    }>();
    const visitor = remoteVisitorOf(request);
    const decision = decideRemoteMethodAccess(
      {
        authorization: headerValue(request?.headers?.authorization),
        remoteAddress: request?.socket?.remoteAddress,
        ...(visitor ? { visitor } : {}),
        signedIn: isSignedIn(request),
        accountExists: accountExists(),
      },
      env.harness.auth?.token ?? ""
    );
    if (!decision.allowed) {
      throw new HarnessError(
        decision.reason ?? "Remote method access denied",
        "UnauthorizedError",
        decision.status ?? 401
      );
    }
    return true;
  }
}
