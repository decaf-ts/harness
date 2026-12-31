import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  APPROVAL_PIN_HEADER,
  APPROVAL_TOKEN_HEADER,
  approvalAccessConfigured,
  isSignedIn,
  resolveApprovalAccessConfig,
  verifyApprovalAccess,
  remoteVisitorIsLimited,
  remoteVisitorOf,
  type ApprovalAccessGrant,
  type ApprovalAccessHeaders,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { withHarnessContext } from "../../core/context";
import { HarnessError } from "../../../shared/errors";

/** Bind hosts and forwarded addresses that are this computer. */
const LOOPBACK = /^(localhost|::1|\[::1\]|(::ffff:)?127(\.\d{1,3}){3})$/i;

/** The part of the workspace settings that keeps the confirmation PIN. */
interface ApprovalPinStore {
  pinEnabled(): Promise<boolean>;
  checkPin(pin: string): Promise<void>;
  pinState(): Promise<{ length: number }>;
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
   * @param {ApprovalAccessHeaders} [headers] the request headers, to know whether a device asks.
   * @return {Promise<ApprovalSecret>} `pin`, `token` or `null`.
   * @method
   */
  async secret(headers?: ApprovalAccessHeaders): Promise<ApprovalSecret> {
    const config = resolveApprovalAccessConfig(process.env);
    const visitor = remoteVisitorOf({ headers: headers as Record<string | symbol, unknown> });
    if (remoteVisitorIsLimited(visitor)) {
      if (approvalAccessConfigured(config)) return "token";
      if (await this.pinStore()?.pinEnabled()) return "pin";
      return null;
    }
    // The page has no way to send these by itself: it has to ask.
    const session = this.sessionApproves(headers, config);
    if ((config.approvalToken || config.hostToken) && !config.authToken && !session) {
      return "token";
    }
    if (await this.pinStore()?.pinEnabled()) return "pin";
    return approvalAccessConfigured(config) ? "token" : null;
  }

  /**
   * @description Digits of the saved PIN, for the box that asks it
   * @return {Promise<number>} `0` when it is not known.
   * @method
   */
  async pinLength(): Promise<number> {
    return (await this.pinStore()?.pinState())?.length ?? 0;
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
    const visitor = remoteVisitorOf({ headers: headers as Record<string | symbol, unknown> });
    if (remoteVisitorIsLimited(visitor)) return this.verifyDevice(visitor!, headers, log);
    const grant = this.grant(headers, log, (token) => this.consume(token));
    await this.checkPin(grant, headers);
    log.debug("Authorized a human approval", { via: grant.via });
    return grant;
  }

  /**
   * @description Verify a request only when the operator set a credential or the PIN is on
   * @summary For an act that is free with none configured, on any address, such as starting an
   * agent: {@link verify} would refuse it there.
   * @param {ApprovalAccessHeaders} [headers] The request headers.
   * @param {...MaybeContextualArg<any>} args Trailing decaf contextual arguments.
   * @return {Promise<void>} resolves when the act may go on.
   * @throws {HarnessError} with status 401 when the credential or PIN is missing or invalid.
   * @method
   */
  async verifyWhenConfigured(
    headers?: ApprovalAccessHeaders,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    if (await this.secret(headers)) await this.verify(headers, ...args);
  }

