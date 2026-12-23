/**
 * @module harness-commands/ui/handlers/filter.handler
 * @description Scope, search and counts over the list of commands.
 */
import { type ComponentRef, type Injector, effect } from "@angular/core";
import {
  DcfCardDescriptionComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  NgxEventHandler,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { textOf } from "../helpers/values";
import { DcfHarnessCommandsService } from "../services/state.service";

/** What the engine gives a handler: the component drawn, on which its members are called. */
interface HandlerHost {
  readonly injector: Injector;
}

/**
 * @description Ties the fields and the counts of the layout to the state
 * @summary `render` runs once for each of them. A text is an input of its component, so it is written through the
 * reference the render session keeps.
 * @class CommandsFilterHandler
 * @extends NgxEventHandler
 */
export class CommandsFilterHandler extends NgxEventHandler {
  override async render(component: unknown): Promise<void> {
    const { injector } = component as HandlerHost;
    const state = injector.get(DcfHarnessCommandsService);
    if (component instanceof DcfSelectComponent) {
      component.changeEvent.subscribe((event) => state.setScope(textOf(event)));
      effect(
        () => {
          component.options.set(state.scopeOptions());
          component.setValue(state.scope());
        },
        { injector }
      );
    } else if (component instanceof DcfInputFieldComponent) {
      component.inputEvent.subscribe((event) => state.search.set(textOf(event)));
    } else if (component instanceof DcfCardDescriptionComponent) {
      const translate = injector.get(TranslateService);
      const refs = (component.session() as unknown as { componentRefs: readonly ComponentRef<unknown>[] }).componentRefs;
      const ref = refs.find(({ instance }) => instance === component);
      effect(
        () =>
          ref?.setInput(
            "content",
            component.name() === "main"
              ? `${translate.instant("settings.commands.title")} ${state.rows().length}`
              : `${translate.instant("settings.commands.installed")} ${state.visible().length}`
          ),
        { injector }
      );
    }
  }
}
