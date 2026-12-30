/**
 * @module harness-usage/ui/layout/UsageLayoutModel
 * @description The usage layout: the same one for the section of the settings and the page `/usage`.
 * @summary `top` holds the title with the two export buttons and the text of what the calls cost and the limits;
 * `main` the attribution and summary screens. The layout brings its own title and cards, so the settings page draws none.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uion } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessUsageScreensComponent } from "../components/screens/screens.component";
import { UsageHeadingHandler } from "../handlers/heading.handler";

/**
 * @description Title, export buttons and the text naming the days over the usage screens
 * @class UsageHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class UsageHeadingModel extends Model {
  constructor(args: ModelArg<UsageHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.usage" })
  top!: string;

  // One decorator for the two events: a second `@uion...` on the property would erase the first.
  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.secondary, label: "harness.ai.usage.exportCsv" })
  @uion({ handleClick: () => UsageHeadingHandler, render: () => UsageHeadingHandler })
  left!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.secondary, label: "harness.ai.usage.exportJson" })
  @uion({ handleClick: () => UsageHeadingHandler, render: () => UsageHeadingHandler })
  main!: string;

  @uielement("ngx-decaf-card-description", { content: "harness.ai.usage.subtitle", translatable: true, col: "full", row: 2 })
  bottom!: string;
}

/**
 * @description Usage layout: `top` the title line, `main` the attribution and summary screens
 * @class UsageLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class UsageLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfSectionComponent, DcfHarnessUsageScreensComponent];

  constructor(args: ModelArg<UsageLayoutModel> = {}) {
    super(args);
  }

  @uislot(UsageHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessUsageScreensComponent, { routed: true })
  override main!: string;
}
