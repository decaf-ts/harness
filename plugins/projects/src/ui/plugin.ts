/**
 * @module harness-projects/ui/plugin
 * @description The projects plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** Gives the application the state of the plugin; no route and no slot draws its screens today. */
export class ProjectsPlugin extends HarnessPlugin {
  readonly id = "projects";
}
