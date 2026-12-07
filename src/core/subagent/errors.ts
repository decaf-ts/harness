import { HarnessError } from "../errors";
import type { SubagentErrorCode } from "./types";

const STATUS_BY_CODE: Record<SubagentErrorCode, number> = {
  INVALID_REQUEST: 400,
  INVALID_DEPTH: 400,
  NO_PROVIDER: 404,
  DUPLICATE_PROVIDER: 409,
  UNSUPPORTED_CAPABILITY: 400,
  CHILD_FAILED: 500,
};

export class SubagentError extends HarnessError {
  readonly subagentCode: SubagentErrorCode;

  constructor(msg: string | Error | unknown, code: SubagentErrorCode) {
    super(msg, `SubagentError.${code}`, STATUS_BY_CODE[code]);
    this.subagentCode = code;
  }
}
