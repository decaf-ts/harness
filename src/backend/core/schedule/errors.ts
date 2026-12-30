import { HarnessError } from "../../../shared/errors";
import type { ScheduleErrorCode } from "./types";

const STATUS_BY_CODE: Record<ScheduleErrorCode, number> = {
  SCHEDULE_INVALID_ARGUMENT: 400,
  SCHEDULE_INVALID_TIMING: 400,
  SCHEDULE_INVALID_TIME_ZONE: 400,
  SCHEDULE_INVALID_TARGET: 400,
  SCHEDULE_NOT_FOUND: 404,
  SCHEDULE_TARGET_WIDER: 403,
  SCHEDULE_TARGET_ARCHIVED: 409,
  SCHEDULE_STALE_REVISION: 409,
  SCHEDULE_DELIVERY_FAILED: 502,
  SCHEDULE_NOT_READY: 503,
};

/**
 * Typed schedule failure. Extends {@link HarnessError} so the decaf error
 * hierarchy and HTTP status mapping are preserved; the machine-routable class
 * is exposed as `reason` because the inherited numeric `code` is the status.
 */
export class ScheduleError extends HarnessError {
  readonly reason: ScheduleErrorCode;

  constructor(message: string, reason: ScheduleErrorCode) {
    super(message, `ScheduleError.${reason}`, STATUS_BY_CODE[reason]);
    this.reason = reason;
  }
}
