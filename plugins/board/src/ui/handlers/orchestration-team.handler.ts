/**
 * @module harness-board/ui/handlers/orchestration-team
 * @description The team selector of the orchestration page, off while an orchestration is open.
 */
import { effect, type Injector } from "@angular/core";
import {
  DcfCardDescriptionComponent,
  DcfSelectComponent,
  NgxEventHandler,
} from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import type { DcfHarnessBoardOrchestrationService } from "../services/orchestration.service";

/**
 * @description Handler of the team selector and the model line of the lead
 * @class OrchestrationTeamHandler
 * @extends NgxEventHandler
 */
export class OrchestrationTeamHandler extends NgxEventHandler {
  static state?: DcfHarnessBoardOrchestrationService;

  override async render(component: unknown): Promise<void> {
    const state = OrchestrationTeamHandler.state;
    if (!state) return;
    if (component instanceof DcfCardDescriptionComponent) {
      bindSettingsFilter(component, () => ({
        text: (position) => (position === "main" ? state.leadModelText() : ""),
      }));
      return;
    }
    if (!(component instanceof DcfSelectComponent)) return;
    let injector: Injector | undefined;
    bindSettingsFilter(component, (partInjector) => {
      injector = partInjector;
      return {
        scope: {
          options: state.teams,
          value: state.team,
          pick: (id) => state.pickTeam(id),
        },
      };
    });
    // The select takes no writable `disabled`: its input is written through the reference of the render session.
    const ref = component.session()?.componentRefs.find(({ instance }) => instance === component);
    if (injector) effect(() => ref?.setInput("disabled", state.open() !== null), { injector });
  }
}
