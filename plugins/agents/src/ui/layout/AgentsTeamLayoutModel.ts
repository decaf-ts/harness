/**
 * @module harness-agents/ui/layout/AgentsTeamLayoutModel
 * @description The Teams tab of the agents section: the teams on the left, the selected team on the
 * right and the New team window.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { harnessSettingsCardSurfaceClass } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { FULL_FRAME_STATES } from "./AgentsLayoutModel";
import { AgentsTeamHeadingHandler } from "../handlers/team-heading.handler";
import { DcfHarnessAgentsTeamListComponent } from "../components/teams/list.component";
import { DcfHarnessAgentsTeamNewComponent } from "../components/teams/new-team.component";
import { DcfHarnessAgentsTeamPaneComponent } from "../components/teams/pane.component";


/**
 * @description Title, Run without a team and New team over the frame
 * @class AgentsTeamHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class AgentsTeamHeadingModel extends Model {
  constructor(args: ModelArg<AgentsTeamHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "agents.tree.title", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", { label: "agents.tree.action.runAlone", type: "button", fill: "outline", size: "small" })
  @uionclick(() => AgentsTeamHeadingHandler)
  @uilayoutprop("auto", 1)
  main!: string;

  @uielement("ngx-decaf-button", { label: "agents.tree.action.new", type: "button", color: "primary", size: "small" })
  @uionclick(() => AgentsTeamHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;
}

/**
 * @description The selected team in the main column
 * @class AgentsTeamDetailModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class AgentsTeamDetailModel extends Model {
  constructor(args: ModelArg<AgentsTeamDetailModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessAgentsTeamPaneComponent)
  main!: string;
}

/**
 * @description The two columns: the teams on the `left`, the selected one in `main`
 * @class AgentsTeamBodyModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class AgentsTeamBodyModel extends Model {
  constructor(args: ModelArg<AgentsTeamBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessAgentsTeamListComponent, {}, { layout: 1 })
  left!: string;

  @uislot(AgentsTeamDetailModel, { breakpoint: "medium", col: 3 })
  main!: string;
}

/**
 * @description Team tab: `top` the heading, `main` the framed columns, `bottom` the New team window
 * @class AgentsTeamLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class AgentsTeamLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfHarnessAgentsTeamListComponent,
    DcfHarnessAgentsTeamPaneComponent,
    DcfHarnessAgentsTeamNewComponent,
  ];

  constructor(args: ModelArg<AgentsTeamLayoutModel> = {}) {
    super(args);
  }

  // Below the breakpoint the title takes the line and the two buttons share the next one, as drawn.
  @uislot(AgentsTeamHeadingModel, {
    flexMode: true,
    breakpoint: "medium",
    theme: {
      layout:
        "max-sm:[&>*:nth-child(2)]:w-auto! max-sm:[&>*:nth-child(3)]:w-auto!",
    },
  })
  override top!: string;

  @uislot(AgentsTeamBodyModel, {
    framed: true,
    className: harnessSettingsCardSurfaceClass,
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    centered: false,
    theme: {
      layout:
        "gap-y-3 dcf-grid-divider [&>*::before]:border-[var(--dcf-harness-color-border)]! max-[640px]:[&>*::before]:hidden max-[640px]:gap-y-6 " +
        FULL_FRAME_STATES,
    },
  })
  override main!: string;

  @uislot(DcfHarnessAgentsTeamNewComponent)
  override bottom!: string;
}
