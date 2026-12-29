/**
 * @module harness-workspaces/ui/handlers/projects-filter.handler
 * @description Count, order and search over the list of workspaces.
 */
import { computed, signal } from "@angular/core";
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import type { DcfHarnessWorkspacesProjectsComponent } from "../components/projects/projects.component";

/**
 * @description Ties the parts of the filter line to the state of the list
 * @class ProjectsFilterHandler
 * @extends NgxEventHandler
 */
export class ProjectsFilterHandler extends NgxEventHandler {
  /** The list on screen, which holds the state and the order options. */
  static readonly list = signal<DcfHarnessWorkspacesProjectsComponent | undefined>(undefined);

  override async render(component: unknown): Promise<void> {
    bindSettingsFilter(component, (injector) => {
      const translate = injector.get(TranslateService);
      return {
        search: (text) => ProjectsFilterHandler.list()?.search.set(text),
        scope: {
          options: computed(() => [...(ProjectsFilterHandler.list()?.sortOptions ?? [])]),
          value: computed(() => ProjectsFilterHandler.list()?.sort() ?? "activity"),
          pick: (value) => ProjectsFilterHandler.list()?.setSort(value),
        },
        text: () =>
          `${translate.instant("settings.menu.projects")} ${ProjectsFilterHandler.list()?.visible().length ?? 0}`,
      };
    });
  }
}
