/**
 * @module harness-core/ui/services/approval
 * @description The one flow of a refused wide action: ask for the PIN or the configured credential, then repeat it.
 * @summary A screen reports its `401` with `request()`; the service reads what the person must type and holds the
 * question. The PIN goes with one call; the configured credential stays for the page. Every screen uses the same
 * service and `DcfHarnessApprovalQuestionComponent`.
 */
import { Injectable, signal } from "@angular/core";
import type {
  HarnessApprovalAccess,
  HarnessApprovalHeaders,
  HarnessApprovalPrompt,
} from "../approval/approval.types";

/** HTTP status of a refused request, from an HTTP error or a harness error. */
function statusOf(error: unknown): number | undefined {
  const candidate = error as { status?: unknown; code?: unknown } | null;
  const value = typeof candidate?.status === "number" ? candidate.status : candidate?.code;
  return typeof value === "number" ? value : undefined;
}

/**
 * @description Shared approval question flow
 * @summary Keeps the open question and the pending retry; the screens draw
 * `DcfHarnessApprovalQuestionComponent` and send the headers it returns.
 * @class DcfHarnessApprovalService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessApprovalService {
  /** The open question, when a wide action was refused with `401`. */
  readonly prompt = signal<HarnessApprovalPrompt | null>(null);
  private retry: (() => void) | undefined;
  private pin = "";
  private readonly token = signal("");

  /**
   * @description Ask for the human credential after a refusal
   * @param {unknown} error - the refusal; only a `401` is asked about.
   * @param {() => Promise<HarnessApprovalAccess>} access - reads what the person must type.
   * @param {() => void} retry - repeats the refused action once a credential is given.
   * @return {Promise<boolean>} true when the question is shown.
   * @method
   */
  async request(
    error: unknown,
    access: () => Promise<HarnessApprovalAccess>,
    retry: () => void
  ): Promise<boolean> {
    if (statusOf(error) !== 401) return false;
    const info = await access().catch(() => null);
    if (!info?.secret) return false;
    this.retry = retry;
    this.prompt.set({ secret: info.secret, pinLength: info.pinLength ?? 0 });
    return true;
  }

  /** Headers for the next request: the PIN once, the configured credential for the page. */
  headers(): HarnessApprovalHeaders {
    const pin = this.pin;
    this.pin = "";
    const token = this.token();
    return { ...(pin ? { pin } : {}), ...(token ? { token } : {}) };
  }

  /** Whether a credential is already held for the page. */
  hasCredential(): boolean {
    return !!this.token() || !!this.pin;
  }

  /** Answers the open question with what was typed and repeats the refused action. */
  submit(typed: string): void {
    const value = typed.trim();
    const prompt = this.prompt();
    if (!value || !prompt) return;
    if (prompt.secret === "pin") this.pin = value;
    else this.token.set(value);
    this.prompt.set(null);
    const retry = this.retry;
    this.retry = undefined;
    retry?.();
  }

  /** Closes the question without repeating the action. */
  cancel(): void {
    this.prompt.set(null);
    this.retry = undefined;
    this.pin = "";
  }

  /** Forgets the question and any credential for the page. */
  clear(): void {
    this.cancel();
    this.token.set("");
  }
}
