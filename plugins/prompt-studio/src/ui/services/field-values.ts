/**
 * @module harness-prompt-studio/ui/services/field-values
 * @description Keeps the Prompt Studio form fields showing their draft across navigations
 * @summary The library clears the value of every form field (`ngx-decaf-input`, `ngx-decaf-select`,
 * `ngx-decaf-text-area`, `ngx-decaf-checkbox`) on `NavigationStart`. A navigation cancelled by a
 * leave guard (browser Back answered with Keep editing, another guard answering false) then leaves
 * the draft intact while the controls show placeholders; typing into a blank control and saving
 * replaces the stored text. Every Prompt Studio field is bound to component state (draft, search,
 * form draft, dialog draft), so this provider gives the Prompt Studio screens a Router that does
 * not deliver `NavigationStart`: the fields keep reading their bound value and nothing is cleared.
 * The provider is registered once, on the workspace that hosts every Prompt Studio screen
 * (side menu, details notes, model bar params, editor, datasets, dialogs and the evaluator form);
 * it never leaves Prompt Studio because `SkipSelf` wraps the application Router for that subtree.
 */
import { SkipSelf, type Provider } from "@angular/core";
import { NavigationStart, Router } from "@angular/router";
import { filter } from "rxjs";

/**
 * @description Router seen by the Prompt Studio screens: the application Router without `NavigationStart`
 * @summary Every other event and member (`url`, `navigate`, `navigateByUrl`, `events` events other
 * than `NavigationStart`) is delegated to the wrapped Router. Methods are bound to the wrapped
 * instance so its private fields stay reachable.
 * @param {Router} router - the application Router.
 * @return {Router} a Router proxy that omits `NavigationStart` from `events`.
 * @function promptStudioFieldValueRouter
 */
export function promptStudioFieldValueRouter(router: Router): Router {
  const events = router.events.pipe(
    filter((event) => !(event instanceof NavigationStart))
  );
  return new Proxy(router, {
    get(target, property) {
      if (property === "events") return events;
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/**
 * @description Provider that keeps the Prompt Studio form fields bound to their state
 * @summary Registered as a component provider on `DcfHarnessPromptStudioWorkspaceComponent`;
 * `SkipSelf` finds the application Router in the parent injector so the wrapper never replaces the
 * Router used outside Prompt Studio.
 * @type {Provider}
 */
export const PROMPT_STUDIO_FIELD_VALUE_ROUTER: Provider = {
  provide: Router,
  useFactory: promptStudioFieldValueRouter,
  deps: [[new SkipSelf(), Router]],
};
