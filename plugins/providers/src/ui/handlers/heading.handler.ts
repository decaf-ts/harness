/**
 * @module harness-providers/ui/handlers/heading.handler
 * @description The two buttons over the frame of the providers section.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessProvidersService } from "../services/providers.service";

/**
 * @description Handler of the refresh (`main`) and add (`right`) buttons
 * @summary A handler member is called on the button, which gives no injector: the list of the same
 * section hands the service over when it is drawn.
 * @class ProvidersHeadingHandler
 * @extends NgxEventHandler
 */
export class ProvidersHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessProvidersService;

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    if (prop === "right") ProvidersHeadingHandler.state?.add();
    else await ProvidersHeadingHandler.state?.load();
  }
}
