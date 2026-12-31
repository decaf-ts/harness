/**
 * @module harness-board/ui/handlers/columns.handler
 * @description The buttons and the filter line over the columns of Settings, Board.
 */
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { bindSettingsFilter } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessBoardColumnsService } from "../services/columns.service";

/**
 * @description Handler of the refresh and new column buttons and of the scope and count line
 * @summary A handler member is called on the button, which gives no injector: the rows of the same
 * section hand the service over when it is drawn.
 * @class BoardColumnsHandler
 * @extends NgxEventHandler
 */
export class BoardColumnsHandler extends NgxEventHandler {
  static state?: DcfHarnessBoardColumnsService;

  override async handleClick(_component: unknown, _event?: unknown, prop?: unknown): Promise<void> {
    const state = BoardColumnsHandler.state;
    if (prop === "right") state?.openNew();
    else await state?.load();
  }

  override async render(component: unknown): Promise<void> {
    bindSettingsFilter(component, (injector) => {
      const state = injector.get(DcfHarnessBoardColumnsService);
      const translate = injector.get(TranslateService);
      return {
        scope: {
          options: state.scopeOptions,
          value: state.scope,
          pick: (scope) => state.setScope(scope),
        },
        text: (position) =>
          position === "main"
            ? translate.instant("harness.board.settings.count", { n: state.rows().length })
            : "",
      };
    });
  }
}
