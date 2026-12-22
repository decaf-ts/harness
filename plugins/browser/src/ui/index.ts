/**
 * @module harness-browser/ui
 * @description Client entry of the browser plugin: panel component, settings form model,
 * feed contract, helpers and the dev-only fixture.
 */
export { BrowserPanelComponent } from "./browser-panel.component.js";
export { DcfHarnessBrowserChromeInstallComponent } from "./components/harness-browser-chrome-install/harness-browser-chrome-install.component.js";
export { BROWSER_INSTALL_FEED, createHttpBrowserInstallFeed } from "./transport/browser-install-feed.js";
export type { BrowserInstallFeedFactory, IBrowserInstallFeedOptions } from "./transport/browser-install-feed.js";
export { BrowserSettings } from "./models/BrowserSettings.js";
export { browserPanelTheme } from "./theme.js";
export type { IBrowserPanelTheme } from "./theme.js";
export type { IBrowserFeed, IBrowserFeedHandlers, IHttpBrowserFeedOptions } from "./browser-feed.js";
export { createHttpBrowserFeed } from "./browser-feed.js";
export { createFrameDrawer, decodeBase64, decodeFrameEvent, encodeBase64, parseBinaryFrame } from "./helpers/frame-codec.js";
export {
  addressValue,
  buttonOf,
  canvasToPage,
  createImeTracker,
  createResizeFollower,
  measure,
  modsOf,
  resizeMessage,
  selectListPosition,
  showTabStrip,
  tabLabel,
  textMessage,
  zoomFactor,
} from "./helpers/input-mapping.js";
export { closePlan } from "./helpers/reconnect-plan.js";
export { BROWSER_DEV_FIXTURE_QUERY_FLAG, devFixtureAllowed, devFixtureRequested } from "./helpers/dev-fixture.js";
export type { BrowserClosePlan } from "./helpers/reconnect-plan.js";
export {
  effectivePortOf,
  harnessPortOf,
  isAllowedLoopbackUrl,
  normalizeBrowserUrl,
} from "./helpers/client-url-policy.js";
export type { BrowserBlockReason, BrowserNavigateResult } from "./helpers/client-url-policy.js";
