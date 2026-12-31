import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Service } from "@decaf-ts/core";
import {
  isRemoteEntryRequest,
  remoteVisitorOf,
  tokensMatch,
  withSignedIn,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  AccountService,
  AccountState,
  TrackedConnection,
} from "../../core/account/AccountService";
import { ACCOUNT_SERVICE_KEY } from "../../core/account/AccountService";
import { formatSessionCookie, isSecureRequest, readSessionToken } from "./cookies";

/**
 * @description Settings the account gate and the auth routes read
 * @interface AccountDoorConfig
 * @category Server
 */
export interface AccountDoorConfig {
  /** Bind host the server listens on; a loopback bind admits without a credential while no account exists. */
  readonly host: string;
  /** Configured bearer token (`HARNESS__AUTH__TOKEN`); empty means loopback only. */
  readonly token: string;
}

let doorConfig: AccountDoorConfig = { host: "127.0.0.1", token: "" };

/**
 * @description Tell the account gate the bind host and bearer token of this server
 * @param {AccountDoorConfig} config - the booted server settings.
 * @return {void}
 * @function configureAccountDoor
 * @category Server
 */
export function configureAccountDoor(config: AccountDoorConfig): void {
  doorConfig = {
    host: (config.host ?? "").trim(),
    token: (config.token ?? "").trim(),
  };
}

/**
 * @description The settings the account gate and auth routes use now
 * @return {AccountDoorConfig} bind host and bearer token.
 * @function accountDoorConfig
 * @category Server
 */
export function accountDoorConfig(): AccountDoorConfig {
  return doorConfig;
}

const LOOPBACK_HOST =
  /^(localhost|::1|\[::1\]|(::ffff:)?127(\.\d{1,3}){3})$/i;

/**
 * @description Whether a bind host is this computer
 * @param {string} host - bind host.
 * @return {boolean} true for a loopback host name.
 * @function isLoopbackBind
 * @category Server
 */
export function isLoopbackBind(host: string): boolean {
  return LOOPBACK_HOST.test((host ?? "").trim().toLowerCase());
}

/**
 * @description The account owner service, when the server booted it
 * @return {AccountService | undefined} the `harness-account` service.
 * @function accountService
 * @category Server
 */
