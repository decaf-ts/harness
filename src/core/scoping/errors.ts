import { HarnessError } from "../errors";

/**
 * @description Stable failure codes for the resource-scoping engine.
 * @summary `SCOPE_*` codes describe an invalid, missing, or forbidden scope;
 * `BINDING_*` codes describe a missing, conflicting, invalid, or
 * badly-referenced binding. `BINDING_REFERENCE_INVALID` rejects a malformed
 * reference token, while `BINDING_REFERENCE_UNRESOLVED` reports a valid
 * reference that could not be substituted with a secret value. Each code maps
 * to a fixed HTTP status.
 * @typedef {("SCOPE_INVALID"|"SCOPE_NOT_FOUND"|"SCOPE_FORBIDDEN"|"BINDING_NOT_FOUND"|"BINDING_CONFLICT"|"BINDING_INVALID"|"BINDING_REFERENCE_INVALID"|"BINDING_REFERENCE_UNRESOLVED")} ScopeErrorCode
 * @memberOf module:harness
 */
export type ScopeErrorCode =
  | "SCOPE_INVALID"
  | "SCOPE_NOT_FOUND"
  | "SCOPE_FORBIDDEN"
  | "BINDING_NOT_FOUND"
  | "BINDING_CONFLICT"
  | "BINDING_INVALID"
  | "BINDING_REFERENCE_INVALID"
  | "BINDING_REFERENCE_UNRESOLVED";

const STATUS: Record<ScopeErrorCode, number> = {
  SCOPE_INVALID: 400,
  SCOPE_NOT_FOUND: 404,
  SCOPE_FORBIDDEN: 403,
  BINDING_NOT_FOUND: 404,
  BINDING_CONFLICT: 409,
  BINDING_INVALID: 400,
  BINDING_REFERENCE_INVALID: 400,
  BINDING_REFERENCE_UNRESOLVED: 500,
};

/**
 * @description Error raised by credential and integration binding operations.
 * @summary Carries one of the stable {@link ScopeErrorCode} values alongside
 * the HTTP status that code maps to, so the server can surface a precise
 * failure without leaking secret material.
 * @class ScopeError
 * @extends HarnessError
 * @category Scoping
 * @example
 * ```typescript
 * import { ScopeError } from "@decaf-ts/harness";
 *
 * try {
 *   throw new ScopeError("BINDING_NOT_FOUND", "No binding for OPENAI_API_KEY");
 * } catch (error) {
 *   console.log((error as ScopeError).scopeCode, (error as ScopeError).code);
 * }
 * ```
 */
export class ScopeError extends HarnessError {
  /** Stable scoping failure code that selected the HTTP status. */
  readonly scopeCode: ScopeErrorCode;

  /**
   * @description Create a scoping error.
   * @param {ScopeErrorCode} scopeCode - stable failure code; selects the HTTP status.
   * @param {(string|Error|unknown)} message - human-readable message or wrapped cause.
   */
  constructor(scopeCode: ScopeErrorCode, message: string | Error | unknown) {
    super(message, "ScopeError", STATUS[scopeCode]);
    this.scopeCode = scopeCode;
    this.name = "ScopeError";
  }
}
