/**
 * @module harness-providers/shared/accounts
 * @description How another plugin asks a provider about its account, without receiving the key.
 */

/**
 * @description What came of asking a provider about its account
 * @summary `unsupported` is for the caller: this plugin never gives it. `blocked` is an address or
 * path that was refused, `unreadable` an answer that is too large, is not JSON or repeats the key,
 * and `unavailable` any other failure.
 * @typeDef AccountStatus
 * @memberOf module:harness-providers/shared/accounts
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
 * @description One registered provider that is on, as another plugin sees it
 * @interface ProviderAccount
 * @memberOf module:harness-providers/shared/accounts
 */
export interface ProviderAccount {
  /** Id of the provider, the one `queryAccount` takes. */
  id: string;
  /** Name the user gave it. */
  label: string;
  /** Host of its address in lower case, with the port when it is not the one of the scheme. */
  host: string;
}

/**
 * @description The request to make for an account: always a `GET` to the origin of the provider
 * @interface AccountQuery
 * @memberOf module:harness-providers/shared/accounts
 */
export interface AccountQuery {
  /** Absolute path in the origin of the registered address; it starts with one `/`. */
  path: string;
  /** Form of the `Authorization` header: `Bearer <key>`, the default, or the key alone. */
  auth?: "bearer" | "raw";
  /** Ask again even when there is a recent answer. A wait the provider asked for still holds. */
  refresh?: boolean;
}

/**
 * @description What a provider answered about its account
 * @summary After a failure that follows a good answer, `status` names the failure while `body` and
 * `fetchedAt` stay those of the good answer, with `stale: true`. It never carries the key, a header
 * or a message of the provider.
 * @interface AccountAnswer
 * @memberOf module:harness-providers/shared/accounts
 */
export interface AccountAnswer {
  /** Result of the last request. */
  status: AccountStatus;
  /** The JSON of the last good answer; absent when there is none. */
  body?: unknown;
  /** When `body` was received, in milliseconds since the epoch. */
  fetchedAt?: number;
  /** Whether `body` is older than the failure in `status`. */
  stale: boolean;
}
