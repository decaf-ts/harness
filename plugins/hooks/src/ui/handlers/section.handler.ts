/**
 * @module harness-hooks/ui/handlers/section.handler
 * @description The buttons beside the title of the hooks section, its scope, its count and its search.
 */
import { computed, signal } from "@angular/core";
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import type { DcfHarnessHooksAdvancedComponent } from "../components/harness-hooks-advanced/harness-hooks-advanced.component";
import type { DcfHarnessHooksSettingsComponent } from "../components/harness-hooks-settings/harness-hooks-settings.component";

/**
 * @description Handler of the refresh (`main`) and new (`right`) buttons, and of the parts of the filter line
 * @class HooksSectionHandler
 * @extends NgxEventHandler
 */
export class HooksSectionHandler extends NgxEventHandler {
  /** The list on screen, which holds the state: a handler member is called on the button, which gives no injector. */
  static readonly list = signal<DcfHarnessHooksSettingsComponent | undefined>(undefined);
  /** The form of the other tab, drawn at the same time: each one tells the other what it changed. */
  static readonly settings = signal<DcfHarnessHooksAdvancedComponent | undefined>(undefined);

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const list = HooksSectionHandler.list();
    if (prop !== "right") await list?.load();
    else if (list?.pluginOn()) list.openForm();
  }

  override async render(component: unknown): Promise<void> {
    const list = HooksSectionHandler.list;
    bindSettingsFilter(component, (injector) => {
      const translate = injector.get(TranslateService);
      return {
        search: (text) => list()?.filter.set(text),
        scope: {
          options: computed(() =>
            (list()?.scopeOptions() ?? []).map(({ value, text }) => ({
              value,
              text: value === "user" ? (translate.instant(text) as string) : text,
            }))
          ),
          value: computed(() => list()?.workspaceId() || "user"),
          pick: (scope) => list()?.selectScope(scope),
        },
        text: () => `${translate.instant("settings.hooks.title")} ${list()?.total() ?? 0}`,
      };
    });
  }
}
