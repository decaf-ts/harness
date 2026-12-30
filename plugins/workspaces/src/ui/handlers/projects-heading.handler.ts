/**
 * @module harness-workspaces/ui/handlers/projects-heading.handler
 * @description The Refresh and New workspace buttons over the projects section.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessWorkspacesProjectsComponent } from "../components/projects/projects.component";

/**
 * @description Handler of the Refresh (`main`) and New workspace (`right`) buttons
 * @summary A handler member is called on the button, which gives no injector: the list of the
 * same section hands the component over when it is drawn.
 * @class ProjectsHeadingHandler
 * @extends NgxEventHandler
 */
export class ProjectsHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessWorkspacesProjectsComponent;

  override handleClick(_component: unknown, _event?: unknown, prop?: unknown): void {
    const state = ProjectsHeadingHandler.state;
    if (prop === "right") state?.openCreate();
    else state?.load();
  }
}
