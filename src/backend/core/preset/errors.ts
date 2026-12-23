import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";

/**
 * @description Base error for core preset failures
 * @summary Extends the harness {@link HarnessError} hierarchy so a preset
 * failure carries a stable name and HTTP-style code instead of a raw `Error`.
 * @class PresetError
 * @category Preset
 */
export class PresetError extends HarnessError {
  constructor(
    msg: string | Error | unknown,
    name: string = "PresetError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Error (400) raised when a preset definition is invalid
 * @class PresetValidationError
 * @category Preset
 */
export class PresetValidationError extends PresetError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PresetValidationError", 400);
  }
}

/**
 * @description Error (409) raised when a preset id is registered twice
 * @class PresetConflictError
 * @category Preset
 */
export class PresetConflictError extends PresetError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PresetConflictError", 409);
  }
}

/**
 * @description Error (404) raised when a preset id is unknown
 * @class PresetNotFoundError
 * @category Preset
 */
export class PresetNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Error (409) raised when a caller omits the preset and none is configured
 * @class PresetNoDefaultError
 * @category Preset
 */
export class PresetNoDefaultError extends PresetError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PresetNoDefaultError", 409);
  }
}
