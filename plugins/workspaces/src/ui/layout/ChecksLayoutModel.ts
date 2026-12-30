/**
 * @module harness-workspaces/ui/layout/ChecksLayoutModel
 * @description Layout of the Checks section of the settings.
 * @summary `top` the title with the Suggest, Refresh and Add check buttons and the filter line (workspace select and
 * count); `main` the checks of the workspace chosen, which draws the cards. The section brings its own title and frame,
 * so the settings page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uion, uionclick, uionrender } from "@decaf-ts/ui-decorators";
import { DcfIconComponent, DcfSectionComponent, DcfSelectComponent } from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessWorkspacesChecksComponent } from "../components/checks/checks.component";
import { ChecksSectionHandler } from "../handlers/checks-section.handler";

/**
 * @description Title, Suggest, Refresh and Add check over the checks
 * @class ChecksHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class ChecksHeadingModel extends Model {
  constructor(args: ModelArg<ChecksHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.checks" })
  top!: string;

  // One decorator for the two events: a second `@uion...` on the property would erase the first.
  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.secondary, label: "harness.workspaces.checks.suggest" })
  @uion({ handleClick: () => ChecksSectionHandler, render: () => ChecksSectionHandler })
  left!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => ChecksSectionHandler)
  main!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "harness.workspaces.checks.add" })
  @uion({ handleClick: () => ChecksSectionHandler, render: () => ChecksSectionHandler })
  right!: string;
}

/**
 * @description What is listed: `left` the workspace, `main` how many checks
 * @class ChecksFilterModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class ChecksFilterModel extends Model {
  constructor(args: ModelArg<ChecksFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    placeholder: "harness.workspaces.checks.workspace",
    required: true,
    disableClear: true,
    col: 2,
  })
  @uionrender(() => ChecksSectionHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 2 })
  @uionrender(() => ChecksSectionHandler)
  main!: string;
}

/**
 * @description Over the cards: `top` the heading, `bottom` the filter line
 * @class ChecksTopModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class ChecksTopModel extends Model {
  constructor(args: ModelArg<ChecksTopModel> = {}) {
    super(args);
  }

  @uislot(ChecksHeadingModel, { breakpoint: "medium" })
  top!: string;

  @uislot(ChecksFilterModel, { breakpoint: "medium" })
  bottom!: string;
}

/**
 * @description Checks section of the settings: heading, filter line and cards of the checks
 * @class ChecksLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class ChecksLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfIconComponent,
    DcfHarnessWorkspacesChecksComponent,
  ];

  constructor(args: ModelArg<ChecksLayoutModel> = {}) {
    super(args);
  }

  @uislot(ChecksTopModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessWorkspacesChecksComponent, { place: "settings" })
  override main!: string;
}