export function accountService(): AccountService | undefined {
  try {
    const service = Service.get<AccountService>(ACCOUNT_SERVICE_KEY);
    return service && typeof service.exists === "function" ? service : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description Whether a readable account exists, from the cached read
 * @summary Guards ask it before accepting "it is on this computer" as enough.
 * @return {boolean} true only for a readable account row.
 * @function accountExists
 * @category Server
 */
export function accountExists(): boolean {
  return accountService()?.exists() === true;
}

/**
 * @description Bearer token presented by a request, if any
 * @param {IncomingMessage} request - the request.
 * @return {string | undefined} the token.
 * @function bearerTokenOf
 * @category Server
 */
export function bearerTokenOf(request: IncomingMessage): string | undefined {
  const header = request.headers?.authorization;
  if (typeof header !== "string") return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : undefined;
}

/**
 * @description Whether a request carries the configured bearer token
 * @param {IncomingMessage} request - the request.
 * @return {boolean} true when a token is configured and matches.
 * @function hasBearerToken
 * @category Server
 */
export function hasBearerToken(request: IncomingMessage): boolean {
  const expected = doorConfig.token;
  const provided = bearerTokenOf(request);
  return expected.length > 0 && provided !== undefined && tokensMatch(provided, expected);
}

/**
 * @description Peer address of a request, for attempt limits and logs
 * @summary Uses the first `x-forwarded-for` entry when a proxy wrote one, so a
 * forwarded request counts as the computer it was forwarded for; else the socket
 * address.
 * @param {IncomingMessage} request - the request.
 * @return {string | undefined} the peer address.
 * @function peerAddressOf
 * @category Server
 */
export function peerAddressOf(request: IncomingMessage): string | undefined {
  const raw = request.headers?.["x-forwarded-for"];
  const header = Array.isArray(raw) ? raw.join(",") : raw;
  if (typeof header === "string" && header.trim().length > 0) {
    const first = header.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.socket?.remoteAddress;
}

/**
 * @description Whether the request was forwarded for another computer
 * @param {IncomingMessage} request - the request.
 * @return {boolean} true when a forwarded address is not loopback.
 * @function forwardedFromAnotherComputer
 * @category Server
 */
export function forwardedFromAnotherComputer(request: IncomingMessage): boolean {
  const raw = request.headers?.["x-forwarded-for"];
  const header = Array.isArray(raw) ? raw.join(",") : raw;
  if (typeof header !== "string") return false;
  return header
    .split(",")
    .map((entry) => entry.trim())
    .some((entry) => entry.length > 0 && !LOOPBACK_HOST.test(entry));
}

/**
 * @description What the account gate resolved for one request
 * @interface RequestAccountResolution
 * @category Server
 */
export interface RequestAccountResolution {
  readonly state: "none" | "account" | "error";
  /** Session row key of a valid session cookie; the gate marks the request with it. */
  readonly signedIn?: string;
  /** `Set-Cookie` value when the session was renewed (sent again at most once a day). */
  readonly renewCookie?: string;
}

function stateKind(state: AccountState): "none" | "account" | "error" {
  return state.kind === "account" ? "account" : state.kind === "error" ? "error" : "none";
}

/**
 * @description Resolve the account session of a request
 * @summary Reads the account state (cached, refreshed at most once a second)
 * and, when an account exists, the session cookie. Never resolves a session for
 * a request forwarded by the remote entry: its device admission is its own
 * sign-in and a cookie of another computer must not mark it.
 * @param {IncomingMessage} request - the request (or an upgrade).
 * @return {Promise<RequestAccountResolution>} state, session key and renewal cookie.
 * @function resolveRequestAccount
 * @category Server
 */
export async function resolveRequestAccount(
  request: IncomingMessage
): Promise<RequestAccountResolution> {
  const accounts = accountService();
  if (!accounts) return { state: "none" };
  const state = await accounts.state();
  const kind = stateKind(state);
  if (isRemoteEntryRequest(request) || remoteVisitorOf(request)) return { state: kind };
  if (state.kind !== "account") return { state: kind };
  const token = readSessionToken(request.headers, state.account.cookieKey);
  if (!token) return { state: kind };
  const check = await accounts.checkSession(token);
  if (!check.valid || !check.sessionKey) return { state: kind };
  return {
    state: kind,
    signedIn: check.sessionKey,
    ...(check.renew
      ? {
          renewCookie: formatSessionCookie(
            state.account.cookieKey,
            token,
            check.renew.maxAge,
            isSecureRequest(request)
          ),
        }
      : {}),
  };
}

function canonicalPath(rawUrl: string | undefined): string {
  const path = (rawUrl ?? "").split("?", 1)[0].toLowerCase();
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

/**
 * @description Whether the request opens a server-sent response or the updates stream
 * @param {IncomingMessage} request - the request.
 * @return {boolean} true when the response should be watched by the account sweep.
 * @function isStreamingRequest
 * @category Server
 */
export function isStreamingRequest(request: IncomingMessage): boolean {
  const accept = String(request.headers?.accept ?? "").toLowerCase();
  if (accept.includes("text/event-stream")) return true;
  const path = canonicalPath(request.url);
  return (
    path === "/updates" ||
    path === "/events/stream" ||
    path === "/sse" ||
    path.startsWith("/sse/") ||
    path.endsWith("/stream")
  );
}

function serviceUnavailable(response: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 503,
    message,
    error: "Service Unavailable",
  });
  response.statusCode = 503;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  response.end(body);
}

/**
 * @description The one account check before every other check of a request
 * @summary Reads the session cookie, asks the account owner whether the session
 * is valid and marks the request headers with the session key (`withSignedIn`).
 * With a record that exists and cannot be read it answers `503` to a caller
 * that has neither the configured bearer token nor an admitted remote device.
 * Streams are watched so the account sweep can close them when the session ends.
 * @param {string} configuredToken - `HARNESS__AUTH__TOKEN` of the booted server.
 * @return {function} the connect-style middleware.
 * @function createAccountGate
 * @category Server
 */
export function createAccountGate(
  configuredToken: string
): (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void {
  const token = (configuredToken ?? "").trim();
  return (req, res, next) => {
    const accounts = accountService();
    if (!accounts) {
      next();
      return;
    }
    void (async () => {
      const resolution = await resolveRequestAccount(req);
      if (resolution.state === "error") {
        const visitor = remoteVisitorOf(req);
        const bearer = bearerTokenOf(req);
        const bearerOk =
          token.length > 0 && bearer !== undefined && tokensMatch(bearer, token);
        if (!visitor && !bearerOk) {
          serviceUnavailable(res, "The account record cannot be read");
          return;
        }
      }
      if (resolution.signedIn) {
        withSignedIn(req.headers as object, resolution.signedIn);
        if (resolution.renewCookie) {
          const existing = res.getHeader?.("Set-Cookie");
          const cookie = resolution.renewCookie;
          res.setHeader(
            "Set-Cookie",
            Array.isArray(existing)
              ? [...existing.map(String), cookie]
              : existing
                ? [String(existing), cookie]
                : cookie
          );
        }
      }
      if (isStreamingRequest(req)) {
        const visitor = remoteVisitorOf(req);
        const bearer = bearerTokenOf(req);
        const tracked: TrackedConnection = {
          ...(resolution.signedIn ? { sessionKey: resolution.signedIn } : {}),
          ...(visitor ? { visitor: true } : {}),
          tokenAdmitted:
            token.length > 0 && bearer !== undefined && tokensMatch(bearer, token),
          close: () => {
            try {
              res.end();
            } catch {
              // already ended
            }
            try {
              (res as unknown as { destroy?: () => void }).destroy?.();
            } catch {
              // already gone
            }
          },
        };
        const untrack = accounts.watch(tracked);
        res.once("close", untrack);
        res.once("finish", untrack);
      }
      next();
    })().catch((error: unknown) => next(error));
  };
}
