/**
 * @module harness-providers/ui/layout/ProvidersLayoutModel
 * @description Layout of the providers section of the settings.
 * @summary Every property is named after a position of the layout contract (`HarnessLayoutModel`):
 * `top` is the title, text and two buttons; `main` is one framed section of two columns, the providers
 * on the `left` and the selected one in its `main` (`top` header, `main` the model `CustomProvider` as
 * a form, `bottom` models, `footer` save notice). The section brings its own frame, so the settings
 * page draws no card.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uichild, uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import {
  DcfCrudFieldComponent,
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
 * @description Title, text and buttons over the frame
 * @summary `left` the title, `main` the refresh button, `right` the add button, `bottom` the text. The
 * handler of the buttons receives the name of the position.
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
  left!: string;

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
  main!: string;

  @uielement("ngx-decaf-button", {
    label: "harness.ai.providers.addProvider",
    type: "button",
    color: "primary",
    size: "small",
  })
  @uionclick(() => ProvidersHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;

  @uielement("ngx-decaf-card-description", {
    content: "harness.ai.providers.intro",
    translatable: true,
  })
  @uilayoutprop("full", 2)
  bottom!: string;
}

// The inner models extend `Model`, not the layout base: a slot declared on a subclass of the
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
  main!: string;
}

/**
 * @description The selected provider: `top` header, `main` form, `bottom` models, `footer` save notice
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
  top!: string;

  @uichild(ProviderFormModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  main?: ProviderFormModel;

  @uislot(DcfHarnessProvidersModelsComponent, "main")
  bottom!: string;

  @uislot(DcfHarnessProvidersPaneComponent, "main", { part: "status" })
  footer!: string;
}

/**
 * @description The two columns: the providers on the `left`, the selected one in `main`
 * @class ProvidersBodyModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class ProvidersBodyModel extends Model {
  constructor(args: ModelArg<ProvidersBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersListComponent, "main", undefined, { layout: 1 })
  left!: string;

  // The width goes on the `@uichild`: this model is drawn under `main`, and there the engine hands a
  // `@uilayoutprop` of `main` to the first part instead of this one.
  @uichild(ProviderDetailModel.name, "ngx-decaf-section", { breakpoint: "medium", col: 3 })
  main!: string;
}

/**
 * @description Providers section: `top` the heading, `main` the framed columns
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
  override top!: string;

  // A `@uichild` replaces the class props of the linked model, so the frame and the columns are
  // declared here. `theme.layout` reaches the grid: the library divider, in the border colour of the
  // theme (its own colour is a fixed light grey).
  @uichild(ProvidersBodyModel.name, "ngx-decaf-section", {
    framed: true,
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    centered: false,
    theme: { layout: "dcf-grid-divider [&>*::before]:border-[var(--dcf-harness-color-border)]!" },
  })
  override main!: string;
}
