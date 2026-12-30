/**
 * @module harness-core/ui/helpers/desktop
 * @description What the browser side reads about the desktop application's local page.
 */

/** Global written into the page of the desktop app's local page; absent from every other page. */
export const HARNESS_DESKTOP_GLOBAL = "HARNESS_DESKTOP";

/**
 * @description Whether the page is the local page of the desktop application
 * @summary The server writes `HARNESS_DESKTOP = true` into the page it serves for the app's
 * local page only; the application run from the source and a remote-control device do not get it.
 * @param {Record<string, unknown>} [scope] - global scope, `globalThis` by default.
 * @return {boolean} true only for the desktop app's local page.
 * @function isDesktopApplication
 */
export function isDesktopApplication(
  scope: Record<string, unknown> = globalThis as unknown as Record<string, unknown>
): boolean {
  return scope[HARNESS_DESKTOP_GLOBAL] === true;
}
