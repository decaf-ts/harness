/**
 * @module harness-board/ui/plugin
 * @description The board plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin, registerPanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { DcfHarnessBoardWaitingNoticesService } from "./services/waiting-notices.service";
import { BOARD_SLOTS } from "./slots";

/**
 * @description The board plugin: the texts of the board screen, its orchestration page and its settings.
 * @summary The page `/orchestration/:workspaceId` is a route of the application; turning the plugin
 * off leaves it when it is open. While it is on, the drawer takes the read-only conversation
 * other plugins give to the slot `orchestration.conversation`, and the waiting notices hold in
 * every page of the application. Its settings section draws the columns of the board.
 * @class BoardPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "board.settings", pluginId: "board", slot: "sidebar.settings", title: "harness.board.settings.menu", order: 30 })
export class BoardPlugin extends HarnessPlugin {
  readonly id = "board";
  override readonly settingsGroup = "agents";
  override readonly texts = { en, pt };
  override readonly providers = [DcfHarnessBoardWaitingNoticesService];
  override readonly layout = () => import("./layout/BoardLayoutModel").then((m) => m.BoardLayoutModel);
  override readonly sections = [
    {
      key: "board-sources",
      title: "harness.board.sources.menu",
      order: 31,
      group: "agents" as const,
      layout: () => import("./layout/BoardSourcesLayoutModel").then((m) => m.BoardSourcesLayoutModel),
    },
  ];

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
