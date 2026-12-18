/**
 * @module harness-browser/ui/helpers/dev-fixture
 * @description Opt-in guard for the dev-only fake browser feed.
 */

/** Query parameter that opts into the dev-only fixture. */
export const BROWSER_DEV_FIXTURE_QUERY_FLAG = "browserFixture";

/**
 * @description Whether the page URL opted into the dev-only browser fixture.
 * @param {string} [search] - location search string.
 * @returns {boolean} true when `browserFixture=1` is present.
 * @function devFixtureRequested
 */
export function devFixtureRequested(
  search: string = typeof window === "undefined" ? "" : window.location.search
): boolean {
  try {
    return new URLSearchParams(search).get(BROWSER_DEV_FIXTURE_QUERY_FLAG) === "1";
  } catch {
    return false;
  }
}

/**
 * @description Whether the dev-only fixture is allowed in this build and request.
 * @param {boolean} devMode - value of Angular `isDevMode()`.
 * @param {boolean} explicit - explicit `[devFixture]` input.
 * @param {string} [search] - location search string.
 * @returns {boolean} true only in a dev build with an explicit opt-in.
 * @function devFixtureAllowed
 */
export function devFixtureAllowed(
  devMode: boolean,
  explicit: boolean,
  search: string = typeof window === "undefined" ? "" : window.location.search
): boolean {
  return devMode === true && (explicit === true || devFixtureRequested(search));
}
