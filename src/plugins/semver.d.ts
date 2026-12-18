/**
 * @description Minimal ambient type shim for the subset of the `semver` package
 * used by plugin compatibility checks
 * @summary Declares the `validRange` and `satisfies` functions consumed by
 * {@link PluginLoaderService} without adding a `@types/semver` dependency.
 * @category Plugins
 */
declare module "semver" {
  /**
   * @description Validates and normalizes a semver range expression
   * @param {string} range - semver range to validate.
   * @return {string | null} the normalized range, or `null` when invalid.
   * @function validRange
   */
  export function validRange(range: string): string | null;
  /**
   * @description Tests whether a version satisfies a semver range
   * @param {string} version - version to test.
   * @param {string} range - semver range to test against.
   * @return {boolean} true when the version satisfies the range.
   * @function satisfies
   */
  export function satisfies(version: string, range: string): boolean;
}
