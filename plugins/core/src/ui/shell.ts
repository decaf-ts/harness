/**
 * @module harness-core/ui/shell
 * @description What the application and the plugins need from the core plugin at start
 * (`@decaf-ts/harness-core/ui/shell`).
 * @summary The full entry (`/ui`) carries the settings components; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component.
 */
export { HarnessPlugin } from "./plugin/plugin";
export type {
  HarnessPluginApi,
  HarnessPluginConnection,
  HarnessPluginOptions,
  HarnessPluginSettings,
} from "./plugin/plugin";
export { registerPanelSlots, registerPluginPanels } from "./plugin/panels";
export type { PanelSlots, PluginPanel, PluginPanelClass } from "./plugin/panels";
export { provideHarnessPlugins } from "./plugin/provide";
export { DcfHarnessConnectionService, HARNESS_UPDATES } from "./connection/connection.service";
export type { HarnessUpdates } from "./connection/connection.service";
export { DcfHarnessLiveService, LIVE_TRANSPORT } from "./services/live.service";
export type { LiveHandle, LiveSink, LiveTransport } from "./services/live.service";
export { DcfHarnessLiveStream, liveStreamError } from "./services/live-stream";
export {
  DcfHarnessNoticesService,
  applyPluginStatuses,
  NOTICE_DEBOUNCE_MS,
  NOTICE_DEBOUNCE_MAX_MS,
  NOTICE_HIDE_DELAY_MS,
  NOTICE_RECONNECT_MAX_MS,
  NOTICE_RECONNECT_MIN_MS,
} from "./services/notices.service";
export type {
  HarnessPluginStatusView,
  HarnessSettingsSectionView,
} from "./services/notices.service";
