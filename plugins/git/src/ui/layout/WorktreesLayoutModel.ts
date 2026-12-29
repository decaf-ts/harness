/**
 * @module harness-git/ui/layout/WorktreesLayoutModel
 * @description Layout of the Worktrees section of the settings.
 * @summary `top` the title with the Remove the unused ones and Refresh buttons and the filter line (workspace select,
 * count and search); `main` the list of the worktrees of every registered workspace, the unused ones and the removal
 * questions. The section brings its own title and frame, so the settings page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uion, uionclick, uionrender } from "@decaf-ts/ui-decorators";
import {
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSectionComponent,
  DcfSelectComponent,
} from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessGitWorktreesComponent } from "../components/worktrees/worktrees.component";
import { WorktreesSectionHandler } from "../handlers/worktrees-section.handler";

/**
 * @description Title, Remove the unused ones and Refresh buttons over the worktrees list
 * @class WorktreesHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class WorktreesHeadingModel extends Model {
  constructor(args: ModelArg<WorktreesHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.worktrees" })
  top!: string;

  // One decorator for the two events: a second `@uion...` on the property would erase the first.
  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.secondary, label: "harness.git.worktrees.removeUnused" })
  @uion({ handleClick: () => WorktreesSectionHandler, render: () => WorktreesSectionHandler })
  left!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => WorktreesSectionHandler)
  main!: string;
}

/**
 * @description What is listed: `left` the workspace, `main` how many, `right` the search
 * @class WorktreesFilterModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class WorktreesFilterModel extends Model {
  constructor(args: ModelArg<WorktreesFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", { placeholder: "harness.git.worktrees.filter", required: true, disableClear: true, col: 1 })
  @uionrender(() => WorktreesSectionHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 1 })
  @uionrender(() => WorktreesSectionHandler)
  main!: string;

  @uielement("ngx-decaf-input", { type: "search", placeholder: "harness.git.worktrees.search", col: 2 })
  @uionrender(() => WorktreesSectionHandler)
  right!: string;
}

/**
 * @description Over the card: `top` the heading, `bottom` the filter line
 * @class WorktreesTopModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class WorktreesTopModel extends Model {
  constructor(args: ModelArg<WorktreesTopModel> = {}) {
    super(args);
  }

  @uislot(WorktreesHeadingModel, { breakpoint: "medium" })
  top!: string;

  @uislot(WorktreesFilterModel, { breakpoint: "medium" })
  bottom!: string;
}

/**
 * @description Worktrees section of the settings: heading, filter line and list of the worktrees
 * @class WorktreesLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class WorktreesLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfHarnessGitWorktreesComponent,
  ];

  constructor(args: ModelArg<WorktreesLayoutModel> = {}) {
    super(args);
  }

  @uislot(WorktreesTopModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessGitWorktreesComponent, { breakpoint: "medium" })
  override main!: string;
}
