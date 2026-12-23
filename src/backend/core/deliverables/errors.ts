import { HarnessError } from "../../../shared/errors";

/**
 * Machine-routable reasons a deliverable operation can fail.
 *
 * @typedef DeliverableErrorCode
 * @category Deliverables
 */
export type DeliverableErrorCode =
  | "DELIVERABLE_INVALID_ARGUMENT"
  | "DELIVERABLE_OUTSIDE_WORKSPACE"
  | "DELIVERABLE_NOT_FOUND"
  | "DELIVERABLE_MISSING_REFERENCE"
  | "DELIVERABLE_NOT_READY";

const STATUS_BY_CODE: Record<DeliverableErrorCode, number> = {
  DELIVERABLE_INVALID_ARGUMENT: 400,
  DELIVERABLE_OUTSIDE_WORKSPACE: 403,
  DELIVERABLE_NOT_FOUND: 404,
  DELIVERABLE_MISSING_REFERENCE: 404,
  DELIVERABLE_NOT_READY: 503,
};

/**
 * @description Base failure for the deliverables surface
 * @summary Extends {@link HarnessError} so the decaf error hierarchy and HTTP
 * status mapping are preserved. The machine-routable reason is exposed as
 * `reason` because the inherited numeric `code` is the HTTP status.
 * @class DeliverableError
 * @category Deliverables
 */
export class DeliverableError extends HarnessError {
  readonly reason: DeliverableErrorCode;

  constructor(message: string, reason: DeliverableErrorCode) {
    super(message, `DeliverableError.${reason}`, STATUS_BY_CODE[reason]);
    this.reason = reason;
  }
}

/**
 * @description Raised when a referenced file cannot be resolved
 * @summary Thrown by `present` when the delivered path does not exist or is not
 * a regular file, and by `requirePresent` when a recorded deliverable's file has
 * disappeared. Callers get a structured, catchable error instead of a silent
 * no-op or a raw filesystem error.
 * @class DeliverableMissingReferenceError
 * @extends DeliverableError
 * @category Deliverables
 * @example
 * ```typescript
 * try {
 *   await deliverables.present({ path: "reports/missing.pdf" }, { sessionId });
 * } catch (error) {
 *   if (error instanceof DeliverableMissingReferenceError) {
 *     // referenced file is missing
 *   }
 * }
 * ```
 */
export class DeliverableMissingReferenceError extends DeliverableError {
  readonly path?: string;

  constructor(message: string, path?: string) {
    super(message, "DELIVERABLE_MISSING_REFERENCE");
    this.path = path;
  }
}
