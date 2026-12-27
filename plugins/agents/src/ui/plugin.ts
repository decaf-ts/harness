/**
 * @module harness-agents/ui/plugin
 * @description The agents plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** Gives the application the state of the plugin; no route and no slot draws its screens today. */
export class AgentsPlugin extends HarnessPlugin {
  readonly id = "agents";
}
