/**
 * @module harness-providers/ui/helpers/theme
 * @description The dark palette of the providers components.
 */
import { ElementRef, effect, inject, untracked, type InputSignal } from "@angular/core";
import { AngularEngineKeys, NgxMediaService } from "@decaf-ts/for-angular";

/**
 * @description Follow the dark palette of the media service on the host of a component
 * @param {InputSignal<boolean>} enabled - the `enableDarkMode` input of the component.
 * @return {void}
 * @function followTheme
 */
export function followTheme(enabled: InputSignal<boolean>): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const media = inject(NgxMediaService);
  effect(() => {
    const dark = enabled() && media.isDarkModeSignal();
    untracked(() =>
      media.toggleClass(host, AngularEngineKeys.DARK_PALETTE_CLASS, dark)
    );
  });
}
