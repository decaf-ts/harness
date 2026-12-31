/**
 * @module harness-core/ui/provide
 * @description Providers the application registers at bootstrap through the core plugin.
 * @summary `provideHarnessPageTransition` gives Ionic the harness page transition: a short fade-in of the
 * entering page, with no visible animation when the person asks for reduced motion.
 */
import type { EnvironmentProviders } from "@angular/core";
import { AnimationController, provideIonicAngular } from "@ionic/angular";
import type { Animation } from "@ionic/angular";

/** Duration in milliseconds of the harness page transition fade on the entering page. */
export const HARNESS_PAGE_TRANSITION_MS = 110;

/** The elements Ionic hands to a `navAnimation` builder. */
export interface HarnessPageTransitionOptions {
  readonly enteringEl?: HTMLElement;
  readonly leavingEl?: HTMLElement;
}

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * @description Creates the Ionic navigation animation of the harness.
 * @summary Fades the entering page in over {@link HARNESS_PAGE_TRANSITION_MS} ms with opacity only (no
 * transform) and holds the leaving page hidden for that time, so the fade-in of the entering page is all
 * that is seen. With `prefers-reduced-motion: reduce` it returns an empty animation that ends at once.
 * @param {HTMLElement} _baseEl - Base element supplied by the Ionic navigation transition contract.
 * @param {HarnessPageTransitionOptions} [opts] - Entering and leaving elements supplied by Ionic.
 * @return {Animation} The Ionic navigation animation.
 * @function harnessPageTransition
 */
export const harnessPageTransition = (_baseEl: HTMLElement, opts?: HarnessPageTransitionOptions): Animation => {
  const animationCtrl = new AnimationController();
  const animation = animationCtrl.create();
  if (prefersReducedMotion()) return animation;
  const enteringEl = opts?.enteringEl;
  const leavingEl = opts?.leavingEl;
  if (enteringEl) {
    animation.addAnimation(
      animationCtrl
        .create()
        .addElement(enteringEl)
        .duration(HARNESS_PAGE_TRANSITION_MS)
        .easing("ease-out")
        .fromTo("opacity", "0.01", "1")
    );
  }
  if (leavingEl) {
    animation.addAnimation(
      animationCtrl
        .create()
        .addElement(leavingEl)
        .duration(HARNESS_PAGE_TRANSITION_MS)
        .fromTo("opacity", "0", "0")
    );
  }
  return animation;
};

/**
 * @description Providers of the harness page transition.
 * @summary Registers {@link harnessPageTransition} as the navigation animation of Ionic in place of the
 * library `provideDecafPageTransition()`.
 * @return {EnvironmentProviders} Ionic environment providers configured with the harness page transition.
 * @function provideHarnessPageTransition
 */
export function provideHarnessPageTransition(): EnvironmentProviders {
  return provideIonicAngular({ navAnimation: harnessPageTransition });
}
