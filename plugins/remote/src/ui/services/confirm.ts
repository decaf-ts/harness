/**
 * @module harness-remote/ui/services/confirm
 * @description The question asked before opening a public address: the one of the library.
 */
import { EnvironmentInjector, InjectionToken, inject } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";

/** True when the person confirms the notice; a spec provides its own answer. */
export type RemoteConfirm = (title: string, message: string) => Promise<boolean>;

/** Confirmation of the public-address notice; a spec replaces its answer. */
export const REMOTE_CONFIRM = new InjectionToken<RemoteConfirm>("harness-remote.confirm", {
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
});
