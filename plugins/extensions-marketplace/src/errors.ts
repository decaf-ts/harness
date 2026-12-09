import { InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for extensions marketplace failures
 * @summary Extends the decaf `InternalError` hierarchy with a stable name and
 * HTTP-style code.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="MarketplaceError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class MarketplaceError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { MarketplaceError } from "@decaf-ts/harness-extensions-marketplace";
 *
 * throw new MarketplaceError("catalog is unavailable", "MarketplaceCatalogError", 500);
 * ```
 */
export class MarketplaceError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "MarketplaceError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a curated catalog entry cannot be found
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to `404`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class MarketplaceNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class MarketplaceNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}
