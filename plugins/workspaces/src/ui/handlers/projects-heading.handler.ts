/**
 * @module harness-workspaces/ui/handlers/projects-heading.handler
 * @description The New workspace button over the projects section.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessWorkspacesProjectsComponent } from "../components/projects/projects.component";

/**
 * @description Handler of the New workspace button (`right`)
 * @summary A handler member is called on the button, which gives no injector: the list of the
 * same section hands the component over when it is drawn.
 * @class ProjectsHeadingHandler
 * @extends NgxEventHandler
 */
export class ProjectsHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessWorkspacesProjectsComponent;

  override handleClick(_component: unknown, _event?: unknown, prop?: unknown): void {
    if (prop === "right") ProjectsHeadingHandler.state?.openCreate();
  }
}
