import { LlmServiceError } from "../../../shared/errors";

export type LlmCredentialErrorCode =
  | "CREDENTIAL_RESOLVER_MISSING"
  | "CREDENTIAL_REFERENCE_UNRESOLVED"
  | "CREDENTIAL_RESOLUTION_FAILED"
  | "CREDENTIAL_INVALID";

export interface LlmCredentialErrorOptions {
  reference?: string;
  cause?: unknown;
}

export class LlmCredentialError extends LlmServiceError {
  readonly credentialCode: LlmCredentialErrorCode;
  readonly reference?: string;

  constructor(
    credentialCode: LlmCredentialErrorCode,
    message: string,
    options: LlmCredentialErrorOptions = {}
  ) {
    super(message);
    this.credentialCode = credentialCode;
    this.reference = options.reference;
    this.name = "LlmCredentialError";
    if (options.cause !== undefined) {
      (this as any).cause = options.cause;
    }
  }
}
