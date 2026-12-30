/**
 * @module app/pages/projects/ProjectsPage
 * @description Route model of the Projects page.
 * @summary Rendered by the default lazy page through the route's `model` loader: it draws
 * {@link HarnessProjectsPage} as the whole body of the page.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessProjectsPage } from "@decaf-ts/harness-projects/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1, { padding: "blank" })
@model()
export class ProjectsPage extends HarnessPageModel {
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [HarnessProjectsPage];

  constructor(args: ModelArg<ProjectsPage> = {}) {
    super(args);
  }

  /** The projects screen. */
  @uislot(HarnessProjectsPage)
  override main!: string;
}
