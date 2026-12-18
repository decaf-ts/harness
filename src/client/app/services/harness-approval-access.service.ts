import { Injectable, computed, inject, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  hasHarnessApprovalCredential,
  type HarnessApprovalCredential,
  type HarnessApprovalCredentialKind,
} from "./harness-api.client";
import {
  asError,
  isApprovalCredentialExpired,
  isApprovalUnauthorized,
} from "../utils/errors";

/**
 * @description Lifecycle state of the human approval credential held by the client
 * @typedef HarnessApprovalAuthState
 * @category Client
 */
export type HarnessApprovalAuthState =
  | "required"
  | "configured"
  | "verifying"
  | "error";

/**
 * @description Shared Angular service holding the human approval credential
 * @summary Tracks configured and manually entered approval credentials and
 * verifies static credentials through `HarnessApiClient.approvalSession()`.
 * Components request `actionCredential()` per mutating request so single-use
 * nonces are consumed at most once, and call `invalidate()` on 401/403.
 * @class HarnessApprovalAccessService
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class HarnessApprovalAccessService {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessApprovalAccess");

  /** Kind of credential being entered (`approval-token`, `desktop-secret`, or `nonce`). */
  readonly kind = signal<HarnessApprovalCredentialKind>("approval-token");
  /** Current raw credential input value. */
  readonly value = signal("");
  /** Explicitly entered credential override; cleared after a nonce is consumed. */
  readonly manualCredential = signal<HarnessApprovalCredential | null>(null);
  /** Current authentication state (`required`, `configured`, `verifying`, or `error`). */
  readonly state = signal<HarnessApprovalAuthState>(
    hasHarnessApprovalCredential() ? "configured" : "required",
  );
  /** Last credential error translation key and optional detail. */
  readonly error = signal<{ key: string; detail?: string } | null>(null);
  /** True when a verified or explicit credential is ready for approval actions. */
  readonly ready = computed(() => this.state() === "configured");
  /** True when a human credential must be entered before approval actions. */
  readonly requiresAuthentication = computed(() => !this.ready());

  /**
   * @description Sets the credential kind selected in the UI
   * @param {HarnessApprovalCredentialKind} kind The credential kind to select.
   * @return {void}
   */
  setKind(kind: HarnessApprovalCredentialKind): void {
    this.kind.set(kind);
  }

  /**
   * @description Updates the credential kind from a select change event
   * @param {Event} event The select change event.
   * @return {void}
   */
  setKindFromEvent(event: Event): void {
    const value = (event.target as HTMLSelectElement | null)?.value;
    if (
      value === "approval-token" ||
      value === "desktop-secret" ||
      value === "nonce"
    ) {
      this.kind.set(value);
    }
  }

  /**
   * @description Sets the raw credential input value
   * @param {string} value The credential value to store.
   * @return {void}
   */
  setValue(value: string): void {
    this.value.set(value);
  }

  /**
   * @description Updates the raw credential input value from an input event
   * @param {Event} event The input event.
   * @return {void}
   */
  setValueFromEvent(event: Event): void {
    const value = (event.target as HTMLInputElement | null)?.value ?? "";
    this.value.set(value);
  }

  /**
   * @description Returns the explicit manual credential to send on the next mutating request
   * @return {HarnessApprovalCredential | undefined} the stored manual credential, when present.
   */
  actionCredential(): HarnessApprovalCredential | undefined {
    return this.manualCredential() ?? undefined;
  }

  /**
   * @description Validates and stores the entered credential
   * @summary Static approval tokens and desktop secrets are verified through
   * `approvalSession()` before being stored; a one-time nonce is stored
   * directly for the next mutating request.
   * @return {Promise<boolean>} true when the credential is ready for approval actions.
   */
  async submitCredential(): Promise<boolean> {
    const secret = this.value().trim();
    if (!secret) return false;
    const kind = this.kind();
    const credential: HarnessApprovalCredential =
      kind === "nonce"
        ? { nonce: secret }
        : kind === "desktop-secret"
          ? { desktopSecret: secret }
          : { approvalToken: secret };
    this.error.set(null);
    if (kind === "nonce") {
      this.manualCredential.set(credential);
      this.value.set("");
      this.state.set("configured");
      return true;
    }
    this.state.set("verifying");
    try {
      await this.api.approvalSession(credential);
      this.manualCredential.set(credential);
      this.value.set("");
      this.state.set("configured");
      return true;
    } catch (error) {
      this.log.warn(
        `Approval credential verification failed: ${asError(error).message}`,
      );
      this.fail(error);
      return false;
    }
  }

  /**
   * @description Clears or invalidates the current approval credential
   * @summary With an error, records an authentication failure and resets the
   * credential; without an error, resets to the configured global credential
   * when available or to `required`.
   * @param {unknown} [error] The rejection that invalidated the credential.
   * @return {void}
   */
  invalidate(error?: unknown): void {
    if (error !== undefined) {
      this.fail(error);
      return;
    }
    this.manualCredential.set(null);
    this.value.set("");
    this.state.set("required");
    this.error.set(null);
  }

  /**
   * @description Consumes a one-time nonce credential after a successful mutating request
   * @return {void}
   */
  consume(): void {
    if (this.manualCredential()?.nonce) {
      this.manualCredential.set(null);
      this.error.set(null);
      this.state.set(
        hasHarnessApprovalCredential() ? "configured" : "required",
      );
    }
  }

  private fail(error: unknown): void {
    this.manualCredential.set(null);
    this.value.set("");
    this.state.set("error");
    const expired = isApprovalCredentialExpired(error);
    const unauthorized = isApprovalUnauthorized(error);
    this.error.set({
      key: expired
        ? "harness.approvals.auth.errors.expired"
        : unauthorized
          ? "harness.approvals.auth.errors.unauthorized"
          : "harness.approvals.auth.errors.verify",
      detail: asError(error).message,
    });
  }
}