  /**
   * The decision of an admitted device: the operator credential when one is
   * configured (it must be sent), else the confirmation PIN when it is on, else
   * accepted as it is. The recorded actor is the name the owner gave the device.
   */
  private async verifyDevice(
    visitor: RemoteVisitor,
    headers: ApprovalAccessHeaders | undefined,
    log: { debug(message: string, meta?: object): unknown; warn(message: string, meta?: object): unknown }
  ): Promise<ApprovalAccessGrant> {
    const config = resolveApprovalAccessConfig(process.env);
    const decision = verifyApprovalAccess(headers, {
      config,
      consumeNonce: (token) => this.consume(token),
    });
    if (decision.allowed) {
      log.debug("Authorized a human approval from a device", { via: "device" });
      return { allowed: true, actor: visitor.label, via: "device" };
    }
    if (approvalAccessConfigured(config)) {
      log.warn("Rejected an approval access attempt from a device", { status: decision.status });
      throw new HarnessError(
        decision.reason,
        "ApprovalUnauthorizedError",
        decision.status
      );
    }
    const store = this.pinStore();
    if (await store?.pinEnabled()) {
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
    log.debug("Authorized a human approval from a device", { via: "device" });
    return { allowed: true, actor: visitor.label, via: "device" };
  }

  /**
   * A configured credential or nonce; with none configured, the decision of this computer as it
   * is, whatever stale token the page still sends. The one place that says whether a request counts
   * as this computer: one of the remote entry by the access of its device, whatever the proxy in
   * front of the entry wrote on it; any other by the address it was forwarded for.
   */
  private grant(
    headers: ApprovalAccessHeaders | undefined,
    log: { warn(message: string, meta?: object): unknown },
    consumeNonce?: (token: string) => { actor: string } | undefined
  ): ApprovalAccessGrant {
    const config = resolveApprovalAccessConfig(process.env);
    const decision = verifyApprovalAccess(headers, { config, consumeNonce });
    if (decision.allowed) return decision;
    const configured = approvalAccessConfigured(config);
    const visitor = remoteVisitorOf({ headers });
    const local = visitor
      ? !remoteVisitorIsLimited(visitor)
      : !forwardedFromElsewhere(headers);
    if (!configured && this.loopback && local) {
      return { allowed: true, actor: config.actor, via: "loopback" };
    }
    log.warn("Rejected an approval access attempt", { status: decision.status });
    throw new HarnessError(
      configured
        ? decision.reason
        : "Approving from another computer requires a configured approval credential (HARNESS__APPROVAL__TOKEN, HARNESS__AUTH__TOKEN or HARNESS__HOST__DESKTOP_SECRET)",
      "ApprovalUnauthorizedError",
      decision.status
    );
  }

  /** The PIN layer: an operator credential and a nonce made after it need none. */
  private async checkPin(
    grant: ApprovalAccessGrant,
    headers?: ApprovalAccessHeaders
  ): Promise<void> {
    if (
      grant.via !== "loopback" &&
      grant.via !== "auth-token" &&
      grant.via !== "session"
    ) {
      return;
    }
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
   * Whether a marked session approves under door 4: when the auth token is
   * configured, or when neither an approval token nor a desktop secret is set.
   */
  private sessionApproves(
    headers: ApprovalAccessHeaders | undefined,
    config: ReturnType<typeof resolveApprovalAccessConfig>
  ): boolean {
    if (!isSignedIn({ headers: (headers ?? {}) as object })) return false;
    return Boolean(config.authToken || (!config.approvalToken && !config.desktopSecret));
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
    // No nonce consumer: a nonce never makes another one.
    const decision = this.grant(headers, log);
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

/**
 * @description Whether a request comes from a limited remote device
 * @summary The one reader of the admitted visitor of the headers for the
 * routes that stay on the computer.
 * @param {ApprovalAccessHeaders} [headers] - headers of the request.
 * @return {boolean} true when the request carries a limited admitted visitor.
 * @function requestIsLimitedDevice
 * @category Server
 */
export function requestIsLimitedDevice(
  headers?: ApprovalAccessHeaders
): boolean {
  const visitor = remoteVisitorOf({
    headers: (headers ?? {}) as Record<string | symbol, unknown>,
  });
  return remoteVisitorIsLimited(visitor);
}

/**
 * @description The check of the person behind a request that starts an agent
 * @summary Handed by the routes to the service that starts the agent;
 * `PermissionPresetService.approveAgentStart` decides whether it is asked.
 * @param {ApprovalAccessHeaders} [headers] - headers of the request.
 * @return {function(): Promise<void>} the check, which throws `401` when it fails.
 * @function personCheck
 * @category Server
 */
export function personCheck(
  headers?: ApprovalAccessHeaders
): () => Promise<void> {
  return () =>
    Service.get<ApprovalAccessService>(
      APPROVAL_ACCESS_SERVICE_KEY
    ).verifyWhenConfigured(headers ?? {});
}
