/**
 * @module harness-workspaces/ui/handlers/checks-section
 * @description The Suggest, Refresh and Add check buttons over the checks section, and the workspace filter and the
 * count of its filter line.
 */
import { computed, signal } from "@angular/core";
import { DcfButtonComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import type { DcfHarnessWorkspacesChecksComponent } from "../components/checks/checks.component";

/**
 * @description Handler of the Suggest (`left`), Refresh (`main`) and Add check (`right`) buttons, and of the parts of
 * the filter line
 * @class ChecksSectionHandler
 * @extends NgxEventHandler
 */
export class ChecksSectionHandler extends NgxEventHandler {
  /** The checks on screen, which hold the state: a handler member is called on the button, which gives no injector. */
  static readonly list = signal<DcfHarnessWorkspacesChecksComponent | undefined>(undefined);
  /** The Suggest button, which the list turns on and off. */
  static readonly suggestButton = signal<DcfButtonComponent | undefined>(undefined);
  /** The Add check button, which the list turns on and off. */
  static readonly addButton = signal<DcfButtonComponent | undefined>(undefined);

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const list = ChecksSectionHandler.list();
    if (prop === "left") list?.openSuggest();
    else if (prop === "right") list?.openAdd();
    else list?.refresh();
  }

  override async render(component: unknown): Promise<void> {
    if (component instanceof DcfButtonComponent) {
      const label = component.label();
      if (label === "harness.workspaces.checks.suggest") ChecksSectionHandler.suggestButton.set(component);
      else if (label === "harness.workspaces.checks.add") ChecksSectionHandler.addButton.set(component);
      return;
    }
    bindSettingsFilter(component, (injector) => {
      const translate = injector.get(TranslateService);
      return {
        scope: {
          options: computed(() => ChecksSectionHandler.list()?.workspaceOptions() ?? []),
          value: computed(() => ChecksSectionHandler.list()?.selectedWorkspaceId() ?? ""),
          pick: (value) => ChecksSectionHandler.list()?.selectWorkspace(value),
        },
        text: () => `${translate.instant("settings.menu.checks")} ${ChecksSectionHandler.list()?.count() ?? 0}`,
      };
    });
  }
}
