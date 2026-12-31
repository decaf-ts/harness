/**
 * @module harness-ui/board/helpers/confirm
 * @description The library confirmation of a task cancellation.
 */
import { InjectionToken, type EnvironmentInjector } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";
import type { TranslateService } from "@ngx-translate/core";

/** Question of a board confirmation, by translation keys. */
export interface BoardConfirmQuestion {
  /** Key of the title of the question. */
  readonly titleKey: string;
  /** Key of the message of the question. */
  readonly messageKey: string;
  /** Parameters given to both texts. */
  readonly params?: Record<string, unknown>;
  /** Role of the confirming button; `delete` when absent. */
  readonly role?: string;
  /** Colour of the confirming button; `error` when absent. */
  readonly buttonColor?: string;
}

/**
 * @description Ask the person before cancelling a task, or before another board action.
 * @param {TranslateService} translate - the translation service.
 * @param {EnvironmentInjector} injector - the injector of the board page.
 * @param {BoardConfirmQuestion} [question] - keys and parameters of another question; the cancellation question when absent.
 * @return {Promise<boolean>} true when the person confirmed.
 */
export async function confirmBoardCancel(
  translate: TranslateService,
  injector: EnvironmentInjector,
  question?: BoardConfirmQuestion
): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant(
        question?.titleKey ?? "harness.board.action.cancel",
        question?.params
      ),
      message: translate.instant(
        question?.messageKey ?? "harness.board.cancel.question",
        question?.params
      ),
      translatable: false,
      role: question?.role ?? "delete",
      buttonColor: question?.buttonColor ?? "error",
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
  (
    translate: TranslateService,
    injector: EnvironmentInjector,
    question?: BoardConfirmQuestion
  ) => Promise<boolean>
>("HARNESS_BOARD_CONFIRM", {
  providedIn: "root",
  factory: () => confirmBoardCancel,
});

/**
 * @description Ask the person before finishing a task without waiting for its pull request.
 * @param {TranslateService} translate - the translation service.
 * @param {EnvironmentInjector} injector - the injector of the board page.
 * @return {Promise<boolean>} true when the person confirmed.
 */
export async function confirmPullRequestFinish(
  translate: TranslateService,
  injector: EnvironmentInjector
): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant("harness.board.pr.finish"),
      message: translate.instant("harness.board.pr.finishQuestion"),
      translatable: false,
      role: "confirm",
      buttonColor: "primary",
    } as unknown as Parameters<typeof presentModalConfirm>[0],
    undefined,
    injector
  );
  await modal.present();
  const { role } = await modal.onDidDismiss();
  return role === "confirm";
}

/** Injection token of the pull request finish question, overridden in tests. */
export const HARNESS_BOARD_PR_FINISH = new InjectionToken<
  (translate: TranslateService, injector: EnvironmentInjector) => Promise<boolean>
>("HARNESS_BOARD_PR_FINISH", {
  providedIn: "root",
  factory: () => confirmPullRequestFinish,
});

/**
 * @description Ask the person before deleting a board column.
 * @param {TranslateService} translate - the translation service.
 * @param {EnvironmentInjector} injector - the injector of the columns screen.
 * @param {string} name - the name of the column.
 * @return {Promise<boolean>} true when the person confirmed.
 */
export async function confirmBoardColumnDelete(
  translate: TranslateService,
  injector: EnvironmentInjector,
  name: string
): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant("harness.board.settings.delete"),
      message: translate.instant("harness.board.settings.deleteQuestion", { name }),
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

/** Injection token of the board column delete question, overridden in tests. */
export const HARNESS_BOARD_COLUMN_CONFIRM = new InjectionToken<
  (translate: TranslateService, injector: EnvironmentInjector, name: string) => Promise<boolean>
>("HARNESS_BOARD_COLUMN_CONFIRM", {
  providedIn: "root",
  factory: () => confirmBoardColumnDelete,
});
