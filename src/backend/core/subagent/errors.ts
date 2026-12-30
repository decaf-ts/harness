import { HarnessError } from "../../../shared/errors";
import type { SubagentErrorCode } from "./types";

/**
 * @description HTTP status mapped to each subagent failure code
 * @summary A busy child (`CHILD_BUSY`) resolves to 409 alongside a duplicate
 * provider, so continuation callers can retry once the in-flight turn settles.
 */
const STATUS_BY_CODE: Record<SubagentErrorCode, number> = {
  INVALID_REQUEST: 400,
  INVALID_DEPTH: 400,
  NO_PROVIDER: 404,
  DUPLICATE_PROVIDER: 409,
  UNSUPPORTED_CAPABILITY: 400,
  /** A continuation hit a child that already has a turn in progress. */
  CHILD_BUSY: 409,
  CHILD_FAILED: 500,
};

/**
 * @description Durable failure raised by the subagent service
 * @summary Extends {@link HarnessError} with the machine-routable
 * {@link SubagentErrorCode}; the HTTP status is derived from that code (for
 * example `CHILD_BUSY` -> 409).
 * @class SubagentError
 * @extends HarnessError
 * @category Subagent
 */
export class SubagentError extends HarnessError {
  /** The machine-routable failure class carried by this error. */
  readonly subagentCode: SubagentErrorCode;

  /**
   * @param {string | Error | unknown} msg - message or original failure.
   * @param {SubagentErrorCode} code - the failure class to report.
   */
  constructor(msg: string | Error | unknown, code: SubagentErrorCode) {
    super(msg, `SubagentError.${code}`, STATUS_BY_CODE[code]);
    this.subagentCode = code;
  }
}
