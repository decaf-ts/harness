/**
 * @module harness-agents/ui/helpers/theme
 * @description The host palette of a component of the agents plugin follows the media service.
 */
import { ElementRef, effect, inject, untracked, type Signal } from "@angular/core";
import { AngularEngineKeys, NgxMediaService } from "@decaf-ts/for-angular";

/**
 * @description Adds the dark palette class to the host while the media service is dark
 * @param {Signal<boolean>} enableDarkMode - whether the host follows the palette.
 * @return {void}
 * @function followTheme
 */
export function followTheme(enableDarkMode: Signal<boolean>): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const media = inject(NgxMediaService);
  effect(() => {
    const dark = enableDarkMode() && media.isDarkModeSignal();
    untracked(() => media.toggleClass(host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
  });
}
