import { HarnessError } from "../../../shared/errors";

export type HostErrorReason =
  | "HOST_UNAUTHORIZED"
  | "HOST_FORBIDDEN"
  | "HOST_BAD_REQUEST"
  | "HOST_NOT_FOUND"
  | "HOST_METHOD_NOT_ALLOWED"
  | "HOST_UNAVAILABLE"
  | "HOST_OPEN_FAILED"
  | "HOST_CONFLICT";

const STATUS: Record<HostErrorReason, number> = {
  HOST_UNAUTHORIZED: 401,
  HOST_FORBIDDEN: 403,
  HOST_BAD_REQUEST: 400,
  HOST_NOT_FOUND: 404,
  HOST_METHOD_NOT_ALLOWED: 405,
  HOST_UNAVAILABLE: 503,
  HOST_OPEN_FAILED: 502,
  HOST_CONFLICT: 409,
};

export class HostError extends HarnessError {
  readonly reason: HostErrorReason;

  constructor(reason: HostErrorReason, message: string) {
    super(message, "HostError", STATUS[reason]);
    this.reason = reason;
  }
}

export function isHostError(error: unknown): error is HostError {
  return error instanceof HostError;
}
