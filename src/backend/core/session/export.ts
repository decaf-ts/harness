import { HarnessError } from "../../../shared/errors";

/**
 * @description Message returned when the optional archive writer is missing
 * @summary Shared by the export route (HTTP 501) and the `/export` command so
 * both tell the user to install the optional `fflate` peer dependency.
 * @const SESSION_EXPORT_UNAVAILABLE_MESSAGE
 * @category Session
 */
export const SESSION_EXPORT_UNAVAILABLE_MESSAGE =
  "Session export is unavailable: install the optional `fflate` package to build ZIP archives.";

/**
 * @description Runtime shape of the lazily loaded `fflate` archive module
 * @typedef FflateModule
 * @category Session
 */
export type FflateModule = typeof import("fflate");

/**
 * @description Load the optional `fflate` archive writer on demand
 * @summary Uses a dynamic import so server boot and every other route work
 * without the optional peer dependency installed. A missing package rejects
 * with a 501 {@link HarnessError} whose message names the package to install.
 * @return {Promise<FflateModule>} the loaded archive module.
 * @throws {HarnessError} `SessionExportUnavailableError` (501) when `fflate`
 * cannot be loaded.
 * @function loadFflate
 * @category Session
 */
export async function loadFflate(): Promise<FflateModule> {
  try {
    return await import("fflate");
  } catch {
    throw new HarnessError(
      SESSION_EXPORT_UNAVAILABLE_MESSAGE,
      "SessionExportUnavailableError",
      501
    );
  }
}
