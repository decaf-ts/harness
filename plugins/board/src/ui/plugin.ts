/**
 * @module harness-board/ui/plugin
 * @description The board plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/**
 * @description The board plugin: the texts of the board screen and its orchestration page.
 * @summary The page `/orchestration/:workspaceId` is a route of the application; turning the plugin
 * off leaves it when it is open.
 * @class BoardPlugin
 * @extends HarnessPlugin
 */
export class BoardPlugin extends HarnessPlugin {
  readonly id = "board";
  override readonly texts = { en, pt };

  /** Turned off with its page open, the plugin leaves it: the guard of the route only sees who enters. */
  override start(): void {
    const router = inject(Router);
    inject(DestroyRef).onDestroy(() => {
      if (/^\/orchestration(?:[/?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}
