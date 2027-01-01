/**
 * @module app/guards/prompt-studio
 * @description Route guards of the Prompt Studio page.
 */
import { inject } from "@angular/core";
import { Router, type CanActivateFn, type UrlTree } from "@angular/router";
import { isPluginActive } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";

/**
 * @description Leads to Home while the prompt-studio plugin is off
 * @summary Waits for the first list of plugins: until it arrives every plugin counts as active, and a reload would
 * open the page of one that is off.
 * @returns {Promise<true | UrlTree>} `true`, or the address of Home.
 */
export const promptStudioGuard: CanActivateFn = async () => {
  const router = inject(Router);
  await inject(DcfHarnessNoticesService).ready;
  return isPluginActive("prompt-studio") || router.createUrlTree(["/home"]);
};
