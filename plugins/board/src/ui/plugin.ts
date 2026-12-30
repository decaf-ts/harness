/**
 * @module harness-board/ui/plugin
 * @description The board plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin, registerPanelSlots } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { DcfHarnessBoardWaitingNoticesService } from "./services/waiting-notices.service";
import { BOARD_SLOTS } from "./slots";

/**
 * @description The board plugin: the texts of the board screen and its orchestration page.
 * @summary The page `/orchestration/:workspaceId` is a route of the application; turning the plugin
 * off leaves it when it is open. While it is on, the drawer takes the read-only conversation
 * other plugins give to the slot `orchestration.conversation`, and the waiting notices hold in
 * every page of the application.
 * @class BoardPlugin
 * @extends HarnessPlugin
 */
export class BoardPlugin extends HarnessPlugin {
  readonly id = "board";
  override readonly texts = { en, pt };
  override readonly providers = [DcfHarnessBoardWaitingNoticesService];

  /** Turned off with its page open, the plugin leaves it: the guard of the route only sees who enters. */
  override start(): void {
    const router = inject(Router);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(registerPanelSlots(BOARD_SLOTS));
    destroyRef.onDestroy(inject(DcfHarnessBoardWaitingNoticesService).start());
    destroyRef.onDestroy(() => {
      if (/^\/orchestration(?:[/?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}
