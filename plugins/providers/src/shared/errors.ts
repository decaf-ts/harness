import { InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for providers plugin failures
 * @summary Extends the decaf `InternalError` hierarchy with a stable name and
 * HTTP-style code so `for-nest` can map it to a response.
 * @class ProvidersError
 * @extends InternalError
 * @category Providers
 */
export class ProvidersError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "ProvidersError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a provider request or descriptor is invalid
 * @summary Carries status code `400`; thrown before any persistence write.
 * @class ProviderValidationError
 * @extends ProvidersError
 * @category Providers
 */
export class ProviderValidationError extends ProvidersError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ProviderValidationError", 400);
  }
}

/**
 * @description Raised when a provider id is unknown
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to `404`.
 * @class ProviderNotFoundError
 * @extends NotFoundError
 * @category Providers
 */
export class ProviderNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Raised when a provider id already exists
 * @summary Carries status code `409`; used when adding a duplicate provider.
 * @class ProviderConflictError
 * @extends ProvidersError
 * @category Providers
 */
export class ProviderConflictError extends ProvidersError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ProviderConflictError", 409);
  }
}

/**
 * @description Raised when a connection test is refused by the egress policy
 * @summary Carries status code `403`; the message names the cause but never a
 * secret value.
 * @class ProviderEgressError
 * @extends ProvidersError
 * @category Providers
 */
export class ProviderEgressError extends ProvidersError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ProviderEgressError", 403);
  }
}
