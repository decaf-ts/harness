/**
 * @module harness-skills/ui/layout/SkillsLayoutModel
 * @description Layout of the skills section of the settings.
 * @summary `top` the title, `main` the framed preferences, `bottom` the framed list of the global folder.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uichild, uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfRendererComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessSkillsListComponent } from "../components/list/list.component";
import { DcfHarnessSkillsPreferencesComponent } from "../components/preferences/preferences.component";

/** The title over the frames. */
@uilayout("ngx-decaf-section", 1)
@model()
export class SkillsTopModel extends Model {
  constructor(args: ModelArg<SkillsTopModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "settings.menu.skills", translatable: true, ariaLevel: "1" })
  top!: string;
}

/** The preferences. */
@uilayout("ngx-decaf-section", 1)
@model()
export class SkillsPreferencesModel extends Model {
  constructor(args: ModelArg<SkillsPreferencesModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessSkillsPreferencesComponent, "main")
  main!: string;
}

/** The global folder: the library has no list for its rows. */
@uilayout("ngx-decaf-section", 1)
@model()
export class SkillsListModel extends Model {
  constructor(args: ModelArg<SkillsListModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessSkillsListComponent, "main")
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
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfRendererComponent,
    DcfHarnessSkillsListComponent,
    DcfHarnessSkillsPreferencesComponent,
  ];

  constructor(args: ModelArg<SkillsLayoutModel> = {}) {
    super(args);
  }

  @uichild(SkillsTopModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  override top!: string;

  @uichild(SkillsPreferencesModel.name, "ngx-decaf-section", { framed: true, padding: "blank", breakpoint: "medium" })
  override main!: string;

  @uichild(SkillsListModel.name, "ngx-decaf-section", { framed: true, padding: "blank", breakpoint: "medium" })
  override bottom!: string;
}
