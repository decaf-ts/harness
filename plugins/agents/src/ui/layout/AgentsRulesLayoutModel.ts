/**
 * @module harness-agents/ui/layout/AgentsRulesLayoutModel
 * @description Layout of the Rules tab of the agents settings.
 * @summary `top` the title with the New rule button; `main` the cards of the rules list and of
 * the question card switch.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessAgentsRulesComponent } from "../components/rules/rules.component";
import { AgentsRulesHeadingHandler } from "../handlers/rules-heading.handler";

/**
 * @description Title and New rule button over the rules tab
 * @class AgentsRulesHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class AgentsRulesHeadingModel extends Model {
  constructor(args: ModelArg<AgentsRulesHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "agents.rules.title", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", { label: "agents.rules.new", type: "button", color: "primary", size: "small" })
  @uionclick(() => AgentsRulesHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;
}

/**
 * @description Rules tab: `top` the heading, `main` the list and switch cards
 * @class AgentsRulesLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class AgentsRulesLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfSectionComponent, DcfHarnessAgentsRulesComponent];

  constructor(args: ModelArg<AgentsRulesLayoutModel> = {}) {
    super(args);
  }

  @uislot(AgentsRulesHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessAgentsRulesComponent)
  override main!: string;
}
