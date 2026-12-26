/**
 * @module harness-remote/ui/layout/RemoteLayoutModel
 * @description Layout of the remote control section of the settings.
 * @summary `top` the title and its description, `main` the panel that draws the
 * state, the devices, the requests and their buttons.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfCardDescriptionComponent, DcfCardTitleComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessRemotePanelComponent } from "../components/panel/panel.component";

/** The title of the section and one line of what it does. */
@uilayout("ngx-decaf-section", 1)
@model()
export class RemoteHeadingModel extends Model {
  constructor(args: ModelArg<RemoteHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "remote.settings.title" })
  top!: string;

  @uielement("ngx-decaf-card-description", { content: "remote.settings.description", translatable: true })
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
  /** Read by the settings page: the section draws its own title and card. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCardTitleComponent,
    DcfCardDescriptionComponent,
    DcfHarnessRemotePanelComponent,
  ];

  constructor(args: ModelArg<RemoteLayoutModel> = {}) {
    super(args);
  }

  @uislot(RemoteHeadingModel, { breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessRemotePanelComponent, { breakpoint: "medium" })
  override main!: string;
}
