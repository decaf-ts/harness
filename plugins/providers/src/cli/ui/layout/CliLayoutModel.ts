/**
 * @module harness-providers/cli/ui/layout/CliLayoutModel
 * @description Layout of the tab of the CLIs, with the shape of the one of the providers by key.
 * @summary `top` the title, the refresh button and the text; `main` one framed section of two
 * columns, the CLIs on the `left` and the selected one in its `main`: `top` header, `main` the model
 * `CliProvider` as a form, `bottom` the profiles with the quota and then the models, `footer` save
 * notice. The list, the header and the models are the ones of the providers section.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uichild, uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfCrudFieldComponent, DcfRendererComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessProvidersListComponent } from "../../../ui/components/list/list.component";
import { DcfHarnessProvidersModelsComponent } from "../../../ui/components/models/models.component";
import { DcfHarnessProvidersPaneComponent } from "../../../ui/components/pane/pane.component";
import { DcfHarnessProvidersQuotaComponent } from "../components/quota/quota.component";
import { CLI_FORM } from "../handlers/form.handler";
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
 * @description The form of the selected CLI, alone in its section
 * @class CliFormModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class CliFormModel extends Model {
  constructor(args: ModelArg<CliFormModel> = {}) {
    super(args);
  }

  @uislot(DcfRendererComponent, "main", CLI_FORM)
  main!: string;
}

/**
 * @description What follows the form: `top` the profiles and the quota, `bottom` the models
 * @class CliBelowModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class CliBelowModel extends Model {
  constructor(args: ModelArg<CliBelowModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersQuotaComponent, "main")
  top!: string;

  @uislot(DcfHarnessProvidersModelsComponent, "main")
  bottom!: string;
}

/**
 * @description The selected CLI: header, form, profiles with quota and models, save notice
 * @class CliDetailModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class CliDetailModel extends Model {
  constructor(args: ModelArg<CliDetailModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersPaneComponent, "main", { part: "header" })
  top!: string;

  @uichild(CliFormModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  main?: CliFormModel;

  @uichild(CliBelowModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  bottom!: string;

  @uislot(DcfHarnessProvidersPaneComponent, "main", { part: "status" })
  footer!: string;
}

/**
 * @description The two columns: the CLIs on the `left`, the selected one in `main`
 * @class CliBodyModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class CliBodyModel extends Model {
  constructor(args: ModelArg<CliBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersListComponent, "main", undefined, { layout: 1 })
  left!: string;

  // The width goes on the `@uichild`, as in the providers section.
  @uichild(CliDetailModel.name, "ngx-decaf-section", { breakpoint: "medium", col: 3 })
  main!: string;
}

/**
 * @description The tab of the CLIs: `top` the heading, `main` the framed columns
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
    DcfHarnessProvidersListComponent,
    DcfHarnessProvidersPaneComponent,
    DcfHarnessProvidersModelsComponent,
    DcfHarnessProvidersQuotaComponent,
  ];

  constructor(args: ModelArg<CliLayoutModel> = {}) {
    super(args);
  }

  @uichild(CliHeadingModel.name, "ngx-decaf-section", { flexMode: true, breakpoint: "medium" })
  override top!: string;

  // The frame and the columns of the providers section (`ProvidersLayoutModel`).
  @uichild(CliBodyModel.name, "ngx-decaf-section", {
    framed: true,
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    centered: false,
    theme: {
      layout: "gap-y-3 dcf-grid-divider [&>*::before]:border-[var(--dcf-harness-color-border)]! max-[640px]:[&>*::before]:hidden",
    },
  })
  override main!: string;
}
