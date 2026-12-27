/**
 * @module harness-studio-workflows/ui/plugin
 * @description The studio-workflows plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** Gives the application the state of the plugin; no route and no slot draws its screens today. */
export class StudioWorkflowsPlugin extends HarnessPlugin {
  readonly id = "studio.workflows";
}
