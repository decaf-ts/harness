/**
 * @module app/pages/usage/UsagePage
 * @description Route model of the Usage page.
 * @summary Rendered by the default lazy page through the route's `model` loader: it draws `UsageLayoutModel`, the
 * same layout as the usage section of the settings, so the two places are equal by construction.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { UsageLayoutModel } from "@decaf-ts/harness-usage/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1, { className: "mx-auto w-full max-w-6xl p-4 md:p-6" })
@model()
export class UsagePage extends HarnessPageModel {
  static ngxProviders = [UsageLayoutModel];

  constructor(args: ModelArg<UsagePage> = {}) {
    super(args);
  }

  /** The same layout as the usage section of the settings: the two places are equal by construction. */
  @uislot(UsageLayoutModel, { breakpoint: "medium" })
  override main!: string;
}
