/**
 * @module harness-providers/ui/layout/ProvidersLayoutModel
 * @description Layout of the providers section of the settings.
 * @summary Title, text and two buttons, then one framed section with two positions: the providers on
 * the left and the selected one on the right (header, the model `CustomProvider` as a form, models
 * and save notice). The section brings its own frame, so the settings page draws no card.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uichild, uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import {
  DcfCrudFieldComponent,
  DcfLayoutComponent,
  DcfPasswordFieldComponent,
  DcfRendererComponent,
  DcfSectionComponent,
} from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessProvidersListComponent } from "../components/list/list.component";
import { DcfHarnessProvidersModelsComponent } from "../components/models/models.component";
import { DcfHarnessProvidersPaneComponent } from "../components/pane/pane.component";
import { PROVIDER_FORM } from "../handlers/form.handler";
import { ProvidersHeadingHandler } from "../handlers/heading.handler";

/** The refresh icon of the sprite, as the button takes an icon. */
const REFRESH_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">' +
  '<use href="assets/icons-sprites.svg#tabler-refresh"></use></svg>';

/**
 * @description Title, text and buttons over the card
 * @class ProvidersHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class ProvidersHeadingModel extends Model {
  constructor(args: ModelArg<ProvidersHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", {
    content: "harness.ai.providers.heading",
    translatable: true,
    ariaLevel: "2",
  })
  @uilayoutprop("expand", 1)
  title!: string;

  // Icon only: the library button translates the name, its icon component does not.
  @uielement("ngx-decaf-button", {
    ariaLabel: "harness.ai.providers.refresh",
    startIcon: REFRESH_ICON,
    type: "button",
    fill: "outline",
    size: "small",
  })
  @uionclick(() => ProvidersHeadingHandler)
  @uilayoutprop("auto", 1)
  refresh!: string;

  @uielement("ngx-decaf-button", {
    label: "harness.ai.providers.addProvider",
    type: "button",
    color: "primary",
    size: "small",
  })
  @uionclick(() => ProvidersHeadingHandler)
  @uilayoutprop("auto", 1)
  add!: string;

  @uielement("ngx-decaf-card-description", {
    content: "harness.ai.providers.intro",
    translatable: true,
  })
  @uilayoutprop("full", 2)
  intro!: string;
}

// The two inner models extend `Model`, not the layout base: a slot declared on a subclass of the
// base also shows in every other subclass of it.
/**
 * @description The form of the selected provider
 * @summary Alone in its own section: a renderer that draws a model makes the engine draw the parts
 * declared after it in the same layout a second time, outside it.
 * @class ProviderFormModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class ProviderFormModel extends Model {
  constructor(args: ModelArg<ProviderFormModel> = {}) {
    super(args);
  }

  @uislot(DcfRendererComponent, "main", PROVIDER_FORM)
  form!: string;
}

/**
 * @description The selected provider: header, form, models and save notice
 * @class ProviderDetailModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class ProviderDetailModel extends Model {
  constructor(args: ModelArg<ProviderDetailModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersPaneComponent, "main", { part: "header" })
  header!: string;

  @uichild(ProviderFormModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  form?: ProviderFormModel;

  @uislot(DcfHarnessProvidersModelsComponent, "main")
  models!: string;

  @uislot(DcfHarnessProvidersPaneComponent, "main", { part: "status" })
  status!: string;
}

/**
 * @description The framed section: providers on the left, the selected one on the right
 * @class ProvidersCardModel
 * @extends Model
 */
@uilayout("ngx-decaf-layout", 4)
@model()
export class ProvidersCardModel extends Model {
  constructor(args: ModelArg<ProvidersCardModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersListComponent, "main", undefined, { layout: 1 })
  providers!: string;

  @uichild(ProviderDetailModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  @uilayoutprop(3)
  detail!: string;
}

/**
 * @description The frame around the two columns
 * @summary A `@uichild` replaces the class props of the linked model, so the column count, the
 * breakpoint and the gap are declared here; `dcf-grid-divider` of the library draws the line.
 * @class ProvidersFrameModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class ProvidersFrameModel extends Model {
  constructor(args: ModelArg<ProvidersFrameModel> = {}) {
    super(args);
  }

  @uichild(ProvidersCardModel.name, "ngx-decaf-layout", {
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    className: "dcf-grid-divider",
  })
  columns?: ProvidersCardModel;
}

/**
 * @description Providers section
 * @class ProvidersLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfLayoutComponent,
    DcfCrudFieldComponent,
    DcfPasswordFieldComponent,
    DcfHarnessProvidersListComponent,
    DcfHarnessProvidersPaneComponent,
    DcfHarnessProvidersModelsComponent,
  ];

  constructor(args: ModelArg<ProvidersLayoutModel> = {}) {
    super(args);
  }

  @uichild(ProvidersHeadingModel.name, "ngx-decaf-section", { flexMode: true, breakpoint: "medium" })
  heading?: ProvidersHeadingModel;

  @uichild(ProvidersFrameModel.name, "ngx-decaf-section", { framed: true, breakpoint: "medium" })
  card?: ProvidersFrameModel;
}
