/**
 * @module harness-providers/cli/ui/directives/cli.directive
 * @description Gives the parts of the providers section the state of the CLIs.
 */
import { Directive } from "@angular/core";
import { PROVIDERS_STATE } from "../../../ui/services/state";
import { DcfHarnessProvidersCliService } from "../services/cli.service";

/**
 * @description State of the CLIs for what is drawn under the element
 * @summary Put on the renderer of the layout of the tab: its list, header and models then read
 * `DcfHarnessProvidersCliService` instead of the providers by key.
 * @class DcfHarnessProvidersCliDirective
 * @category Harness UI
 */
@Directive({
  selector: "[dcfHarnessProvidersCli]",
  standalone: true,
  providers: [{ provide: PROVIDERS_STATE, useExisting: DcfHarnessProvidersCliService }],
})
export class DcfHarnessProvidersCliDirective {}
