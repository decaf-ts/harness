/**
 * @module harness-commands/ui/helpers/confirm
 * @description The library confirmation of a delete of a command file.
 */
import type { EnvironmentInjector } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";
import type { TranslateService } from "@ngx-translate/core";

/** True when the user confirms. */
export async function confirmCommandDelete(
  translate: TranslateService,
  injector: EnvironmentInjector,
  linked?: boolean
): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant("settings.commands.delete"),
      message: translate.instant(`settings.commands.${linked ? "deleteLinkConfirm" : "deleteConfirm"}`),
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
