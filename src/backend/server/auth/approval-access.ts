import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  APPROVAL_TOKEN_HEADER,
  approvalAccessConfigured,
  resolveApprovalAccessConfig,
  verifyApprovalAccess,
  type ApprovalAccessGrant,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { withHarnessContext } from "../../core/context";
import { HarnessError } from "../../../shared/errors";

interface NonceRecord {
  actor: string;
  expiresAt: number;
}

/**
 * @description Server-issued short-lived single-use approval token
 * @interface ApprovalSession
 * @category Server
 */
export interface ApprovalSession {
  token: string;
  expiresAt: number;
  ttlMs: number;
  actor: string;
  header: string;
  singleUse: true;
}

/**
 * @description Human approval credential verification and nonce issuance
 * @summary Verifies approval decisions and creator apply/rollback requests
 * against a configured human credential or a server-issued single-use nonce.
 * Loopback alone is never treated as authentication, and the recorded actor is
 * derived from the verified credential or nonce rather than client input.
 * @class ApprovalAccessService
 * @category Server
 */
@service(APPROVAL_ACCESS_SERVICE_KEY)
export class ApprovalAccessService extends Service {
  private readonly nonces = new Map<string, NonceRecord>();
  private readonly maxNonces = 1024;
  private bootToken?: string;

  /**
   * @description Create the approval token of this process, when none is configured
   * @summary Held in memory only (never in the environment, which child
   * processes inherit). The caller shows it to the person who started the server.
   * @return {string | undefined} the token, or `undefined` when a credential is
   * configured.
   * @method
   */
  issueBootToken(): string | undefined {
    if (approvalAccessConfigured(resolveApprovalAccessConfig(process.env))) {
      return undefined;
    }
    this.bootToken ??= randomBytes(24).toString("base64url");
    return this.bootToken;
  }

  private config() {
    const config = resolveApprovalAccessConfig(process.env);
    return this.bootToken && !approvalAccessConfigured(config)
      ? { ...config, approvalToken: this.bootToken }
      : config;
  }

  /**
   * @description Verifies a human approval credential from request headers
   * @param {ApprovalAccessHeaders} [headers] The request headers.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {ApprovalAccessGrant} the verified actor and credential source.
   * @throws {HarnessError} with status 401 when the credential is missing or invalid.
   * @method
   */
  verify(
    headers?: ApprovalAccessHeaders,
    ...args: MaybeContextualArg<any>[]
  ): ApprovalAccessGrant {
    const { log } = this.logCtx(withHarnessContext(args), this.verify);
    const decision = this.decide(headers);
    if (!decision.allowed) {
      log.warn("Rejected an approval access attempt", {
        status: decision.status,
      });
      throw new HarnessError(
        decision.reason,
        "ApprovalUnauthorizedError",
        decision.status
      );
    }
    log.debug("Authorized a human approval credential", { via: decision.via });
    return decision;
  }

  /**
   * @description Issues a short-lived single-use approval token
   * @param {ApprovalAccessHeaders} [headers] Request headers carrying a static human credential.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {ApprovalSession} the issued token, expiry, and derived actor.
   * @throws {HarnessError} with status 401 when the credential is missing or invalid.
   * @method
   */
  issueSession(
    headers?: ApprovalAccessHeaders,
    ...args: MaybeContextualArg<any>[]
  ): ApprovalSession {
    const { log } = this.logCtx(withHarnessContext(args), this.issueSession);
    const config = this.config();
    const decision = verifyApprovalAccess(headers, { config });
    if (!decision.allowed) {
      log.warn("Rejected an approval session request", {
        status: decision.status,
      });
      throw new HarnessError(
        decision.reason,
        "ApprovalUnauthorizedError",
        decision.status
      );
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = Date.now() + config.nonceTtlMs;
    this.prune();
    while (this.nonces.size >= this.maxNonces) {
      const oldest = this.nonces.keys().next().value;
      if (oldest === undefined) break;
      this.nonces.delete(oldest);
    }
    this.nonces.set(token, { actor: decision.actor, expiresAt });
    log.info("Issued a single-use approval session token", {
      actor: decision.actor,
      expiresAt,
    });
    return {
      token,
      expiresAt,
      ttlMs: config.nonceTtlMs,
      actor: decision.actor,
      header: APPROVAL_TOKEN_HEADER,
      singleUse: true,
    };
  }

  /**
   * @description Clears all pending approval nonces
   * @return {void}
   * @method
   */
  clear(): void {
    this.nonces.clear();
  }

  private decide(headers?: ApprovalAccessHeaders) {
    const config = this.config();
    return verifyApprovalAccess(headers, {
      config,
      consumeNonce: (token) => this.consume(token),
    });
  }

  private consume(token: string): { actor: string } | undefined {
    const record = this.nonces.get(token);
    if (!record) return undefined;
    this.nonces.delete(token);
    if (record.expiresAt <= Date.now()) return undefined;
    return { actor: record.actor };
  }

  private prune(): void {
    const now = Date.now();
    for (const [token, record] of this.nonces) {
      if (record.expiresAt <= now) this.nonces.delete(token);
    }
  }
}
