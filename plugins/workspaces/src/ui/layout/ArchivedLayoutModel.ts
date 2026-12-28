/**
 * @module harness-workspaces/ui/layout/ArchivedLayoutModel
 * @description Layout of the Archived conversations section of the settings.
 * @summary `top` the title with Delete all; `main` the archived conversations grouped by workspace.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessWorkspacesArchivedComponent } from "../components/archived/archived.component";
import { ArchivedHeadingHandler } from "../handlers/archived-heading.handler";

/**
 * @description Title and Delete all button over the archived conversations
 * @class ArchivedHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class ArchivedHeadingModel extends Model {
  constructor(args: ModelArg<ArchivedHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "settings.menu.archived", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", {
    label: "harness.workspaces.archived.deleteAll",
    type: "button",
    fill: "outline",
    color: "error",
    size: "small",
  })
  @uionclick(() => ArchivedHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;
}

/**
 * @description Archived conversations section of the settings
 * @class ArchivedLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class ArchivedLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  static ngxProviders = [DcfSectionComponent, DcfHarnessWorkspacesArchivedComponent];

  constructor(args: ModelArg<ArchivedLayoutModel> = {}) {
    super(args);
  }

  @uislot(ArchivedHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessWorkspacesArchivedComponent)
  override main!: string;
}
