import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  APPROVAL_PIN_HEADER,
  APPROVAL_TOKEN_HEADER,
  approvalAccessConfigured,
  resolveApprovalAccessConfig,
  verifyApprovalAccess,
  type ApprovalAccessGrant,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { withHarnessContext } from "../../core/context";
import { HarnessError } from "../../../shared/errors";

/** Bind hosts and forwarded addresses that are this computer. */
const LOOPBACK = /^(localhost|::1|\[::1\]|(::ffff:)?127(\.\d{1,3}){3})$/i;

/** The part of the workspace settings that keeps the confirmation PIN. */
interface ApprovalPinStore {
  pinEnabled(): Promise<boolean>;
  checkPin(pin: string): Promise<void>;
}

/** What the page has to type to approve, or `null` when a click is enough. */
export type ApprovalSecret = "pin" | "token" | null;

function header(headers: ApprovalAccessHeaders | undefined, name: string): string {
  const value = headers?.[name];
  return (Array.isArray(value) ? value.join(",") : (value ?? "")).trim();
}

function forwardedFromElsewhere(headers?: ApprovalAccessHeaders): boolean {
  return header(headers, "x-forwarded-for")
    .split(",")
    .some((address) => !!address.trim() && !LOOPBACK.test(address.trim()));
}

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
 * @description Who may approve, and nonce issuance
 * @summary A configured human credential, or a single-use nonce made from one,
 * approves from anywhere. With no credential configured, a server bound to this
 * computer takes the decision as it is; any other bind refuses. When the user
 * set a confirmation PIN, that loopback decision (and one carried by the API
 * token, which the page sends by itself) also needs the PIN. The recorded actor
 * is never client input.
 * @class ApprovalAccessService
 * @category Server
 */
@service(APPROVAL_ACCESS_SERVICE_KEY)
export class ApprovalAccessService extends Service {
  private readonly nonces = new Map<string, NonceRecord>();
  private readonly maxNonces = 1024;
  private loopback = false;

  /**
   * @description Record the address the server listens on
   * @summary Closed until called: only a loopback bind lets a decision in without a credential.
   * @param {string} host - the bind host.
   * @return {void}
   * @method
   */
  bind(host: string): void {
    this.loopback = LOOPBACK.test(host);
  }

  /**
   * @description What the page has to ask after a refused decision
   * @return {Promise<ApprovalSecret>} `pin`, `token` or `null`.
   * @method
   */
  async secret(): Promise<ApprovalSecret> {
    const config = resolveApprovalAccessConfig(process.env);
    // The page has no way to send these by itself: it has to ask.
    if ((config.approvalToken || config.hostToken) && !config.authToken) {
      return "token";
    }
    if (await this.pinStore()?.pinEnabled()) return "pin";
    return approvalAccessConfigured(config) ? "token" : null;
  }

  /**
   * @description Verifies that a request may record a human decision
   * @param {ApprovalAccessHeaders} [headers] The request headers.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<ApprovalAccessGrant>} the verified actor and credential source.
   * @throws {HarnessError} with status 401 when the credential or PIN is missing or invalid.
   * @method
   */
  async verify(
    headers?: ApprovalAccessHeaders,
    ...args: MaybeContextualArg<any>[]
  ): Promise<ApprovalAccessGrant> {
    const { log } = this.logCtx(withHarnessContext(args), this.verify);
    const config = resolveApprovalAccessConfig(process.env);
    const decision = verifyApprovalAccess(headers, {
      config,
      consumeNonce: (token) => this.consume(token),
    });
    let grant: ApprovalAccessGrant;
    if (decision.allowed) {
      grant = decision;
    } else if (
      !approvalAccessConfigured(config) &&
      this.loopback &&
      !forwardedFromElsewhere(headers)
    ) {
      grant = { allowed: true, actor: config.actor, via: "loopback" };
    } else {
      log.warn("Rejected an approval access attempt", {
        status: decision.status,
      });
      throw new HarnessError(
        approvalAccessConfigured(config)
          ? decision.reason
          : "Approving from another computer requires a configured approval credential (HARNESS__APPROVAL__TOKEN, HARNESS__AUTH__TOKEN or HARNESS__HOST__DESKTOP_SECRET)",
        "ApprovalUnauthorizedError",
        decision.status
      );
    }
    await this.checkPin(grant, headers);
    log.debug("Authorized a human approval", { via: grant.via });
    return grant;
  }

  /** The PIN layer: an operator credential and a nonce made after it need none. */
  private async checkPin(
    grant: ApprovalAccessGrant,
    headers?: ApprovalAccessHeaders
  ): Promise<void> {
    if (grant.via !== "loopback" && grant.via !== "auth-token") return;
    const store = this.pinStore();
    if (!(await store?.pinEnabled())) return;
    const pin = header(headers, APPROVAL_PIN_HEADER);
    if (!pin) {
      throw new HarnessError(
        "Approving requires the confirmation PIN",
        "ApprovalPinRequiredError",
        401
      );
    }
    await store!.checkPin(pin);
  }

  /** The workspaces plugin, which can never be turned off, keeps the PIN. */
  private pinStore(): ApprovalPinStore | undefined {
    try {
      return Service.get<ApprovalPinStore & Service>("harness-workspace-settings");
    } catch {
      return undefined;
    }
  }

  /**
   * @description Issues a short-lived single-use approval token
   * @param {ApprovalAccessHeaders} [headers] Request headers carrying a static human credential.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<ApprovalSession>} the issued token, expiry, and derived actor.
   * @throws {HarnessError} with status 401 when the credential is missing or invalid.
   * @method
   */
  async issueSession(
    headers?: ApprovalAccessHeaders,
    ...args: MaybeContextualArg<any>[]
  ): Promise<ApprovalSession> {
    const { log } = this.logCtx(withHarnessContext(args), this.issueSession);
    const config = resolveApprovalAccessConfig(process.env);
    const decision = verifyApprovalAccess(headers, { config });
    if (!decision.allowed) {
      log.warn("Rejected an approval session request", {
        status: decision.status,
      });
      throw new HarnessError(
        approvalAccessConfigured(config)
          ? decision.reason
          : "Approving from another computer requires a configured approval credential (HARNESS__APPROVAL__TOKEN, HARNESS__AUTH__TOKEN or HARNESS__HOST__DESKTOP_SECRET)",
        "ApprovalUnauthorizedError",
        decision.status
      );
    }
    await this.checkPin(decision, headers);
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
