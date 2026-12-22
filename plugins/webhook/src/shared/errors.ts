/**
 * @module harness-webhook/shared/errors
 * @description Error hierarchy of the webhook plugin.
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a stable name and HTTP status code.
 */
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Base error of the webhook plugin
 * @class WebhookError
 * @extends InternalError
 * @category Plugins
 */
export class WebhookError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "WebhookError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised (400) for invalid webhook settings or rule input
 * @class WebhookValidationError
 * @extends WebhookError
 * @category Plugins
 */
export class WebhookValidationError extends WebhookError {
  constructor(msg: string | Error | unknown) {
    super(msg, "WebhookValidationError", 400);
  }
}

/**
 * @description Raised (403) when a webhook settings route is called from a non-local caller
 * @class WebhookForbiddenError
 * @extends WebhookError
 * @category Plugins
 */
export class WebhookForbiddenError extends WebhookError {
  constructor(msg: string | Error | unknown) {
    super(msg, "WebhookForbiddenError", 403);
  }
}
