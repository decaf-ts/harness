/**
 * @module harness-workspaces/ui/layout/ProjectsLayoutModel
 * @description Layout of the Projects section of the settings.
 * @summary `top` the title with the Refresh and New workspace buttons and the filter line (order select, count and
 * search); `main` the list of the registered workspaces, which draws the settings card. The section brings its own
 * title and frame, so the settings page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uionclick, uionrender } from "@decaf-ts/ui-decorators";
import {
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSectionComponent,
  DcfSelectComponent,
} from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessWorkspacesProjectsComponent } from "../components/projects/projects.component";
import { ProjectsFilterHandler } from "../handlers/projects-filter.handler";
import { ProjectsHeadingHandler } from "../handlers/projects-heading.handler";

/**
 * @description Title, Refresh and New workspace button over the list
 * @class ProjectsHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class ProjectsHeadingModel extends Model {
  constructor(args: ModelArg<ProjectsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.projects" })
  top!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => ProjectsHeadingHandler)
  main!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "harness.workspaces.projects.new" })
  @uionclick(() => ProjectsHeadingHandler)
  right!: string;
}

/**
 * @description What is listed: `left` the order, `main` how many, `right` the search
 * @class ProjectsFilterModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class ProjectsFilterModel extends Model {
  constructor(args: ModelArg<ProjectsFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    placeholder: "harness.workspaces.projects.sort",
    required: true,
    disableClear: true,
    col: 1,
  })
  @uionrender(() => ProjectsFilterHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 1 })
  @uionrender(() => ProjectsFilterHandler)
  main!: string;

  @uielement("ngx-decaf-input", {
    type: "search",
    placeholder: "harness.workspaces.projects.search",
    col: 2,
  })
  @uionrender(() => ProjectsFilterHandler)
  right!: string;
}

/**
 * @description Over the card: `top` the heading, `bottom` the filter line
 * @class ProjectsTopModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class ProjectsTopModel extends Model {
  constructor(args: ModelArg<ProjectsTopModel> = {}) {
    super(args);
  }

  @uislot(ProjectsHeadingModel, { breakpoint: "medium" })
  top!: string;

  @uislot(ProjectsFilterModel, { breakpoint: "medium" })
  bottom!: string;
}

/**
 * @description Projects section of the settings: heading, filter line and list of the registered workspaces
 * @class ProjectsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class ProjectsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfHarnessWorkspacesProjectsComponent,
  ];

  constructor(args: ModelArg<ProjectsLayoutModel> = {}) {
    super(args);
  }

  @uislot(ProjectsTopModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessWorkspacesProjectsComponent, { breakpoint: "medium" })
  override main!: string;
}
