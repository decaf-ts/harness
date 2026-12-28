/**
 * @module app/pages/usage/UsagePage
 * @description Route model of the Usage page.
 * @summary Rendered by the default lazy page through the route's `model` loader: the title in `top` and, in `main`,
 * the screens of the usage plugin, the same component its tab of the providers settings draws.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { DcfHarnessUsageScreensComponent } from "@decaf-ts/harness-usage/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1, { body: "blank", className: "mx-auto w-full max-w-6xl p-4 md:p-6" })
@model()
export class UsagePage extends HarnessPageModel {
  static ngxProviders = [DcfHarnessUsageScreensComponent];

  constructor(args: ModelArg<UsagePage> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "harness.ai.usage.title", translatable: true, ariaLevel: "1" })
  @uilayoutprop("full", 1)
  override top!: string;

  @uislot(DcfHarnessUsageScreensComponent)
  override main!: string;
}
