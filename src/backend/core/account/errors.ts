import { HarnessError } from "../../../shared/errors";

/**
 * @description Error raised when the account record exists but cannot be read
 * @summary Fail closed: a corrupt or unreadable account record is never taken
 * for "no account". Answered with `503`.
 * @class AccountReadError
 * @extends HarnessError
 * @category Account
 */
export class AccountReadError extends HarnessError {
  constructor() {
    super("The account record cannot be read", "AccountReadError", 503);
  }
}

/**
 * @description Error raised when an address tried too many credentials
 * @summary Carries the seconds of `Retry-After` the route answers with `429`.
 * @class AccountAttemptLimitError
 * @extends HarnessError
 * @category Account
 */
export class AccountAttemptLimitError extends HarnessError {
  readonly retryAfter: number;

  constructor(retryAfter: number) {
    super("Too many sign-in attempts. Try again later.", "AccountAttemptLimitError", 429);
    this.retryAfter = Math.max(1, Math.ceil(retryAfter));
  }
}
