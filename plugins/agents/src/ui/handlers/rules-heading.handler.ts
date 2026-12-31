/**
 * @module harness-agents/ui/handlers/rules-heading.handler
 * @description The New rule button over the rules tab.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";

/**
 * @description Handler of the New rule button (`right`)
 * @summary A handler member is called on the button, which gives no injector: the rules screen
 * registers itself here while it is drawn.
 * @class AgentsRulesHeadingHandler
 * @extends NgxEventHandler
 */
export class AgentsRulesHeadingHandler extends NgxEventHandler {
  static state?: { openCreate: () => void };

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    if (prop === "right") AgentsRulesHeadingHandler.state?.openCreate();
  }
}
