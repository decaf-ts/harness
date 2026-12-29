/**
 * @module harness-workspaces/ui/handlers/archived-section.handler
 * @description Title line and filter line of the archived conversations.
 */
import { computed, signal } from "@angular/core";
import { DcfButtonComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import type { DcfHarnessWorkspacesArchivedComponent } from "../components/archived/archived.component";

/**
 * @description Handler of Delete all (`left`) and Refresh (`main`), and of the workspace, the count and the search
 * @class ArchivedSectionHandler
 * @extends NgxEventHandler
 */
export class ArchivedSectionHandler extends NgxEventHandler {
  /** The section on screen, which holds the state: a handler member is called on the button, which gives no injector. */
  static readonly list = signal<DcfHarnessWorkspacesArchivedComponent | undefined>(undefined);
  /** The Delete all button, which the section turns on and off. */
  static readonly deleteButton = signal<DcfButtonComponent | undefined>(undefined);

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const list = ArchivedSectionHandler.list();
    if (prop === "left") await list?.deleteAll();
    else list?.store.refresh();
  }

  override async render(component: unknown): Promise<void> {
    if (component instanceof DcfButtonComponent) {
      ArchivedSectionHandler.deleteButton.set(component);
      return;
    }
    bindSettingsFilter(component, (injector) => {
      const translate = injector.get(TranslateService);
      const list = ArchivedSectionHandler.list;
      return {
        search: (text) => list()?.store.search.set(text),
        scope: {
          options: computed(() => list()?.workspaceOptions() ?? []),
          value: computed(() => list()?.store.workspace() ?? "all"),
          pick: (value) => list()?.store.workspace.set(value || "all"),
        },
        text: () => `${translate.instant("settings.menu.archived")} ${list()?.store.total() ?? 0}`,
      };
    });
  }
}
