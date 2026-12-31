/**
 * @module harness-board/ui/layout/BoardSourcesLayoutModel
 * @description Layout of the Board sources section of the settings.
 * @summary `top` holds the title with Test connection and Save changes, the line of the last sync and
 * the project picked; `main` the tabs of the sources and their cards. The section brings its own title
 * and cards, so the settings page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uion, uionrender } from "@decaf-ts/ui-decorators";
import {
  DcfSelectComponent,
  DcfSectionComponent,
} from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessBoardSourcesComponent } from "../components/sources/sources.component";
import { BoardSourcesHandler } from "../handlers/sources.handler";

// The engine finds what `@uilayoutprop` and `@uion*` say by the path of the name, so a part named as a position
// over it loses both. The width goes in the props of each part, and no part with a handler repeats a name.
/**
 * @description The heading: `top` the title, `main` the last sync, `left` Test connection, `right` Save changes
 * @class BoardSourcesHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class BoardSourcesHeadingModel extends Model {
  constructor(args: ModelArg<BoardSourcesHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "harness.board.sources.title" })
  top!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: "expand" })
  @uionrender(() => BoardSourcesHandler)
  main!: string;

  // One decorator for the two events: a second `@uion...` on the property would erase the first.
  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.secondary, label: "harness.board.sources.test" })
  @uion({ handleClick: () => BoardSourcesHandler, render: () => BoardSourcesHandler })
  left!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "harness.board.sources.save" })
  @uion({ handleClick: () => BoardSourcesHandler, render: () => BoardSourcesHandler })
  right!: string;
}

/**
 * @description What is listed: `left` the project of the sources
 * @class BoardSourcesFilterModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class BoardSourcesFilterModel extends Model {
  constructor(args: ModelArg<BoardSourcesFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    placeholder: "harness.board.settings.scope",
    required: true,
    col: 1,
  })
  @uionrender(() => BoardSourcesHandler)
  left!: string;
}

/**
 * @description Over the cards: `top` the heading, `bottom` the scope line
 * @class BoardSourcesTopModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class BoardSourcesTopModel extends Model {
  constructor(args: ModelArg<BoardSourcesTopModel> = {}) {
    super(args);
  }

  @uislot(BoardSourcesHeadingModel, { breakpoint: "medium" })
  top!: string;

  @uislot(BoardSourcesFilterModel, { breakpoint: "medium" })
  bottom!: string;
}

/**
 * @description The tabs and cards of the sources
 * @class BoardSourcesBodyModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class BoardSourcesBodyModel extends HarnessLayoutModel {
  constructor(args: ModelArg<BoardSourcesBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessBoardSourcesComponent, "main")
  override main!: string;
}

/**
 * @description Board sources section: `top` over the cards, `main` the tabs and cards
 * @class BoardSourcesLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class BoardSourcesLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfHarnessBoardSourcesComponent,
  ];

  constructor(args: ModelArg<BoardSourcesLayoutModel> = {}) {
    super(args);
  }

  @uislot(BoardSourcesTopModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(BoardSourcesBodyModel, { padding: "blank", breakpoint: "medium" })
  override main!: string;
}
