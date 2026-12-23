/**
 * @module harness-core/ui/shell
 * @description What the application and the plugins need from the core plugin at start
 * (`@decaf-ts/harness-core/ui/shell`).
 * @summary The full entry (`/ui`) carries the settings components; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component.
 */
export { HarnessPlugin } from "./plugin/plugin";
export type { HarnessPluginApi, HarnessPluginSettings } from "./plugin/plugin";
export { registerPanelSlots, registerPluginPanels } from "./plugin/panels";
export type { PanelSlots, PluginPanel, PluginPanelClass } from "./plugin/panels";
export { provideHarnessPlugins } from "./plugin/provide";
