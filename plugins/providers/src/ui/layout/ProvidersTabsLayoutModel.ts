/**
 * @module harness-providers/ui/layout/ProvidersTabsLayoutModel
 * @description The providers section of the settings, with its tabs.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessProvidersTabsComponent } from "../components/tabs/tabs.component";

/**
 * @description Providers section: `main` the tabs, whose first one is `ProvidersLayoutModel`
 * @class ProvidersTabsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank" })
@model()
export class ProvidersTabsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: each tab draws its own title and frame. */
  static readonly ownCard = true;
  static ngxProviders = [DcfHarnessProvidersTabsComponent];

  constructor(args: ModelArg<ProvidersTabsLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersTabsComponent)
  override main!: string;
}
