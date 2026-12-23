/**
 * @module harness-providers/ui/layout/ProvidersLayoutModel
 * @description Layout of the providers section of the settings.
 * @summary Two positions of the body: the form, which is the model
 * `CustomProvider` with its handler, and the registered providers under it.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import {
  DcfCrudFieldComponent,
  DcfRendererComponent,
  DcfSectionComponent,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsFormComponent,
  DcfHarnessSettingsItemComponent,
} from "@decaf-ts/harness-settings/ui";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessProvidersListComponent } from "../components/list/list.component";
import { DcfHarnessProvidersModelsComponent } from "../components/models/models.component";
import { PROVIDER_FORM } from "../handlers/form.handler";

@uilayout("ngx-decaf-section", true, 1, { body: "blank" })
@model()
export class ProvidersLayoutModel extends HarnessLayoutModel {
  static ngxProviders = [
    DcfSectionComponent,
    DcfCrudFieldComponent,
    DcfHarnessSettingsFormComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessProvidersListComponent,
    DcfHarnessProvidersModelsComponent,
  ];

  constructor(args: ModelArg<ProvidersLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfRendererComponent, "main", PROVIDER_FORM)
  override main!: string;

  // Declared as body: the slot `bottom` is the bottom region of the shell, outside the settings.
  @uislot(DcfHarnessProvidersListComponent, "main")
  override bottom!: string;
}
