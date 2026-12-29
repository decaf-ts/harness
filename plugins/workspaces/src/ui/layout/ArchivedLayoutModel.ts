/**
 * @module harness-workspaces/ui/layout/ArchivedLayoutModel
 * @description Layout of the Archived conversations section of the settings.
 * @summary `top` the title with Delete all and Refresh, the card with the settings of the subject, and the filter line
 * (workspace, count and search); `main` the groups, one card each. The settings are over the list because the list grows
 * with the scroll: nothing under it could be reached. The section brings its own title and frame.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uion, uionclick, uionrender } from "@decaf-ts/ui-decorators";
import { DcfIconComponent, DcfInputFieldComponent, DcfSectionComponent, DcfSelectComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsGroupComponent, harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessWorkspacesArchivedComponent } from "../components/archived/archived.component";
import { ArchivedSectionHandler } from "../handlers/archived-section.handler";
import { ArchivedSettingsHandler } from "../handlers/archived-settings.handler";
import { ARCHIVED_SETTINGS_FIELDS } from "../helpers/settings-section";
import { WorkspaceSettings } from "../../shared/models/WorkspaceSettings";

/**
 * @description Title, Delete all and Refresh over the list
 * @class ArchivedHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class ArchivedHeadingModel extends Model {
  constructor(args: ModelArg<ArchivedHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "settings.menu.archived" })
  top!: string;

  // Not drawn while deleting for good is off: the list says so in `data-delete-off`.
  // One decorator for the two events: a second `@uion...` on the property would erase the first.
  @uielement("ngx-decaf-button", {
    ...harnessSettingsHeading.secondary,
    color: "danger",
    className: "in-[section:has([data-delete-off])]:hidden!",
    label: "harness.workspaces.archived.deleteAll",
  })
  @uion({ handleClick: () => ArchivedSectionHandler, render: () => ArchivedSectionHandler })
  left!: string;

  @uielement("ngx-decaf-icon", harnessSettingsHeading.refresh)
  @uionclick(() => ArchivedSectionHandler)
  main!: string;
}

/**
 * @description What is listed: `left` the workspace, `main` how many, `right` the search
 * @class ArchivedFilterModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 4)
@model()
export class ArchivedFilterModel extends Model {
  constructor(args: ModelArg<ArchivedFilterModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-select", {
    placeholder: "harness.workspaces.archived.filter",
    required: true,
    disableClear: true,
    col: 1,
  })
  @uionrender(() => ArchivedSectionHandler)
  left!: string;

  @uielement("ngx-decaf-card-description", { content: "", col: 1 })
  @uionrender(() => ArchivedSectionHandler)
  main!: string;

  @uielement("ngx-decaf-input", { type: "search", placeholder: "harness.workspaces.archived.search", col: 2 })
  @uionrender(() => ArchivedSectionHandler)
  right!: string;
}

/**
 * @description Over the list: `top` the heading, `main` the settings, `bottom` the filter line
 * @class ArchivedTopModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class ArchivedTopModel extends Model {
  constructor(args: ModelArg<ArchivedTopModel> = {}) {
    super(args);
  }

  @uislot(ArchivedHeadingModel, { breakpoint: "medium" })
  top!: string;

  @uislot(DcfHarnessSettingsGroupComponent, {
    title: "harness.workspaces.archived.settings",
    settings: WorkspaceSettings,
    fields: ARCHIVED_SETTINGS_FIELDS,
    handler: ArchivedSettingsHandler,
  })
  main!: string;

  @uislot(ArchivedFilterModel, { breakpoint: "medium" })
  bottom!: string;
}

/**
 * @description Archived conversations section of the settings: heading, filter line and list
 * @class ArchivedLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { breakpoint: "medium" })
@model()
export class ArchivedLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfSelectComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfHarnessSettingsGroupComponent,
    DcfHarnessWorkspacesArchivedComponent,
  ];

  constructor(args: ModelArg<ArchivedLayoutModel> = {}) {
    super(args);
  }

  @uislot(ArchivedTopModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessWorkspacesArchivedComponent)
  override main!: string;
}
