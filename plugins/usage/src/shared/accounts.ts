/**
 * @module harness-usage/shared/accounts
 * @description What is left at a provider, as `GET /usage/accounts` answers it.
 */

/**
 * @description What came of asking about an account
 * @summary `unsupported` is a provider whose host has no reader, and nothing is sent to it.
 * `unreadable` is an answer without a number the reader needs. No message of a provider is ever passed.
 * @typeDef AccountStatus
 * @memberOf module:harness-usage/shared/accounts
 */
export type AccountStatus =
  | "ok"
  | "unsupported"
  | "unauthorized"
  | "rate-limited"
  | "timeout"
  | "blocked"
  | "unreadable"
  | "unavailable";

/**
 * @description How close an account is to its end
 * @typeDef AccountAlert
 * @memberOf module:harness-usage/shared/accounts
 */
export type AccountAlert = "normal" | "warning" | "critical";

/**
 * @description The money or credit left at a provider
 * @interface UsageBalance
 * @memberOf module:harness-usage/shared/accounts
 */
export interface UsageBalance {
  /** What can still be spent. */
  remaining: number;
  total?: number;
  used?: number;
  granted?: number;
  toppedUp?: number;
  currency: string;
}

/**
 * @description One quota that renews, for example the one of 5 hours
 * @interface UsageWindow
 * @memberOf module:harness-usage/shared/accounts
 */
export interface UsageWindow {
  /** `5h`, `week`, or the name the provider gives it. */
  kind: string;
  /** Name of the model, for a window of one model. */
  model?: string;
  usedPercent: number;
  remainingPercent: number;
  /** ISO date of the renewal; `null` when the provider does not say. */
  resetsAt: string | null;
}

/**
 * @description One account and what is left in it
 * @summary After a failure that follows a good answer, `status` names the failure while the numbers and
 * `fetchedAt` stay those of the good answer, with `stale: true`.
 * @interface UsageAccount
 * @memberOf module:harness-usage/shared/accounts
 */
export interface UsageAccount {
  id: string;
  label: string;
  /** `key` is a registered provider; `cli` is reserved for the programs installed on the computer. */
  kind: "key" | "cli";
  status: AccountStatus;
  reason?: string;
  plan?: string;
  balance?: UsageBalance;
  windows?: UsageWindow[];
  alert: AccountAlert;
  /** When the numbers were received, in milliseconds since the epoch. */
  fetchedAt?: number;
  stale: boolean;
}
