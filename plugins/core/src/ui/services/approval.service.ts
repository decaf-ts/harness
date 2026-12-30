/**
 * @module harness-core/ui/services/approval
 * @description The one flow of a refused wide action: ask for the PIN or the configured credential, then repeat it.
 * @summary Each screen takes its own owner with `owner()`; the question, its pending retry and any credential typed
 * belong to that owner and die with it. The PIN goes with one call; the configured credential stays for the screen.
 * Every screen uses the same service and `DcfHarnessApprovalQuestionComponent`.
 */
import { Injectable, signal, type Signal } from "@angular/core";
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
 * @description Approval flow owned by one screen
 * @summary The open question, its retry and the credential typed for this screen only; `release()` closes the
 * question and drops the retry and the credential when the screen is destroyed.
 * @interface HarnessApprovalOwner
 * @category Harness UI
 */
export interface HarnessApprovalOwner {
  /** The open question of this screen, when a wide action was refused with `401`. */
  readonly prompt: Signal<HarnessApprovalPrompt | null>;
  /**
   * Ask for the human credential after a refusal; only a `401` is asked about.
   * @param {unknown} error - the refusal.
   * @param {() => Promise<HarnessApprovalAccess>} access - reads what the person must type.
   * @param {() => void} retry - repeats the refused action once a credential is given.
   * @return {Promise<boolean>} true when the question is shown.
   */
  request(
    error: unknown,
    access: () => Promise<HarnessApprovalAccess>,
    retry: () => void
  ): Promise<boolean>;
  /** Headers for the next request of this screen: the PIN once, the configured credential for the screen. */
  headers(): HarnessApprovalHeaders;
  /** Whether a credential is already held for this screen. */
  hasCredential(): boolean;
  /** Answers the open question with what was typed and repeats the refused action. */
  submit(typed: string): void;
  /** Closes the question without repeating the action. */
  cancel(): void;
  /** Closes the question and forgets its retry and any credential; the owner stays closed. */
  release(): void;
}

/**
 * @description Shared approval question flow
 * @summary Creates one owner per screen; the screens draw `DcfHarnessApprovalQuestionComponent` with their own
 * `prompt` signal and send the headers `headers()` returns.
 * @class DcfHarnessApprovalService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessApprovalService {
  /**
   * @description Create the approval flow of one screen
   * @return {HarnessApprovalOwner} the owner; its question, retry and credential are seen by this screen only.
   * @method
   */
  owner(): HarnessApprovalOwner {
    const prompt = signal<HarnessApprovalPrompt | null>(null);
    const token = signal("");
    let retry: (() => void) | undefined;
    let pin = "";
    let released = false;

    return {
      prompt: prompt.asReadonly(),
      async request(
        error: unknown,
        access: () => Promise<HarnessApprovalAccess>,
        retryAction: () => void
      ): Promise<boolean> {
        if (released || statusOf(error) !== 401) return false;
        const info = await access().catch(() => null);
        if (released || !info?.secret) return false;
        retry = retryAction;
        prompt.set({ secret: info.secret, pinLength: info.pinLength ?? 0 });
        return true;
      },
      headers(): HarnessApprovalHeaders {
        const value = pin;
        pin = "";
        const current = token();
        return { ...(value ? { pin: value } : {}), ...(current ? { token: current } : {}) };
      },
      hasCredential(): boolean {
        return !!token() || !!pin;
      },
      submit(typed: string): void {
        const value = typed.trim();
        const open = prompt();
        if (released || !value || !open) return;
        if (open.secret === "pin") pin = value;
        else token.set(value);
        prompt.set(null);
        const action = retry;
        retry = undefined;
        action?.();
      },
      cancel(): void {
        prompt.set(null);
        retry = undefined;
        pin = "";
      },
      release(): void {
        released = true;
        prompt.set(null);
        retry = undefined;
        pin = "";
        token.set("");
      },
    };
  }
}
