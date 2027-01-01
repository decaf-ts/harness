/**
 * @module harness-prompt-studio/ui/helpers/language
 * @description Signal of the active UI language, so computed texts follow a language change.
 */
import { DestroyRef, signal, type Signal } from "@angular/core";
import type { TranslateService } from "@ngx-translate/core";

/**
 * @description Follows the language of the translation service in a signal
 * @summary Computed texts built with `translate.instant` would otherwise keep the language they
 * were computed in. Read the returned signal inside every computed that translates text.
 * @param {TranslateService} translate - the translation service.
 * @param {DestroyRef} destroyRef - the destroy hook that ends the subscription.
 * @return {Signal<string>} the current language tag.
 * @function promptStudioLanguage
 */
export function promptStudioLanguage(
  translate: TranslateService,
  destroyRef: DestroyRef
): Signal<string> {
  const current = translate as unknown as {
    getCurrentLang?: () => string;
    currentLang?: string;
  };
  const language = signal(current.getCurrentLang?.() ?? current.currentLang ?? "");
  const subscription = translate.onLangChange.subscribe((event) => language.set(event.lang));
  destroyRef.onDestroy(() => subscription.unsubscribe());
  return language;
}
