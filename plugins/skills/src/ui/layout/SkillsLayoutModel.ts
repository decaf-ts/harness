/**
 * @module harness-skills/ui/layout/SkillsLayoutModel
 * @description Layout of the skills section of the settings.
 * @summary `top` the title with its buttons, `main` the tabs: the global folder, then the preferences. Each part draws
 * its settings card.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uionclick, uionrender } from "@decaf-ts/ui-decorators";
import {
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfRendererComponent,
  DcfSectionComponent,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsTabsComponent, harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessSkillsListComponent } from "../components/list/list.component";
import { DcfHarnessSkillsPreferencesComponent } from "../components/preferences/preferences.component";
import { SkillsSectionHandler } from "../handlers/section.handler";

/** The title, then the buttons: `left` import, `main` refresh. */
@uilayout("ngx-decaf-section", true)
@model()
export class SkillsHeadingModel extends Model {
  constructor(args: ModelArg<SkillsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.skills" })
  top!: string;

  @uielement("ngx-decaf-button", { ...harnessSettingsHeading.secondary, label: "settings.skills.import" })
  @uionclick(() => SkillsSectionHandler)
  left!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => SkillsSectionHandler)
  main!: string;
}

/** What is listed: `left` how many, `right` the search. */
@uilayout("ngx-decaf-section", 4)
@model()
export class SkillsFilterModel extends Model {
  constructor(args: ModelArg<SkillsFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-description", { content: "", col: 2 })
  @uionrender(() => SkillsSectionHandler)
  left!: string;

  @uielement("ngx-decaf-input", {
    type: "search",
    placeholder: "settings.skills.searchPlaceholder",
    ariaLabel: "settings.skills.searchPlaceholder",
    col: 2,
  })
  @uionrender(() => SkillsSectionHandler)
  right!: string;
}

/** First tab: the global folder. */
@uilayout("ngx-decaf-section", 1)
@model()
export class SkillsInstalledModel extends Model {
  constructor(args: ModelArg<SkillsInstalledModel> = {}) {
    super(args);
  }

  @uislot(SkillsFilterModel, { cols: 4, breakpoint: "medium" })
  top!: string;

  @uislot(DcfHarnessSkillsListComponent)
  main!: string;
}

/** Second tab: the preferences. */
@uilayout("ngx-decaf-section", 1)
@model()
export class SkillsPreferencesModel extends Model {
  constructor(args: ModelArg<SkillsPreferencesModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessSkillsPreferencesComponent)
  main!: string;
}

/**
 * @description Skills section of the settings
 * @class SkillsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class SkillsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfRendererComponent,
    DcfHarnessSettingsTabsComponent,
    DcfHarnessSkillsListComponent,
    DcfHarnessSkillsPreferencesComponent,
  ];

  constructor(args: ModelArg<SkillsLayoutModel> = {}) {
    super(args);
  }

  @uislot(SkillsHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessSettingsTabsComponent, {
    tabs: [
      { title: "settings.skills.installed", layout: SkillsInstalledModel },
      { title: "settings.skills.preferences", layout: SkillsPreferencesModel },
    ],
  })
  override main!: string;
}
