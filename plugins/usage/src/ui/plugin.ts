/**
 * @module harness-usage/ui/plugin
 * @description The usage plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { UsageInfoAccountPanel, UsageOrchestrationPanel } from "./panels";

/**
 * @description The usage section of the settings, the account of the session info box, the view Usage of the orchestration page and the texts of the screens
 * @summary Its section `usage` draws the same screens as the page `/usage` of the application, a route of the side menu.
 * @class UsagePlugin
 * @extends HarnessPlugin
 */
export class UsagePlugin extends HarnessPlugin {
  readonly id = "usage";
  override readonly settingsGroup = "data";
  override readonly texts = { en, pt };
  override readonly panels = [UsageInfoAccountPanel, UsageOrchestrationPanel];
  override readonly sections = [
    {
      key: "usage",
      title: "settings.menu.usage",
      icon: "ti-chart-bar",
      order: 10,
      group: "data" as const,
      layout: () => import("./layout/SettingsLayoutModel").then((m) => m.UsageLayoutModel),
    },
  ];

  /** Turned off with its page open, the plugin leaves it: the guard of the route only sees who enters. */
  override start(): void {
    const router = inject(Router);
    inject(DestroyRef).onDestroy(() => {
      if (/^\/usage(?:[?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}
