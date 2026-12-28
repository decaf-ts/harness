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
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import {
  DcfCrudFieldComponent,
  DcfIconComponent,
  DcfPasswordFieldComponent,
  DcfRendererComponent,
  DcfSectionComponent,
} from "@decaf-ts/for-angular";
import { harnessSettingsCardSurfaceClass } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessProvidersListComponent } from "../components/list/list.component";
import { DcfHarnessProvidersModelsComponent } from "../components/models/models.component";
import { DcfHarnessProvidersPaneComponent } from "../components/pane/pane.component";
import { PROVIDER_FORM } from "../handlers/form.handler";
import { ProvidersHeadingHandler } from "../handlers/heading.handler";

/**
 * @description Literal Tailwind classes that collapse the grid to its first child while the list is empty,
 * loading or failed and has no row. Written out because Tailwind reads the source text.
 */
export const FULL_FRAME_STATES = [
  "[&:has([data-testid=provider-empty]):not(:has([data-testid^=provider-tab-]))>*:first-child]:w-full!",
  "[&:has([data-testid=provider-empty]):not(:has([data-testid^=provider-tab-]))>*:not(:first-child)]:hidden!",
  "[&:has([data-testid=provider-loading]):not(:has([data-testid^=provider-tab-]))>*:first-child]:w-full!",
  "[&:has([data-testid=provider-loading]):not(:has([data-testid^=provider-tab-]))>*:not(:first-child)]:hidden!",
  "[&:has([data-testid=provider-load-error]):not(:has([data-testid^=provider-tab-]))>*:first-child]:w-full!",
  "[&:has([data-testid=provider-load-error]):not(:has([data-testid^=provider-tab-]))>*:not(:first-child)]:hidden!",
].join(" ");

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
    ariaLevel: "1",
  })
  @uilayoutprop("expand", 1)
  left!: string;

  // `@uielement` sets the `name` input of the icon, its glyph, to the property, which the engine needs
  // there to find the click and the width. The nested `props` are applied after it, so `name` comes
  // first and empty. The icon translates no label: the list names the button.
  @uielement("ngx-decaf-icon", {
    name: "",
    props: { name: "refresh" },
    button: true,
    type: "button",
    fill: "outline",
    color: "primary",
    shape: "rounded",
    size: 16,
    className: "h-[calc(var(--dcf-control-height)-0.5rem)] dark:border-primary-300! dark:text-primary-300!",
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

// The inner models extend `Model`: the layout base is only for the section the plugin gives.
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

  @uislot(DcfRendererComponent, PROVIDER_FORM)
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

  @uislot(DcfHarnessProvidersPaneComponent, { part: "header" })
  top!: string;

  @uislot(ProviderFormModel, { breakpoint: "medium" })
  main?: ProviderFormModel;

  @uislot(DcfHarnessProvidersModelsComponent)
  bottom!: string;

  @uislot(DcfHarnessProvidersPaneComponent, { part: "status" })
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

  @uislot(DcfHarnessProvidersListComponent, {}, { layout: 1 })
  left!: string;

  // The width goes in the props, not in a `@uilayoutprop`: this model is drawn under `main`, and there
  // the engine hands a `@uilayoutprop` of `main` to the first part instead of this one.
  @uislot(ProviderDetailModel, { breakpoint: "medium", col: 3 })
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
    DcfIconComponent,
    DcfPasswordFieldComponent,
    DcfHarnessProvidersListComponent,
    DcfHarnessProvidersPaneComponent,
    DcfHarnessProvidersModelsComponent,
  ];

  constructor(args: ModelArg<ProvidersLayoutModel> = {}) {
    super(args);
  }

  @uislot(ProvidersHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  // The frame and the columns of this position. `theme.layout` reaches the grid and replaces the row gap of the section theme, so
  // it gives that gap back, for the stacked columns. Then the library divider, in the border colour
  // of the theme (its own colour is a fixed light grey), hidden below the `@m` width of the columns. An empty, loading
  // or failed list uses the whole frame.
  @uislot(ProvidersBodyModel, {
    framed: true,
    className: harnessSettingsCardSurfaceClass,
    cols: 4,
    breakpoint: "medium",
    gap: "small",
    centered: false,
    theme: {
      layout:
        "gap-y-3 dcf-grid-divider [&>*::before]:border-[var(--dcf-harness-color-border)]! max-[640px]:[&>*::before]:hidden " +
        FULL_FRAME_STATES,
    },
  })
  override main!: string;
}
