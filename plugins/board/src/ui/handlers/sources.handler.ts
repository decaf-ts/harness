/**
 * @module harness-board/ui/handlers/sources.handler
 * @description The buttons and the scope line over the board sources of Settings, Board sources.
 */
import { type Injector, effect } from "@angular/core";
import { DcfButtonComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessBoardSourcesService } from "../services/sources.service";

/**
 * @description Handler of the test and save buttons and of the scope and last-sync line
 * @summary A handler member is called on the button, which gives no injector: the screen of the same
 * section hands the service over when it is drawn.
 * @class BoardSourcesHandler
 * @extends NgxEventHandler
 */
export class BoardSourcesHandler extends NgxEventHandler {
  static state?: DcfHarnessBoardSourcesService;
  private static readonly bound = new WeakSet<DcfButtonComponent>();
  private static pending: { component: DcfButtonComponent; name: string }[] = [];

  /** Binds the buttons drawn before the screen handed the state over. */
  static flush(): void {
    const state = this.state;
    if (!state) return;
    const waiting = this.pending.splice(0);
    for (const { component, name } of waiting) this.bindButton(component, name, state);
  }

  private static bindButton(component: DcfButtonComponent, name: string, state: DcfHarnessBoardSourcesService): void {
    if (this.bound.has(component)) return;
    this.bound.add(component);
    const { injector } = state;
    const ref = effect(
      () => {
        component.disabled.set(
          name === "left" ? !state.canTest() || state.busy() : !state.dirty() || state.busy()
        );
      },
      { injector }
    );
    state.onLeave(() => ref.destroy());
  }

  override async handleClick(component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const state =
      (component as { injector?: Injector } | null)?.injector?.get(DcfHarnessBoardSourcesService) ??
      BoardSourcesHandler.state;
    if (prop === "left") await state?.test();
    else if (prop === "right") await state?.save();
  }

  override async render(component: unknown, name?: unknown): Promise<void> {
    if (component instanceof DcfButtonComponent) {
      if (name !== "left" && name !== "right") return;
      const state = BoardSourcesHandler.state;
      if (!state) {
        BoardSourcesHandler.pending.push({ component, name });
        return;
      }
      BoardSourcesHandler.bindButton(component, name, state);
      return;
    }
    bindSettingsFilter(component, (injector) => {
      const state = injector.get(DcfHarnessBoardSourcesService);
      const translate = injector.get(TranslateService);
      return {
        scope: {
          options: state.scopeOptions,
          value: state.scope,
          pick: (scope) => state.setScope(scope),
        },
        text: () => state.lastSyncText() || translate.instant("harness.board.sources.never"),
      };
    });
  }
}
