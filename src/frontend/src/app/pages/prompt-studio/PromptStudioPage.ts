/**
 * @module app/pages/prompt-studio/PromptStudioPage
 * @description Route model of the Prompt Studio page.
 * @summary Rendered by the default lazy page through the route's `model` loader: the workspace of
 * the prompt-studio plugin in `main`. The route guard keeps a turned-off plugin from opening it.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfHarnessPromptStudioWorkspaceComponent } from "@decaf-ts/harness-prompt-studio/ui";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class PromptStudioPage extends HarnessPageModel {
  static ngxProviders = [DcfHarnessPromptStudioWorkspaceComponent];

  constructor(args: ModelArg<PromptStudioPage> = {}) {
    super(args);
  }

  @uislot(DcfHarnessPromptStudioWorkspaceComponent)
  override main!: string;
}
