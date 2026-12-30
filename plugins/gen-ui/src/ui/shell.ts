/**
 * @module harness-genui/ui/shell
 * @description What the application needs from the genui plugin at start (`@decaf-ts/harness-genui/ui/shell`).
 * @summary Nothing here may import a component.
 */
export { GenuiPlugin } from "./plugin";
// Two light files, never `./public-api`, which carries components.
export { provideGenui } from "./helpers/genui.config";
export { GENUI_ENGINE_SOURCE } from "./services/genui-asset-loader.service";
