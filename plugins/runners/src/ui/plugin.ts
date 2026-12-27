/**
 * @module harness-runners/ui/plugin
 * @description The runners plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** Gives the application the state of the plugin; no route and no slot draws its screens today. */
export class RunnersPlugin extends HarnessPlugin {
  readonly id = "runners";
}
