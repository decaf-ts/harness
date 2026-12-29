/**
 * @module harness-board/ui/layout/OrchestrationBarModel
 * @description The two lines over the body of the orchestration page: the title with its buttons and the team.
 * @summary The section brings its own title and cards, so the page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uion, uionclick, uionrender } from "@decaf-ts/ui-decorators";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { OrchestrationHeadingHandler } from "../handlers/orchestration-heading.handler";
import { OrchestrationTeamHandler } from "../handlers/orchestration-team.handler";
import { OrchestrationWaitingHandler } from "../handlers/orchestration-waiting.handler";

/**
 * @description The title line: `top` the title, `left` Open in the Workspace and `right` New orchestration
 * @class OrchestrationHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class OrchestrationHeadingModel extends Model {
  constructor(args: ModelArg<OrchestrationHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "harness.board.topbar.title" })
  top!: string;

  // One decorator for the two events: a second `@uion...` on the property would erase the first.
  @uielement("ngx-decaf-button", {
    ...harnessSettingsHeading.secondary,
    label: "harness.board.topbar.openWorkspace",
  })
  @uion({ handleClick: () => OrchestrationHeadingHandler, render: () => OrchestrationHeadingHandler })
  left!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "harness.board.topbar.new" })
  @uionclick(() => OrchestrationHeadingHandler)
  right!: string;
}

/**
 * @description The team line: `left` the team selector, `right` how many wait for the person
 * @class OrchestrationTeamModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class OrchestrationTeamModel extends Model {
  constructor(args: ModelArg<OrchestrationTeamModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    placeholder: "harness.board.topbar.teamPlaceholder",
    required: true,
    col: 1,
  })
  @uionrender(() => OrchestrationTeamHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 1 })
  @uionrender(() => OrchestrationTeamHandler)
  main!: string;

  @uielement("ngx-decaf-button", {
    ...harnessSettingsHeading.secondary,
    label: "harness.board.topbar.waitingNone",
  })
  @uion({ handleClick: () => OrchestrationWaitingHandler, render: () => OrchestrationWaitingHandler })
  right!: string;
}

/**
 * @description Over the body: `top` the title line, `bottom` the team line
 * @class OrchestrationBarModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class OrchestrationBarModel extends HarnessLayoutModel {
  constructor(args: ModelArg<OrchestrationBarModel> = {}) {
    super(args);
  }

  @uislot(OrchestrationHeadingModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(OrchestrationTeamModel, { breakpoint: "medium" })
  override bottom!: string;
}
