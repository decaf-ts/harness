/**
 * @module harness-board/ui/layout/BoardLayoutModel
 * @description Layout of the Board section of the settings.
 * @summary `top` holds the title with its buttons, the line that picks the project and the number of
 * columns; `main` the rows, whose component draws the settings card. The section brings its own title
 * and card, so the settings page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import {
  uielement,
  uilayout,
  uionclick,
  uionrender,
} from "@decaf-ts/ui-decorators";
import {
  DcfIconComponent,
  DcfSectionComponent,
  DcfSelectComponent,
} from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessBoardColumnsComponent } from "../components/columns/columns.component";
import { BoardColumnsHandler } from "../handlers/columns.handler";

// The engine finds what `@uilayoutprop` and `@uion*` say by the path of the name, so a part named as a position
// over it loses both. The width goes in the props of each part, and no part with a handler repeats a name.
/**
 * @description The heading: `top` the title, `main` refresh, `right` new column
 * @class BoardHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class BoardHeadingModel extends Model {
  constructor(args: ModelArg<BoardHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "harness.board.settings.title" })
  top!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => BoardColumnsHandler)
  main!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "harness.board.settings.new" })
  @uionclick(() => BoardColumnsHandler)
  right!: string;
}

/**
 * @description What is listed: `left` the project, `main` how many columns it has
 * @class BoardFilterModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class BoardFilterModel extends Model {
  constructor(args: ModelArg<BoardFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    placeholder: "harness.board.settings.scope",
    required: true,
    col: 1,
  })
  @uionrender(() => BoardColumnsHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 1 })
  @uionrender(() => BoardColumnsHandler)
  main!: string;
}

/**
 * @description Over the card: `top` the heading, `bottom` the scope and count line
 * @class BoardTopModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class BoardTopModel extends Model {
  constructor(args: ModelArg<BoardTopModel> = {}) {
    super(args);
  }

  @uislot(BoardHeadingModel, { breakpoint: "medium" })
  top!: string;

  @uislot(BoardFilterModel, { breakpoint: "medium" })
  bottom!: string;
}

/**
 * @description The rows, in their settings card
 * @class BoardBodyModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class BoardBodyModel extends HarnessLayoutModel {
  constructor(args: ModelArg<BoardBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessBoardColumnsComponent, "main")
  override main!: string;
}

/**
 * @description Board section: `top` over the card, `main` the rows
 * @class BoardLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class BoardLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and card. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfIconComponent,
    DcfHarnessBoardColumnsComponent,
  ];

  constructor(args: ModelArg<BoardLayoutModel> = {}) {
    super(args);
  }

  @uislot(BoardTopModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(BoardBodyModel, { padding: "blank", breakpoint: "medium" })
  override main!: string;
}
