/**
 * @module app/pages/desktop-panel/DesktopPanelPage
 * @description Route model of the desktop panel page.
 * @summary Rendered with no menu and no header by the route `/desktop/panel`: the page is the
 * desktop panel of the voice plugin, which takes the whole body.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfHarnessVoicePanelComponent } from "@decaf-ts/harness-voice/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class DesktopPanelPage extends HarnessPageModel {
  static ngxProviders = [DcfHarnessVoicePanelComponent];

  constructor(args: ModelArg<DesktopPanelPage> = {}) {
    super(args);
  }

  @uislot(DcfHarnessVoicePanelComponent)
  override main!: string;
}
