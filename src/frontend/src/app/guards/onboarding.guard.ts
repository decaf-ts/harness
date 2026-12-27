/**
 * @module app/guards/onboarding
 * @description Route guard of Home that opens the onboarding window when the first start needs it.
 * @summary Asks {@link DcfHarnessOnboardingService} one question and obeys the answer: the window on the
 * first start, when the progress names a step, or Home. The service owns the rule; the guard only redirects.
 */
import { inject } from "@angular/core";
import { Router, type CanActivateFn, type UrlTree } from "@angular/router";
import { DcfHarnessOnboardingService } from "@decaf-ts/harness-core/ui/shell";

/**
 * @description Leads to `/onboarding` while the onboarding should show
 * @return {Promise<true | UrlTree>} `true`, or the address of the onboarding window.
 */
export const onboardingGuard: CanActivateFn = async (): Promise<true | UrlTree> => {
  const router = inject(Router);
  const onboarding = inject(DcfHarnessOnboardingService);
  return (await onboarding.homeEntry()) === "onboarding"
    ? router.createUrlTree(["/onboarding"])
    : true;
};
