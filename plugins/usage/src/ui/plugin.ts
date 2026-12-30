/**
 * @module harness-usage/ui/plugin
 * @description The usage plugin in the browser.
 */
import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { getNgxToast } from "@decaf-ts/for-angular";
import type { BudgetNotice } from "@decaf-ts/harness/shared";
import { HarnessPlugin, DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { UsageInfoAccountPanel, UsageOrchestrationPanel } from "./panels";

/**
 * @description The usage section of the settings, the account of the session info box, the view Usage of the orchestration page and the texts of the screens
 * @summary Its section `usage` draws the same screens as the page `/usage` of the application, a route of the side menu. While the plugin is on, a
 * budget alert shows a toast: `warn` for `warning` and `error` for `hard-stop`, with the texts of `harness.ai.usage.alert.*`.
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

  /**
   * Shows a toast for each budget alert and leaves the page when turned off with it open.
   * @return {void}
   */
  override start(): void {
    const router = inject(Router);
    const notices = inject(DcfHarnessNoticesService);
    const translate = inject(TranslateService);
    const stopAlerts = notices.onNotice((notice) => {
      if (notice.type !== "budget") return;
      const text = budgetAlertText(notice, (key, params) => translate.instant(key, params));
      if (notice.state === "warning") void getNgxToast().warn(text);
      else void getNgxToast().error(text);
    });
    inject(DestroyRef).onDestroy(() => {
      stopAlerts();
      if (/^\/usage(?:[?#]|$)/.test(router.url)) void router.navigateByUrl("/home");
    });
  }
}

/**
 * The text of a budget alert: the translated project name (`All projects` for the installation) and the warning, reached or asking sentence.
 * @param {BudgetNotice} notice - the alert notice.
 * @param {(key: string, params?: Record<string, unknown>) => string} translate - the translator of the page.
 * @return {string} the text of the toast.
 */
function budgetAlertText(
  notice: BudgetNotice,
  translate: (key: string, params?: Record<string, unknown>) => string
): string {
  const name = notice.scope === "company" ? translate("harness.ai.usage.alert.company") : notice.name;
  const key =
    notice.state === "warning"
      ? "harness.ai.usage.alert.warning"
      : notice.ask
        ? "harness.ai.usage.alert.asks"
        : "harness.ai.usage.alert.reached";
  return translate(key, { name });
}
