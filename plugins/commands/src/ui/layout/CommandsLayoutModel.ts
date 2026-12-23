/**
 * @module harness-commands/ui/layout/CommandsLayoutModel
 * @description Layout of the commands section of the settings.
 * @summary `top` holds the title with its buttons, the row that picks what is listed and the title of the list;
 * `main` the rows, whose component draws the settings card. The section brings its own title and card, so the settings
 * page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import {
  uichild,
  uielement,
  uilayout,
  uionclick,
  uionrender,
} from "@decaf-ts/ui-decorators";
import {
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSectionComponent,
  DcfSelectComponent,
} from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessCommandsListComponent } from "../components/list/list.component";
import { CommandsFilterHandler } from "../handlers/filter.handler";
import { CommandsHeadingHandler } from "../handlers/heading.handler";

// The engine finds what `@uilayoutprop` and `@uion*` say by the path of the name, so a part named as a position
// over it loses both. The width goes in the props of each part, and no part with a handler repeats a name.
/**
 * @description The heading: `top` the title, then the buttons, `left` import, `main` refresh and `right` new
 * @class CommandsHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class CommandsHeadingModel extends Model {
  constructor(args: ModelArg<CommandsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.commands" })
  top!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.secondary, label: "settings.commands.import" })
  @uionclick(() => CommandsHeadingHandler)
  left!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => CommandsHeadingHandler)
  main!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "settings.commands.new" })
  @uionclick(() => CommandsHeadingHandler)
  right!: string;
}

/**
 * @description What is listed: `left` the scope, `main` how many it has, `right` the search
 * @class CommandsFilterModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class CommandsFilterModel extends Model {
  constructor(args: ModelArg<CommandsFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    ariaLabel: "settings.commands.fieldScope",
    placeholder: "settings.commands.fieldScope",
    required: true,
    col: 1,
  })
  @uionrender(() => CommandsFilterHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 1 })
  @uionrender(() => CommandsFilterHandler)
  main!: string;

  @uielement("ngx-decaf-input", {
    type: "search",
    placeholder: "settings.commands.search",
    ariaLabel: "settings.commands.search",
    col: 2,
  })
  @uionrender(() => CommandsFilterHandler)
  right!: string;
}

/**
 * @description Over the card: `top` the heading, `bottom` what is listed, `footer` the title of the list
 * @class CommandsTopModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class CommandsTopModel extends Model {
  constructor(args: ModelArg<CommandsTopModel> = {}) {
    super(args);
  }

  @uichild(CommandsHeadingModel.name, "ngx-decaf-section", { flexMode: true, breakpoint: "medium" })
  top!: string;

  @uichild(CommandsFilterModel.name, "ngx-decaf-section", { cols: 4, breakpoint: "medium" })
  bottom!: string;

  @uielement("ngx-decaf-card-description", { content: "" })
  @uionrender(() => CommandsFilterHandler)
  footer!: string;
}

/**
 * @description The rows, in their settings card
 * @class CommandsBodyModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class CommandsBodyModel extends Model {
  constructor(args: ModelArg<CommandsBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessCommandsListComponent, "main")
  main!: string;
}

/**
 * @description Commands section: `top` over the card, `main` the rows
 * @class CommandsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class CommandsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and card. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfIconComponent,
  DcfInputFieldComponent,
    DcfHarnessCommandsListComponent,
  ];

  constructor(args: ModelArg<CommandsLayoutModel> = {}) {
    super(args);
  }

  @uichild(CommandsTopModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  override top!: string;

  @uichild(CommandsBodyModel.name, "ngx-decaf-section", { padding: "blank", breakpoint: "medium" })
  override main!: string;
}
