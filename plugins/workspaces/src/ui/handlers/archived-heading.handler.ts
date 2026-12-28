/**
 * @module harness-workspaces/ui/handlers/archived-heading.handler
 * @description The Delete all button over the archived conversations section.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessWorkspacesArchivedComponent } from "../components/archived/archived.component";

/**
 * @description Handler of the global Delete all button (`right`)
 * @summary A handler member is called on the button, which gives no injector: the section hands
 * the component over when it is drawn.
 * @class ArchivedHeadingHandler
 * @extends NgxEventHandler
 */
export class ArchivedHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessWorkspacesArchivedComponent;

  override handleClick(_component: unknown, _event?: unknown, prop?: unknown): void {
    if (prop === "right") void ArchivedHeadingHandler.state?.deleteEverything();
  }
}
