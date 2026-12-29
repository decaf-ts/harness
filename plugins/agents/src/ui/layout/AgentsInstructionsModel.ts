/**
 * @module harness-agents/ui/layout/AgentsInstructionsModel
 * @description Layout of the Instructions tab of the agents settings.
 * @summary `top` the title of the tab; `main` one card of `AgentsSettings` with the
 * instructions of the lead, of an agent on a task and of the reviewer. Each field with its
 * default, restored by the settings item; every change is saved by itself.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsGroupComponent } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { AgentsSettings } from "../../shared/models/AgentsSettings.js";
import { AgentsSettingsHandler } from "../handlers/settings.handler";

/** Fields of the card "How each one behaves". */
const INSTRUCTIONS_FIELDS = [
  "leadInstructions",
  "workerInstructions",
  "reviewerInstructions",
] as const;

/**
 * @description Title of the Instructions tab
 * @class AgentsInstructionsHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class AgentsInstructionsHeadingModel extends Model {
  constructor(args: ModelArg<AgentsInstructionsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "agents.tabs.instructions", translatable: true, ariaLevel: "1" })
  left!: string;
}

/**
 * @description The card of the three instructions
 * @class AgentsInstructionsCardsModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1, 1, { gap: "medium" })
@model()
export class AgentsInstructionsCardsModel extends Model {
  constructor(args: ModelArg<AgentsInstructionsCardsModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessSettingsGroupComponent, {
    title: "agents.instructions.card",
    settings: AgentsSettings,
    fields: [...INSTRUCTIONS_FIELDS],
    handler: AgentsSettingsHandler,
    row: 1,
  })
  top!: string;
}

/**
 * @description Instructions tab: `top` the title, `main` the card
 * @class AgentsInstructionsModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class AgentsInstructionsModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfSectionComponent, DcfHarnessSettingsGroupComponent];

  constructor(args: ModelArg<AgentsInstructionsModel> = {}) {
    super(args);
  }

  @uislot(AgentsInstructionsHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(AgentsInstructionsCardsModel)
  override main!: string;
}
