/**
 * @module harness-commands/ui/handlers/filter.handler
 * @description Scope, search and counts over the list of commands.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessCommandsService } from "../services/state.service";

/**
 * @description Ties the fields and the counts of the layout to the state
 * @class CommandsFilterHandler
 * @extends NgxEventHandler
 */
export class CommandsFilterHandler extends NgxEventHandler {
  override async render(component: unknown): Promise<void> {
    bindSettingsFilter(component, (injector) => {
      const state = injector.get(DcfHarnessCommandsService);
      const translate = injector.get(TranslateService);
      return {
        search: (text) => state.search.set(text),
        scope: { options: state.scopeOptions, value: state.scope, pick: (scope) => state.setScope(scope) },
        text: (position) =>
          position === "main"
            ? `${translate.instant("settings.commands.title")} ${state.rows().length}`
            : `${translate.instant("settings.commands.installed")} ${state.visible().length}`,
      };
    });
  }
}
