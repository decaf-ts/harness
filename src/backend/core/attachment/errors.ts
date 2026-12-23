import { ForbiddenError } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";

export class AttachmentError extends HarnessError {
  constructor(
    msg: string | Error | unknown,
    name: string = "AttachmentError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

export class AttachmentValidationError extends AttachmentError {
  constructor(msg: string | Error | unknown) {
    super(msg, "AttachmentValidationError", 400);
  }
}

export class AttachmentTypeError extends AttachmentError {
  constructor(msg: string | Error | unknown) {
    super(msg, "AttachmentTypeError", 415);
  }
}

export class AttachmentTooLargeError extends AttachmentError {
  constructor(msg: string | Error | unknown) {
    super(msg, "AttachmentTooLargeError", 413);
  }
}

export class AttachmentForbiddenError extends ForbiddenError {
  constructor(
    msg: string | Error = "Attachment is not accessible to this owner"
  ) {
    super(msg);
  }
}

export class AttachmentNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}
