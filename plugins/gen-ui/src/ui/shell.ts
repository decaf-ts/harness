/**
 * @module harness-genui/ui/shell
 * @description What the application needs from the genui plugin at start (`@decaf-ts/harness-genui/ui/shell`).
 * @summary Nothing here may import a component.
 */
export { GenuiPlugin } from "./plugin";
// Still in `src/ui/gen-ui` until the services move: two light files, never the barrel, which carries components.
export { provideGenui } from "../../../../src/ui/gen-ui/genui.config";
export { GENUI_ENGINE_SOURCE } from "../../../../src/ui/gen-ui/genui-asset-loader.service";
