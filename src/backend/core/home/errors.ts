import { HarnessError } from "../../../shared/errors";
import type { HarnessHomeReason } from "../../../shared/home";

/**
 * @description Reason codes carried by {@link HarnessHomeError}
 * @summary Stable codes the home owner and `/harness-home` use to map a
 * refused choice to a status and a screen text.
 * @typedef {string} HarnessHomeErrorReason
 * @category Home
 */
export type HarnessHomeErrorReason = HarnessHomeReason;

const STATUS: Record<HarnessHomeErrorReason, number> = {
  HARNESS_HOME_EMPTY: 400,
  HARNESS_HOME_RELATIVE: 400,
  HARNESS_HOME_NOT_EMPTY: 400,
  HARNESS_HOME_INSIDE_WORKSPACE: 400,
  HARNESS_HOME_NESTED: 400,
  HARNESS_HOME_FORBIDDEN: 400,
  HARNESS_HOME_NOT_ALLOWED: 400,
  HARNESS_HOME_ENV_READ_ONLY: 400,
  HARNESS_HOME_COPY_FAILED: 500,
  HARNESS_HOME_RECORD_INVALID: 500,
  HARNESS_HOME_FOLDER_MISSING: 500,
  HARNESS_HOME_IN_USE: 409,
  HARNESS_HOME_LOCK_TIMEOUT: 503,
};

/**
 * @description Error raised by the global folder owner
 * @summary Carries the machine-readable {@link HarnessHomeErrorReason} and maps
 * it to the HTTP status of the route.
 * @class HarnessHomeError
 * @category Home
 */
export class HarnessHomeError extends HarnessError {
  readonly reason: HarnessHomeErrorReason;

  constructor(reason: HarnessHomeErrorReason, msg: string) {
    super(msg, "HarnessHomeError", STATUS[reason]);
    this.reason = reason;
  }
}
