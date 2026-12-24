/**
 * @module harness-providers/cli/ui/layout/CliLayoutModel
 * @description Layout of the tab of the CLIs, with the shape of the one of the providers by key.
 * @summary `top` the title, the refresh button and the text; `main` the CLIs as collapsible rows
 * (`DcfHarnessProvidersAccordionComponent`), with the settings of the open one under its row.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfCrudFieldComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessProvidersAccordionComponent } from "../components/accordion/accordion.component";
import { CliHeadingHandler } from "../handlers/heading.handler";

/**
 * @description Title, text and refresh button over the frame
 * @class CliHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class CliHeadingModel extends Model {
  constructor(args: ModelArg<CliHeadingModel> = {}) {
    super(args);
  }

  // Under the title of the page, which the tabs keep for screen readers.
  @uielement("ngx-decaf-card-title", { content: "harness.ai.cli.heading", translatable: true, ariaLevel: "2" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", {
    label: "harness.ai.cli.refresh",
    type: "button",
    fill: "outline",
    size: "small",
  })
  @uionclick(() => CliHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;

  @uielement("ngx-decaf-card-description", { content: "harness.ai.cli.intro", translatable: true })
  @uilayoutprop("full", 2)
  bottom!: string;
}

/**
 * @description The tab of the CLIs: `top` the heading, `main` the rows
 * @class CliLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class CliLayoutModel extends HarnessLayoutModel {
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCrudFieldComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessProvidersAccordionComponent,
  ];

  constructor(args: ModelArg<CliLayoutModel> = {}) {
    super(args);
  }

  @uislot(CliHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessProvidersAccordionComponent)
  override main!: string;
}
