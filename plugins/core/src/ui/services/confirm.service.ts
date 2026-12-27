/**
 * @module harness-core/ui/services/confirm
 * @description The library confirmation asked when a screen would lose what the person typed.
 */
import { EnvironmentInjector, Injectable, inject } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";

/**
 * @description Discard question of the core
 * @summary The one call to `presentModalConfirm` for a screen that discards unsaved input; tests can replace it.
 * @class DcfHarnessConfirmService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessConfirmService {
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);

  /**
   * @description Ask whether the person accepts losing what was typed
   * @return {Promise<boolean>} true when the person accepts.
   * @method
   */
  async discard(): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.discard.title"),
        message: this.translate.instant("harness.discard.message"),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }
}
