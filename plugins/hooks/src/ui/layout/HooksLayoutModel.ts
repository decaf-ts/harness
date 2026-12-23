/**
 * @module harness-hooks/ui/layout/HooksLayoutModel
 * @description Layout of the hooks section of the settings.
 * @summary `top` the title, `main` the framed hooks: the filter, the rows, the import candidates and the advanced
 * group work on one state, so one component draws them.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uichild, uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessHooksSettingsComponent } from "../components/harness-hooks-settings/harness-hooks-settings.component";

/** The title over the frame. */
@uilayout("ngx-decaf-section", 1)
@model()
export class HooksTopModel extends Model {
  constructor(args: ModelArg<HooksTopModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "settings.menu.hooks", translatable: true, ariaLevel: "1" })
  top!: string;
}

/** The hooks: the library has no list for their rows. */
@uilayout("ngx-decaf-section", 1)
@model()
export class HooksBodyModel extends Model {
  constructor(args: ModelArg<HooksBodyModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessHooksSettingsComponent, "main")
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
  /** Read by the settings page: the section draws its own title and frame. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfSectionComponent, DcfHarnessHooksSettingsComponent];

  constructor(args: ModelArg<HooksLayoutModel> = {}) {
    super(args);
  }

  @uichild(HooksTopModel.name, "ngx-decaf-section", { breakpoint: "medium" })
  override top!: string;

  @uichild(HooksBodyModel.name, "ngx-decaf-section", { framed: true, padding: "blank", breakpoint: "medium" })
  override main!: string;
}
