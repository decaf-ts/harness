/**
 * @module harness-providers/ui/layout/ProvidersLayoutModel
 * @description Layout of the providers section of the settings.
 * @summary One position of the body, the providers screen: the list on the left and, for the
 * selected provider, its header, the model `CustomProvider` as a form and its models. The section
 * brings its own card, so the settings page draws none.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import {
  DcfCrudFieldComponent,
  DcfPasswordFieldComponent,
  DcfSectionComponent,
} from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessProvidersListComponent } from "../components/list/list.component";

/**
 * @description Providers section
 * @class ProvidersLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", true, 1, { body: "blank" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and card. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCrudFieldComponent,
    DcfPasswordFieldComponent,
    DcfHarnessProvidersListComponent,
  ];

  constructor(args: ModelArg<ProvidersLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersListComponent, "main")
  override main!: string;
}
