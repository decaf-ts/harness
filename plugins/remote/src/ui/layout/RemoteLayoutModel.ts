/**
 * @module harness-remote/ui/layout/RemoteLayoutModel
 * @description Layout of the remote control section of the settings.
 * @summary `top` the title, its description and, at the right, the state with its main action; `main` the alerts and
 * cards, which one component draws so that a hidden card leaves no space; `bottom` what a device can do.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfCardDescriptionComponent, DcfCardTitleComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessRemoteAboutComponent } from "../components/about/about.component";
import { DcfHarnessRemoteSectionComponent } from "../components/section/section.component";
import { DcfHarnessRemoteStatusComponent } from "../components/status/status.component";

/** The title of the section, the state with its action at the right, and one line of what it does. */
@uilayout("ngx-decaf-section", true)
@model()
export class RemoteHeadingModel extends Model {
  constructor(args: ModelArg<RemoteHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "remote.settings.title" })
  top!: string;

  @uislot(DcfHarnessRemoteStatusComponent, { col: "auto", row: 1 })
  right!: string;

  @uielement("ngx-decaf-card-description", {
    content: "remote.settings.description",
    translatable: true,
    col: "full",
    row: 2,
  })
  bottom!: string;
}

/**
 * @description Remote control section of the settings
 * @class RemoteLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class RemoteLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCardTitleComponent,
    DcfCardDescriptionComponent,
    DcfHarnessRemoteStatusComponent,
    DcfHarnessRemoteSectionComponent,
    DcfHarnessRemoteAboutComponent,
  ];

  constructor(args: ModelArg<RemoteLayoutModel> = {}) {
    super(args);
  }

  @uislot(RemoteHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessRemoteSectionComponent)
  override main!: string;

  @uislot(DcfHarnessRemoteAboutComponent)
  override bottom!: string;
}
