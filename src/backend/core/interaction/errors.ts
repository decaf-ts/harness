import { HarnessError } from "../../../shared/errors";

export class InteractionError extends HarnessError {
  constructor(
    message: string | Error | unknown,
    name: string = "InteractionError",
    code: number = 500
  ) {
    super(message, name, code);
  }
}

export class InteractionValidationError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "InteractionValidationError", 400);
  }
}

export class InteractionNotFoundError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "InteractionNotFoundError", 404);
  }
}

export class InteractionConflictError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "InteractionConflictError", 409);
  }
}

export class InteractionCancelledError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "InteractionCancelledError", 409);
  }
}

export class ApprovalUnavailableError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "ApprovalUnavailableError", 503);
  }
}

export class QuestionUnavailableError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "QuestionUnavailableError", 503);
  }
}

export class PermissionPresetError extends InteractionError {
  constructor(message: string | Error | unknown, code: number = 400) {
    super(message, "PermissionPresetError", code);
  }
}
