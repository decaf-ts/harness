/**
 * @module harness-commands/ui/handlers/heading.handler
 * @description The three buttons beside the title of the commands section.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessCommandsService } from "../services/state.service";

/**
 * @description Handler of the import (`left`), refresh (`main`) and new (`right`) buttons
 * @summary A handler member is called on the button, which gives no injector: the list of the same
 * section hands the service over when it is drawn.
 * @class CommandsHeadingHandler
 * @extends NgxEventHandler
 */
export class CommandsHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessCommandsService;

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const state = CommandsHeadingHandler.state;
    if (prop === "left") state?.openImport();
    else if (prop === "right") state?.openNew();
    else await state?.load();
  }
}
