/**
 * @module harness-agents/ui/layout/AgentsLayoutModel
 * @description Layout of the Agents tab of the agents settings.
 * @summary `top` the title with the New agent button; `main` the framed columns: the agents on the
 * `left` (a quarter), the selected agent on the `main` (three quarters: header with its notices, then
 * the form); `bottom` the window that creates an agent.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { harnessSettingsCardSurfaceClass } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessAgentsCreateComponent } from "../components/create/create.component";
import { DcfHarnessAgentsListComponent } from "../components/list/list.component";
import { DcfHarnessAgentsPaneComponent } from "../components/pane/pane.component";
import { AgentsHeadingHandler } from "../handlers/heading.handler";

/**
 * @description Literal Tailwind classes that collapse the grid to its first child while it holds one state
 * that uses the whole frame (empty, loading or failed) and no list row. They are written out because
 * Tailwind reads the source text, not the result of a function.
 */
export const FULL_FRAME_STATES = [
  // The agents list: empty, loading, failure.
  "[&:has([data-testid=agents-empty]):not(:has([data-testid^=agents-row-]))>*:first-child]:w-full!",
  "[&:has([data-testid=agents-empty]):not(:has([data-testid^=agents-row-]))>*:not(:first-child)]:hidden!",
  "[&:has([data-testid=agents-loading]):not(:has([data-testid^=agents-row-]))>*:first-child]:w-full!",
  "[&:has([data-testid=agents-loading]):not(:has([data-testid^=agents-row-]))>*:not(:first-child)]:hidden!",
  "[&:has([data-testid=agents-load-error]):not(:has([data-testid^=agents-row-]))>*:first-child]:w-full!",
  "[&:has([data-testid=agents-load-error]):not(:has([data-testid^=agents-row-]))>*:not(:first-child)]:hidden!",
  // The teams list: empty, loading, failure.
  "[&:has([data-testid=hierarchy-empty]):not(:has([data-testid=hierarchy-item]))>*:first-child]:w-full!",
  "[&:has([data-testid=hierarchy-empty]):not(:has([data-testid=hierarchy-item]))>*:not(:first-child)]:hidden!",
  "[&:has([data-testid=hierarchy-loading]):not(:has([data-testid=hierarchy-item]))>*:first-child]:w-full!",
  "[&:has([data-testid=hierarchy-loading]):not(:has([data-testid=hierarchy-item]))>*:not(:first-child)]:hidden!",
  "[&:has([data-testid=hierarchy-load-error]):not(:has([data-testid=hierarchy-item]))>*:first-child]:w-full!",
  "[&:has([data-testid=hierarchy-load-error]):not(:has([data-testid=hierarchy-item]))>*:not(:first-child)]:hidden!",
].join(" ");

/**
 * @description Title and New agent button over the frame
 * @class AgentsHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class AgentsHeadingModel extends Model {
  constructor(args: ModelArg<AgentsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "agents.title", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", { label: "agents.new", type: "button", color: "primary", size: "small" })
  @uionclick(() => AgentsHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;
}

/**
 * @description The selected agent: `top` header with its notices, `main` the form
 * @class AgentsDetailModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class AgentsDetailModel extends Model {
  constructor(args: ModelArg<AgentsDetailModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessAgentsPaneComponent, { part: "header" })
  top!: string;

  @uislot(DcfHarnessAgentsPaneComponent, { part: "body" })
  main!: string;
}

/**
 * @description The two columns: the agents on the `left`, the selected one in `main`
 * @class AgentsBodyModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class AgentsBodyModel extends Model {
  constructor(args: ModelArg<AgentsBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessAgentsListComponent, {}, { layout: 1 })
  left!: string;

  // The width goes in the props, not in a `@uilayoutprop`: this model is drawn under `main`, and
  // there the engine hands a `@uilayoutprop` of `main` to the first part instead of this one.
  @uislot(AgentsDetailModel, { breakpoint: "medium", col: 3 })
  main!: string;
}

/**
 * @description Agents tab: `top` the heading, `main` the framed columns, `bottom` the create window
 * @class AgentsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class AgentsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfHarnessAgentsListComponent,
    DcfHarnessAgentsPaneComponent,
    DcfHarnessAgentsCreateComponent,
  ];

  constructor(args: ModelArg<AgentsLayoutModel> = {}) {
    super(args);
  }

  @uislot(AgentsHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  // The frame and the columns of this position: the library divider in the border colour of the theme,
  // hidden below the `@m` width of the columns. A state of the list that uses the whole frame (empty,
  // loading, failure) collapses the grid to its first child.
  @uislot(AgentsBodyModel, {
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

  @uislot(DcfHarnessAgentsCreateComponent)
  override bottom!: string;
}
