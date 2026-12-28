/**
 * @module harness-workspaces/ui/layout/ProjectsLayoutModel
 * @description Layout of the Projects section of the settings.
 * @summary `top` the title with the New workspace button; `main` the list of the registered workspaces.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessWorkspacesProjectsComponent } from "../components/projects/projects.component";
import { ProjectsHeadingHandler } from "../handlers/projects-heading.handler";

/**
 * @description Title and New workspace button over the list
 * @class ProjectsHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class ProjectsHeadingModel extends Model {
  constructor(args: ModelArg<ProjectsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "settings.menu.projects", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", {
    label: "harness.workspaces.projects.new",
    type: "button",
    color: "primary",
    size: "small",
  })
  @uionclick(() => ProjectsHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;
}

/**
 * @description Projects section of the settings: heading and list of the registered workspaces
 * @class ProjectsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class ProjectsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  static ngxProviders = [DcfSectionComponent, DcfHarnessWorkspacesProjectsComponent];

  constructor(args: ModelArg<ProjectsLayoutModel> = {}) {
    super(args);
  }

  @uislot(ProjectsHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessWorkspacesProjectsComponent)
  override main!: string;
}
