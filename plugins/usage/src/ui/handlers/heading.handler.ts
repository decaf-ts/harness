/**
 * @module harness-usage/ui/handlers/heading
 * @description The export buttons beside the title of the usage layout, CSV and JSON.
 */
import { signal } from "@angular/core";
import { DcfButtonComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessUsageScreensComponent } from "../components/screens/screens.component";

/**
 * @description Handler of the export buttons of the heading: `left` CSV, `main` JSON
 * @class UsageHeadingHandler
 * @extends NgxEventHandler
 */
export class UsageHeadingHandler extends NgxEventHandler {
  /** The screens alive, the last one on top: the page `/usage` may wait behind the settings, and each has its own. */
  static readonly screens = signal<readonly DcfHarnessUsageScreensComponent[]>([]);
  /** The last export buttons drawn, two for each place, which the screens turn on and off. */
  static readonly buttons = signal<readonly DcfButtonComponent[]>([]);

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    UsageHeadingHandler.screens().at(-1)?.exportRows(prop === "left" ? "csv" : "json");
  }

  override async render(component: unknown): Promise<void> {
    if (component instanceof DcfButtonComponent) UsageHeadingHandler.buttons.update((all) => [...all, component].slice(-4));
  }
}
