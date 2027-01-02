/**
 * @module app/guards/orchestration
 * @description Route guards of the Orchestration page.
 */
import { inject } from "@angular/core";
import { Router, type CanActivateFn, type UrlTree } from "@angular/router";
import { firstValueFrom } from "rxjs";
import {
  HARNESS_WORKSPACE_PAGE,
  HarnessUiApi,
  isPluginActive,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";

/**
 * @description Leads to Home while the board plugin is off
 * @summary Waits for the first list of plugins: until it arrives every plugin counts as active, and a reload would
 * open the page of one that is off.
 * @returns {Promise<true | UrlTree>} `true`, or the address of Home.
 */
export const orchestrationGuard: CanActivateFn = async () => {
  const router = inject(Router);
  await inject(DcfHarnessNoticesService).ready;
  return isPluginActive("board") || router.createUrlTree(["/home"]);
};

/**
 * @description Leads the bare orchestration entry to the workspace of the page
 * @summary Waits for the first list of plugins and leads to Home while the board plugin is off, then to the last
 * workspace opened, else the first workspace of the server; with none the entry itself opens.
 * @returns {Promise<true | UrlTree>} the address of `/orchestration/<workspaceId>`, `true` with no workspace, or Home.
 */
export const orchestrationEntryGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const notices = inject(DcfHarnessNoticesService);
  const page = inject(HARNESS_WORKSPACE_PAGE);
  const api = inject(HarnessUiApi);
  await notices.ready;
  if (!isPluginActive("board")) return router.createUrlTree(["/home"]);
  let workspaceId = page.activeWorkspaceId();
  if (!workspaceId) {
    try {
      const workspaces = await firstValueFrom(api.workspaces());
      workspaceId = workspaces[0]?.workspaceId ?? null;
    } catch {
      return router.createUrlTree(["/home"]);
    }
  }
  // No workspace yet: the entry draws the first-workspace screen.
  if (!workspaceId) return true;
  return router.createUrlTree(["/orchestration", workspaceId]);
};
