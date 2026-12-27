/**
 * @module harness-agents/ui/helpers/confirm
 * @description The library confirmation asked when a window with changes is closed.
 */
import type { EnvironmentInjector } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";
import type { TranslateService } from "@ngx-translate/core";

/**
 * @description Ask before losing what a window holds
 * @param {TranslateService} translate - the language of the page.
 * @param {EnvironmentInjector} injector - injector that presents the question.
 * @return {Promise<boolean>} true when the person accepts losing the changes.
 * @function confirmDiscard
 */
export async function confirmDiscard(translate: TranslateService, injector: EnvironmentInjector): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant("agents.window.discardTitle"),
      message: translate.instant("agents.window.discard"),
      translatable: false,
      role: "delete",
      buttonColor: "error",
    } as unknown as Parameters<typeof presentModalConfirm>[0],
    undefined,
    injector
  );
  await modal.present();
  return (await modal.onDidDismiss()).role === "confirm";
}
