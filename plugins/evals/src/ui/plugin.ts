/**
 * @module harness-evals/ui/plugin
 * @description The evals plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** Gives the application the state of the plugin; no route and no slot draws its screens today. */
export class EvalsPlugin extends HarnessPlugin {
  readonly id = "evals";
}
