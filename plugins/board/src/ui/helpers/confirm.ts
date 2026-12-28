/**
 * @module harness-ui/board/helpers/confirm
 * @description The library confirmation of a task cancellation.
 */
import { InjectionToken, type EnvironmentInjector } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";
import type { TranslateService } from "@ngx-translate/core";

/**
 * @description Ask the person before cancelling a task.
 * @param {TranslateService} translate - the translation service.
 * @param {EnvironmentInjector} injector - the injector of the board page.
 * @return {Promise<boolean>} true when the person confirmed.
 */
export async function confirmBoardCancel(
  translate: TranslateService,
  injector: EnvironmentInjector
): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant("harness.board.action.cancel"),
      message: translate.instant("harness.board.cancel.question"),
      translatable: false,
      role: "delete",
      buttonColor: "error",
    } as unknown as Parameters<typeof presentModalConfirm>[0],
    undefined,
    injector
  );
  await modal.present();
  const { role } = await modal.onDidDismiss();
  return role === "confirm";
}

/** Injection token of the cancellation question, overridden in tests. */
export const HARNESS_BOARD_CONFIRM = new InjectionToken<
  (translate: TranslateService, injector: EnvironmentInjector) => Promise<boolean>
>("HARNESS_BOARD_CONFIRM", {
  providedIn: "root",
  factory: () => confirmBoardCancel,
});
