/**
 * @module harness-genui/ui
 * @description Client entry of the genui plugin (`@decaf-ts/harness-genui/ui`).
 * @summary The components that draw the generated UI. It never imports `backend/`.
 */
// Still in `src/ui/gen-ui` until its slice moves it.
export { GenuiMermaidComponent } from "@harness/gen-ui";
export { DcfHarnessGenUiBlockComponent } from "./components/block/block.component";
export { DcfHarnessGenUiFenceComponent } from "./components/fence/fence.component";
export { DcfHarnessGenUiPanelDockComponent } from "./components/panel-dock/panel-dock.component";
export { DcfHarnessGenUiActionProvenanceComponent } from "./components/action-provenance/action-provenance.component";
export { DcfHarnessGenUiChartComponent } from "./components/chart/chart.component";
export { DcfHarnessGenUiNodeComponent } from "./components/node/node.component";
export { GenuiPlugin } from "./plugin";
