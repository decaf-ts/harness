/**
 * @module harness-agents/ui/handlers/heading.handler
 * @description The New agent button over the lists of the agents section.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessAgentsService } from "../services/agents.service";

/**
 * @description Handler of the New agent button (`right`)
 * @summary A handler member is called on the button, which gives no injector: the list of the same
 * section hands the service over when it is drawn.
 * @class AgentsHeadingHandler
 * @extends NgxEventHandler
 */
export class AgentsHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessAgentsService;

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    if (prop === "right") AgentsHeadingHandler.state?.openCreate();
  }
}
