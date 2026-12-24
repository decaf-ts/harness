/**
 * @module harness-hooks/ui/layout/HooksLayoutModel
 * @description Layout of the hooks section of the settings.
 * @summary `top` the title with its buttons, `main` the tabs: the hooks, then the settings of the plugin. Each part
 * draws its settings card.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uionclick, uionrender } from "@decaf-ts/ui-decorators";
import {
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSectionComponent,
  DcfSelectComponent,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsTabsComponent, harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessHooksAdvancedComponent } from "../components/harness-hooks-advanced/harness-hooks-advanced.component";
import { DcfHarnessHooksSettingsComponent } from "../components/harness-hooks-settings/harness-hooks-settings.component";
import { HooksSectionHandler } from "../handlers/section.handler";

/** The title, then the buttons: `main` refresh, `right` new. */
@uilayout("ngx-decaf-section", true)
@model()
export class HooksHeadingModel extends Model {
  constructor(args: ModelArg<HooksHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.hooks" })
  top!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => HooksSectionHandler)
  main!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.primary, label: "settings.hooks.manage.new" })
  @uionclick(() => HooksSectionHandler)
  right!: string;
}

/** What is listed: `left` the scope, `main` how many hooks it has, `right` the search. */
@uilayout("ngx-decaf-section", 4)
@model()
export class HooksFilterModel extends Model {
  constructor(args: ModelArg<HooksFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    ariaLabel: "settings.hooks.scopeLabel",
    placeholder: "settings.hooks.scopeLabel",
    required: true,
    col: 1,
  })
  @uionrender(() => HooksSectionHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 1 })
  @uionrender(() => HooksSectionHandler)
  main!: string;

  @uielement("ngx-decaf-input", {
    type: "search",
    placeholder: "settings.hooks.manage.filter",
    ariaLabel: "settings.hooks.manage.filter",
    col: 2,
  })
  @uionrender(() => HooksSectionHandler)
  right!: string;
}

/** First tab: the hooks, and the ones found in other tools. */
@uilayout("ngx-decaf-section", 1)
@model()
export class HooksListModel extends Model {
  constructor(args: ModelArg<HooksListModel> = {}) {
    super(args);
  }

  @uislot(HooksFilterModel, { cols: 4, breakpoint: "medium" })
  top!: string;

  @uislot(DcfHarnessHooksSettingsComponent)
  main!: string;
}

/** Second tab: the master switch, the defaults and the source files. */
@uilayout("ngx-decaf-section", 1)
@model()
export class HooksPreferencesModel extends Model {
  constructor(args: ModelArg<HooksPreferencesModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessHooksAdvancedComponent)
  main!: string;
}

/**
 * @description Hooks section of the settings
 * @class HooksLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class HooksLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfHarnessSettingsTabsComponent,
    DcfHarnessHooksSettingsComponent,
    DcfHarnessHooksAdvancedComponent,
  ];

  constructor(args: ModelArg<HooksLayoutModel> = {}) {
    super(args);
  }

  @uislot(HooksHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessSettingsTabsComponent, {
    tabs: [
      { title: "settings.hooks.title", layout: HooksListModel },
      { title: "settings.hooks.preferences", layout: HooksPreferencesModel },
    ],
  })
  override main!: string;
}
