/**
 * @module harness-side-panel/ui/plugin
 * @description The side panel plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** The side panel: tabs, launcher and split panes, and no settings yet. */
export class SidePanelPlugin extends HarnessPlugin {
  readonly id = "side-panel";
}
