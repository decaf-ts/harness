/**
 * @module harness-board/ui/handlers/orchestration-waiting
 * @description The waiting count button of the orchestration page top bar.
 */
import { effect, signal } from "@angular/core";
import { DcfButtonComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import type { DcfHarnessBoardOrchestrationService } from "../services/orchestration.service";

/**
 * @description Handler of the waiting count button (`right` of the team line)
 * @summary Gives the text of the count and turns the button off when nothing waits; a click goes
 * to the next task that waits.
 * @class OrchestrationWaitingHandler
 * @extends NgxEventHandler
 */
export class OrchestrationWaitingHandler extends NgxEventHandler {
  static state?: DcfHarnessBoardOrchestrationService;

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    if (prop === "right") OrchestrationWaitingHandler.state?.openNextWaiting();
  }

  override async render(component: unknown, name?: unknown): Promise<void> {
    const state = OrchestrationWaitingHandler.state;
    if (!state || name !== "right" || !(component instanceof DcfButtonComponent)) return;
    // The button has no writable label input and the render hook has only the instance:
    // the label signal is replaced so the template reads the count of the state.
    const label = signal(state.waitingText());
    (component as unknown as { label: () => string }).label = label;
    const text = effect(() => label.set(state.waitingText()), { injector: state.injector });
    const off = effect(() => component.disabled.set(state.waitingTasks().length === 0), {
      injector: state.injector,
    });
    state.onLeave(() => {
      text.destroy();
      off.destroy();
    });
  }
}
