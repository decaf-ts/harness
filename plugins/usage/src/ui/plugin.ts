/**
 * @module harness-usage/ui/plugin
 * @description The usage plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { UsageInfoAccountPanel, UsageProvidersPanel } from "./panels";

/**
 * @description The tab in the providers settings, the account of the session info box and the texts of the screens
 * @summary It has no section of its own in the settings. The page `/usage` is a route of the application.
 * @class UsagePlugin
 * @extends HarnessPlugin
 */
export class UsagePlugin extends HarnessPlugin {
  readonly id = "usage";
  override readonly texts = { en, pt };
  override readonly panels = [UsageProvidersPanel, UsageInfoAccountPanel];

  /** Turned off with its page open, the plugin leaves it: the guard of the route only sees who enters. */
  override start(): void {
    const router = inject(Router);
    inject(DestroyRef).onDestroy(() => {
      if (/^\/usage(?:[?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}
