/**
 * @module harness-ui/workflow/harness-workflow-canvas/confirm
 * @description Confirmation asked before a published workflow version replaces the draft.
 */
import { InjectionToken, type EnvironmentInjector } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";
import type { TranslateService } from "@ngx-translate/core";

/**
 * @description Ask before restoring a published version over the draft.
 * @summary Uses the library confirmation with `harness.workflow.versions.question`
 * interpolated with the revision; the role `confirm` accepts.
 * @param {TranslateService} translate - service resolving the question texts.
 * @param {EnvironmentInjector} injector - injector of the screen.
 * @param {number} revision - published revision being restored.
 * @return {Promise<boolean>} true when the person confirmed.
 * @function confirmWorkflowRestore
 * @category Harness UI
 * @memberOf module:harness-ui/workflow/harness-workflow-canvas
 */
export async function confirmWorkflowRestore(
  translate: TranslateService,
  injector: EnvironmentInjector,
  revision: number
): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant("harness.workflow.versions.menu"),
      message: translate.instant("harness.workflow.versions.question", { n: revision }),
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

/** Injection token of the version restore question, overridden in tests. */
export const HARNESS_WORKFLOW_CONFIRM = new InjectionToken<
  (translate: TranslateService, injector: EnvironmentInjector, revision: number) => Promise<boolean>
>("HARNESS_WORKFLOW_CONFIRM", {
  providedIn: "root",
  factory: () => confirmWorkflowRestore,
});
