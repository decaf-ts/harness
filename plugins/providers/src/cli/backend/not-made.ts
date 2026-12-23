import { ProvidersError } from "../../shared/errors";

/**
 * @description Error of a part of the CLIs that does not exist yet
 * @param {string} what - the part, as the start of "is not made yet".
 * @return {ProvidersError} a `501` error that names it.
 * @function notMade
 * @category Providers
 */
export function notMade(what: string): ProvidersError {
  return new ProvidersError(`${what} is not made yet`, "CliNotMadeError", 501);
}
