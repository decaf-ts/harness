/**
 * @module harness-board/ui/handlers/orchestration-heading
 * @description The title line of the orchestration page: Open in the Workspace (`left`) and New orchestration (`right`).
 */
import { effect } from "@angular/core";
import { DcfButtonComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessBoardOrchestrationService } from "../services/orchestration.service";

/**
 * @description Handler of Open in the Workspace (`left`) and New orchestration (`right`)
 * @summary A handler member is called on the button, which gives no injector: the page service hands
 * itself over when the views are made.
 * @class OrchestrationHeadingHandler
 * @extends NgxEventHandler
 */
export class OrchestrationHeadingHandler extends NgxEventHandler {
  static state?: DcfHarnessBoardOrchestrationService;

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const state = OrchestrationHeadingHandler.state;
    if (prop === "left") state?.openWorkspace();
    else if (prop === "right") state?.newOrchestration();
  }

  override async render(component: unknown, name?: unknown): Promise<void> {
    const state = OrchestrationHeadingHandler.state;
    if (!state || name !== "left" || !(component instanceof DcfButtonComponent)) return;
    const ref = effect(() => component.disabled.set(state.open() === null), { injector: state.injector });
    state.onLeave(() => ref.destroy());
  }
}
