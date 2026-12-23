/**
 * @module harness-skills/ui/handlers/section.handler
 * @description The buttons beside the title of the skills section, its count and its search.
 */
import { signal } from "@angular/core";
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import type { DcfHarnessSkillsListComponent } from "../components/list/list.component";

/**
 * @description Handler of the import (`left`) and refresh (`main`) buttons, and of the parts of the filter line
 * @class SkillsSectionHandler
 * @extends NgxEventHandler
 */
export class SkillsSectionHandler extends NgxEventHandler {
  /** The list on screen, which holds the state: a handler member is called on the button, which gives no injector. */
  static readonly list = signal<DcfHarnessSkillsListComponent | undefined>(undefined);

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const list = SkillsSectionHandler.list();
    if (!list || list.busy()) return;
    if (prop === "left") await list.openImport();
    else await list.rescan();
  }

  override async render(component: unknown): Promise<void> {
    bindSettingsFilter(component, (injector) => {
      const translate = injector.get(TranslateService);
      return {
        search: (text) => SkillsSectionHandler.list()?.search.set(text),
        text: () =>
          `${translate.instant("settings.skills.installed")} ${SkillsSectionHandler.list()?.filtered().length ?? 0}`,
      };
    });
  }
}
