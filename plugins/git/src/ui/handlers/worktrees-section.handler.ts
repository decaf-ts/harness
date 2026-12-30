/**
 * @module harness-git/ui/handlers/worktrees-section
 * @description The Remove the unused ones and Refresh buttons over the worktrees section, and the workspace filter, the
 * count and the search of its filter line.
 */
import { computed, signal } from "@angular/core";
import { DcfButtonComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import type { DcfHarnessGitWorktreesComponent } from "../components/worktrees/worktrees.component";

/**
 * @description Handler of the Remove the unused ones (`left`) and Refresh (`main`) buttons, and of the parts of the
 * filter line
 * @class WorktreesSectionHandler
 * @extends NgxEventHandler
 */
export class WorktreesSectionHandler extends NgxEventHandler {
  /** The list on screen, which holds the state: a handler member is called on the button, which gives no injector. */
  static readonly list = signal<DcfHarnessGitWorktreesComponent | undefined>(undefined);
  /** The Remove the unused ones button, which the list turns on and off. */
  static readonly unusedButton = signal<DcfButtonComponent | undefined>(undefined);

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const list = WorktreesSectionHandler.list();
    if (prop === "left") list?.openUnused();
    else list?.load();
  }

  override async render(component: unknown): Promise<void> {
    if (component instanceof DcfButtonComponent) {
      WorktreesSectionHandler.unusedButton.set(component);
      return;
    }
    bindSettingsFilter(component, (injector) => {
      const translate = injector.get(TranslateService);
      return {
        search: (text) => WorktreesSectionHandler.list()?.search.set(text),
        scope: {
          options: computed(() => WorktreesSectionHandler.list()?.workspaceOptions() ?? []),
          value: computed(() => WorktreesSectionHandler.list()?.workspace() ?? "all"),
          pick: (value) => WorktreesSectionHandler.list()?.workspaceFilter.set(value || "all"),
        },
        text: () => `${translate.instant("settings.menu.worktrees")} ${WorktreesSectionHandler.list()?.count() ?? 0}`,
      };
    });
  }
}
