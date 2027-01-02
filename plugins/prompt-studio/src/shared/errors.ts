import { InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/** Base error of Prompt Studio. */
export class PromptStudioError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "PromptStudioError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/** Raised when a Prompt Studio request is malformed (400). */
export class PromptStudioValidationError extends PromptStudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PromptStudioValidationError", 400);
  }
}

/** Raised when a Prompt Studio record does not exist (404). */
export class PromptStudioNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/** Raised when a Prompt Studio conflict stops the operation (409). */
export class PromptStudioConflictError extends PromptStudioError {
  constructor(msg: string | Error | unknown, name = "PromptStudioConflictError") {
    super(msg, name, 409);
  }
}

/** Raised when a Prompt Studio request carries a value over its limit (413). */
export class PromptStudioTooLargeError extends PromptStudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PromptStudioTooLargeError", 413);
  }
}

/** Raised when a Prompt Studio request has an invalid value or unsupported parameter (422). */
export class PromptStudioUnprocessableError extends PromptStudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PromptStudioUnprocessableError", 422);
  }
}

/** Raised when an optional exporter of Prompt Studio is not available (501). */
export class PromptStudioUnavailableError extends PromptStudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PromptStudioUnavailableError", 501);
  }
}
