/**
 * @module harness-board/ui/plugin
 * @description The board plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";

/** Gives the application the state of the plugin; no route and no slot draws its screens today. */
export class BoardPlugin extends HarnessPlugin {
  readonly id = "board";
}
