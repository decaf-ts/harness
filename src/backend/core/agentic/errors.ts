import { HarnessError } from "../../../shared/errors";

/**
 * @description Machine-readable reason an agentic run failed.
 * @summary Mapped to an HTTP status by {@link AgenticRunError} so the REST
 * controller returns `400`, `404`, `429`, `409`, or `500` respectively.
 * @typedef {('INVALID_REQUEST'|'NOT_FOUND'|'BUDGET_EXCEEDED'|'CANCELLED'|'CHILD_FAILED')} AgenticRunErrorCode
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export type AgenticRunErrorCode =
  | "INVALID_REQUEST"
  | "NOT_FOUND"
  | "BUDGET_EXCEEDED"
  | "CANCELLED"
  | "CHILD_FAILED"
  | "BUSY";

const STATUS_BY_CODE: Record<AgenticRunErrorCode, number> = {
  INVALID_REQUEST: 400,
  NOT_FOUND: 404,
  BUDGET_EXCEEDED: 429,
  CANCELLED: 409,
  CHILD_FAILED: 500,
  BUSY: 409,
};

/**
 * @description Base error for every agentic-run failure.
 * @summary Carries the {@link AgenticRunErrorCode} and the HTTP status mapped
 * from it, so the controller can surface a structured Nest error.
 * @class AgenticRunError
 * @extends HarnessError
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export class AgenticRunError extends HarnessError {
  /** Stable reason code for the failure. */
  readonly agenticCode: AgenticRunErrorCode;

  /**
   * @param {string|Error|unknown} msg - human-readable failure detail.
   * @param {AgenticRunErrorCode} code - stable reason code for the failure.
   */
  constructor(msg: string | Error | unknown, code: AgenticRunErrorCode) {
    super(msg, `AgenticRunError.${code}`, STATUS_BY_CODE[code]);
    this.agenticCode = code;
  }
}

/**
 * @description Raised when a run id or requested child agent cannot be found.
 * @class AgenticRunNotFoundError
 * @extends AgenticRunError
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export class AgenticRunNotFoundError extends AgenticRunError {
  /**
   * @param {string|Error|unknown} msg - human-readable failure detail.
   */
  constructor(msg: string | Error | unknown) {
    super(msg, "NOT_FOUND");
  }
}

/**
 * @description Raised when a run exhausts its configured token budget.
 * @class AgenticBudgetExceededError
 * @extends AgenticRunError
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export class AgenticBudgetExceededError extends AgenticRunError {
  /**
   * @param {string|Error|unknown} msg - human-readable failure detail.
   */
  constructor(msg: string | Error | unknown) {
    super(msg, "BUDGET_EXCEEDED");
  }
}

/**
 * @description Raised when a run is aborted through the cancel control surface.
 * @class AgenticCancelledError
 * @extends AgenticRunError
 * @category Agentic
 * @memberOf module:harness/core/agentic
 */
export class AgenticCancelledError extends AgenticRunError {
  /**
   * @param {string|Error|unknown} [msg="The agentic run was cancelled"] -
   * human-readable cancellation detail.
   */
  constructor(msg: string | Error | unknown = "The agentic run was cancelled") {
    super(msg, "CANCELLED");
  }
}
