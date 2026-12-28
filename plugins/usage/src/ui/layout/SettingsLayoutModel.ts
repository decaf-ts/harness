/**
 * @module harness-usage/ui/layout/UsageLayoutModel
 * @description The usage section of the settings: the two screens that `/usage` draws.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessUsageScreensComponent } from "../components/screens/screens.component";

/**
 * @description Usage section: `main` the attribution and summary screens
 * @class UsageLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank" })
@model()
export class UsageLayoutModel extends HarnessLayoutModel {
  static ngxProviders = [DcfHarnessUsageScreensComponent];

  constructor(args: ModelArg<UsageLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessUsageScreensComponent)
  override main!: string;
}
