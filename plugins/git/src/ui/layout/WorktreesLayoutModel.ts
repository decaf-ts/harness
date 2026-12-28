/**
 * @module harness-git/ui/layout/WorktreesLayoutModel
 * @description Layout of the Worktrees section of the settings.
 * @summary `top` the title; `main` the worktrees of every registered workspace, the unused ones and
 * the removal questions.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessGitWorktreesComponent } from "../components/worktrees/worktrees.component";

/**
 * @description Title over the worktrees list
 * @class WorktreesHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class WorktreesHeadingModel extends Model {
  constructor(args: ModelArg<WorktreesHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "settings.menu.worktrees", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;
}

/**
 * @description Worktrees section of the settings
 * @class WorktreesLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class WorktreesLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  static ngxProviders = [DcfSectionComponent, DcfHarnessGitWorktreesComponent];

  constructor(args: ModelArg<WorktreesLayoutModel> = {}) {
    super(args);
  }

  @uislot(WorktreesHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessGitWorktreesComponent)
  override main!: string;
}
