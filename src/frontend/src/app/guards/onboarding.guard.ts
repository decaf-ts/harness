/**
 * @module app/guards/onboarding
 * @description Route guard of Home that opens the onboarding window when the first start needs it.
 * @summary Asks {@link DcfHarnessOnboardingService} one question and obeys the answer: the window on the
 * first start, when the progress names a step, or Home. The service owns the rule; the guard only redirects.
 */
import { DOCUMENT, DestroyRef, inject } from "@angular/core";
import { NavigationEnd, Router, type CanActivateFn, type UrlTree } from "@angular/router";
import { DcfHarnessOnboardingService } from "@decaf-ts/harness-core/ui/shell";

/** Path of an address, without query or fragment and without a trailing slash. */
function pathOf(url: string): string {
  const path = (url || "/").split(/[?#]/)[0] || "/";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

/**
 * @description Leads to `/onboarding` while the onboarding should show
 * @summary When the first decision goes Home before the general settings answer, the guard still
 * watches that page load: if the answer makes it a first run (nothing stored, no provider) while the
 * person is still on Home and has touched nothing (no click, no typing, no other page), it opens the
 * window. Any touch, a navigation away, or a stored value (`done` included) cancels it.
 * @return {Promise<true | UrlTree>} `true`, or the address of the onboarding window.
 */
export const onboardingGuard: CanActivateFn = async (): Promise<true | UrlTree> => {
  const router = inject(Router);
  const onboarding = inject(DcfHarnessOnboardingService);
  const document = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);
  const entry = await onboarding.homeEntry();
  if (entry === "onboarding") return router.createUrlTree(["/onboarding"]);
  let settled = false;
  let touched = false;
  let left = false;
  const stop = (): void => {
    document.removeEventListener("pointerdown", onTouch, true);
    document.removeEventListener("keydown", onTouch, true);
    document.removeEventListener("touchstart", onTouch, true);
    document.removeEventListener("input", onTouch, true);
    navigation?.unsubscribe();
  };
  function onTouch(): void {
    touched = true;
    stop();
  }
  const navigation = router.events.subscribe((event) => {
    if (event instanceof NavigationEnd && pathOf(event.urlAfterRedirects) !== "/home") {
      left = true;
      stop();
    }
  });
  const destroy = destroyRef.onDestroy(() => {
    settled = true;
    stop();
  });
  document.addEventListener("pointerdown", onTouch, true);
  document.addEventListener("keydown", onTouch, true);
  document.addEventListener("touchstart", onTouch, true);
  document.addEventListener("input", onTouch, true);
  void onboarding.lateFirstRun().then((first) => {
    settled = true;
    stop();
    destroy();
    const path = pathOf(router.url);
    if (!first || touched || left || (path !== "/home" && path !== "/")) return;
    void router.navigateByUrl("/onboarding", { replaceUrl: true });
  });
  return true;
};
