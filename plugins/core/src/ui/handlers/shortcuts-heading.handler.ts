/**
 * @module harness-core/ui/handlers/shortcuts-heading.handler
 * @description The Restore all button over the keyboard shortcuts section.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessShortcutsComponent } from "../components/shortcuts/shortcuts.component";

/**
 * @description Handler of the Restore all button (`right`)
 * @class ShortcutsHeadingHandler
 * @extends NgxEventHandler
 */
export class ShortcutsHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessShortcutsComponent;

  override handleClick(_component: unknown, _event?: unknown, prop?: unknown): void {
    if (prop === "right") ShortcutsHeadingHandler.state?.resetAll();
  }
}
