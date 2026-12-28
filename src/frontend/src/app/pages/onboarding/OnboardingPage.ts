/**
 * @module app/pages/onboarding/OnboardingPage
 * @description Route model of the first-run onboarding page.
 * @summary Rendered by the default lazy page through the route's `model` loader, with no menu and no header:
 * the page is the window of the core plugin, which takes the whole body.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfHarnessOnboardingComponent } from "@decaf-ts/harness-core/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1, { body: "blank" })
@model()
export class OnboardingPage extends HarnessPageModel {
  static ngxProviders = [DcfHarnessOnboardingComponent];

  constructor(args: ModelArg<OnboardingPage> = {}) {
    super(args);
  }

  @uislot(DcfHarnessOnboardingComponent)
  override main!: string;
}
