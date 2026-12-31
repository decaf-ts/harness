import "reflect-metadata";
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { isSignedIn } from "@decaf-ts/harness-plugin-sdk/shared";
import {
  bearerToken,
  isLoopbackAddress,
  tokensMatch,
} from "../auth/remote-method.guard";
import { accountExists } from "../auth/account-gate";
import { resolveHostConfig, type HostConfig } from "./config";
import { HostError } from "./errors";

export const HOST_DESKTOP_SECRET_HEADER = "x-harness-desktop-secret";

export interface HostAccessRequest {
  readonly authorization?: string;
  readonly desktopSecret?: string;
  readonly remoteAddress?: string;
  /** Whether the account gate marked the request with a valid session. */
  readonly signedIn?: boolean;
  /** Whether a readable account exists (defaults to false for a pure decision). */
  readonly accountExists?: boolean;
}

export interface HostAccessDecision {
  readonly allowed: boolean;
  readonly status?: number;
  readonly reason?: string;
}

export function decideHostAccess(
  request: HostAccessRequest,
  config: Pick<HostConfig, "mode" | "token" | "desktopSecret">
): HostAccessDecision {
  // A session cookie of the account opens the host API once one exists.
  if (request.signedIn) return { allowed: true };
  const desktopSecret = config.desktopSecret.trim();
  if (desktopSecret.length > 0) {
    if (tokensMatch(request.desktopSecret ?? "", desktopSecret)) {
      return { allowed: true };
    }
    const configuredToken = config.token.trim();
    if (
      configuredToken.length > 0 &&
      tokensMatch(bearerToken(request.authorization) ?? "", configuredToken)
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      status: 401,
      reason:
        "A valid desktop session secret is required for the harness host surface",
    };
  }
  const token = config.token.trim();
  if (token.length > 0) {
    if (tokensMatch(bearerToken(request.authorization) ?? "", token)) {
      return { allowed: true };
    }
    return {
      allowed: false,
      status: 401,
      reason: "A valid bearer token is required for the harness host surface",
    };
  }
  if (isLoopbackAddress(request.remoteAddress) && request.accountExists !== true) {
    return { allowed: true };
  }
  return {
    allowed: false,
    status: 401,
    reason: request.accountExists
      ? "A signed-in session or HARNESS__HOST__TOKEN is required for the harness host surface"
      : "Remote harness host access requires HARNESS__HOST__TOKEN or HARNESS__AUTH__TOKEN when the caller is not loopback",
  };
}

function headerValue(
  value: string | string[] | undefined
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

/**
 * @description Guard of the `/host` API of the computer
 * @summary Reads the session mark of the account gate, the bearer token, the
 * desktop secret and, when no account exists, the loopback peer.
 * @class HostAccessGuard
 * @category Server
 */
@Injectable()
export class HostAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers?: Record<string, string | string[] | undefined>;
      socket?: { remoteAddress?: string };
    }>();
    const headers = request?.headers;
    const decision = decideHostAccess(
      {
        authorization: headerValue(headers?.authorization),
        desktopSecret: headerValue(headers?.[HOST_DESKTOP_SECRET_HEADER]),
        remoteAddress: request?.socket?.remoteAddress,
        signedIn: isSignedIn(request),
        accountExists: accountExists(),
      },
      resolveHostConfig()
    );
    if (!decision.allowed) {
      throw new HostError(
        "HOST_UNAUTHORIZED",
        decision.reason ?? "Harness host access denied"
      );
    }
    return true;
  }
}

/**
 * @description Guard of the static shell served under `/host/shell`
 * @summary The static page has to load so the account can be signed in; it
 * keeps its own Host/Origin, token and desktop-secret rules and is not changed
 * by the account.
 * @class HostShellAccessGuard
 * @category Server
 */
@Injectable()
export class HostShellAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers?: Record<string, string | string[] | undefined>;
      socket?: { remoteAddress?: string };
    }>();
    const headers = request?.headers;
    const decision = decideHostAccess(
      {
        authorization: headerValue(headers?.authorization),
        desktopSecret: headerValue(headers?.[HOST_DESKTOP_SECRET_HEADER]),
        remoteAddress: request?.socket?.remoteAddress,
      },
      resolveHostConfig()
    );
    if (!decision.allowed) {
      throw new HostError(
        "HOST_UNAUTHORIZED",
        decision.reason ?? "Harness host access denied"
      );
    }
    return true;
  }
}
