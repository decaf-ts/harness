/**
 * @module harness-browser/ui
 * @description Client entry of the browser plugin: panel component, settings form model,
 * feed contract, helpers and the dev-only fixture.
 */
export { BrowserPanelComponent } from "./components/panel/panel.component.js";
export { DcfHarnessBrowserChromeInstallComponent } from "./components/chrome-install/chrome-install.component.js";
export { BROWSER_INSTALL_FEED, createHttpBrowserInstallFeed } from "./transport/install-feed.js";
export type { BrowserInstallFeedFactory, IBrowserInstallFeedOptions } from "./transport/install-feed.js";
export { BROWSER_SETTINGS_CLIENT, createHttpBrowserSettingsClient } from "./transport/settings-client.js";
export type { IBrowserHostSettings } from "../shared/protocol.js";
export type {
  IBrowserSettingsClient,
  IBrowserSettingsRequest,
} from "./transport/settings-client.js";
export { BROWSER_PICK_CHAT } from "./transport/pick-chat.js";
export type { IBrowserPickChat, IBrowserPickReference } from "./transport/pick-chat.js";
export { INSPECT_PICK_CAP, accumulatePicks, inspectReferenceText, pickRows, withoutPick } from "./helpers/inspect-picks.js";
export type { IBrowserPickList, IBrowserPickRow } from "./helpers/inspect-picks.js";
export { BrowserSettings } from "../shared/models/BrowserSettings.js";
export { browserPanelTheme } from "./components/panel/theme.js";
export type { IBrowserPanelTheme } from "./components/panel/theme.js";
export type { IBrowserFeed, IBrowserFeedHandlers, IHttpBrowserFeedOptions } from "./transport/feed.js";
export { createHttpBrowserFeed, endSessionBrowser, hasSessionBrowser } from "./transport/feed.js";
export { DcfHarnessBrowserViewStream } from "./transport/view.stream.js";
export type { BrowserViewEvent } from "./transport/view.stream.js";
export { DcfHarnessBrowserInstallStream } from "./transport/install.stream.js";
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
