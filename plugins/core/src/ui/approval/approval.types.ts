/**
 * @module harness-core/ui/approval/types
 * @description What an approval may ask for and what a request carries to the server.
 */

/** What a wide action asks the person to type. */
export type HarnessApprovalSecret = "pin" | "token";

/** The question a screen shows after a `401` that asks for a human credential. */
export interface HarnessApprovalPrompt {
  /** `pin` is typed for one call; `token` is the configured credential, kept for the page. */
  readonly secret: HarnessApprovalSecret;
  /** Digits of the PIN; `0` when unknown. */
  readonly pinLength: number;
}

/** Headers a request carries after a typed credential: the PIN once, the token for the page. */
export interface HarnessApprovalHeaders {
  readonly pin?: string;
  readonly token?: string;
}

/** What `GET /approvals/access` answers. */
export interface HarnessApprovalAccess {
  readonly secret: HarnessApprovalSecret | null;
  readonly pinLength?: number;
}
