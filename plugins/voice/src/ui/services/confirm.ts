/**
 * @module harness-voice/ui/services/confirm
 * @description The confirmation of a removal: the one of the library.
 */
import { EnvironmentInjector, InjectionToken, inject } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";

/** True when the user confirms; a spec provides its own answer. */
export const VOICE_CONFIRM = new InjectionToken<(title: string, message: string) => Promise<boolean>>(
  "harness-voice.confirm",
  {
    providedIn: "root",
    factory: () => {
      const injector = inject(EnvironmentInjector);
      return async (title, message) => {
        const modal = await presentModalConfirm(
          { title, message, translatable: false, role: "delete", buttonColor: "error" } as unknown as Parameters<
            typeof presentModalConfirm
          >[0],
          undefined,
          injector
        );
        await modal.present();
        return (await modal.onDidDismiss()).role === "confirm";
      };
    },
  }
);
