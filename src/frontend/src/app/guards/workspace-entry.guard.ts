/**
 * @module app/guards/workspace-entry
 * @description Route guard of the bare `/workspace` entry.
 * @summary The Workspace page requires a `workspaceId` route parameter (`/workspace/:workspaceId`).
 * A bare `/workspace` entry redirects to Home; a legacy `/workspace?workspaceId=<id>` link
 * redirects to `/workspace/<id>` and keeps `sessionId` when present.
 */
import { inject } from '@angular/core';
import type { CanActivateFn, UrlTree } from '@angular/router';
import { Router } from '@angular/router';

/**
 * @description Redirects the bare `/workspace` route to Home, or to `/workspace/<id>` when the
 * legacy `workspaceId` query parameter is present.
 * @param {ActivatedRouteSnapshot} route - Route snapshot being activated (query parameters only).
 * @returns {UrlTree} Target of the redirect.
 */
export const workspaceEntryGuard: CanActivateFn = (route): UrlTree => {
  const router = inject(Router);
  const workspaceId = route.queryParamMap.get('workspaceId');
  if (!workspaceId) return router.createUrlTree(['/home']);
  const sessionId = route.queryParamMap.get('sessionId');
  const split = route.queryParamMap.get('split');
  const splitWorkspace = route.queryParamMap.get('splitWorkspace');
  return router.createUrlTree(['/workspace', workspaceId], {
    queryParams: {
      ...(sessionId ? { sessionId } : {}),
      ...(split ? { split } : {}),
      ...(splitWorkspace ? { splitWorkspace } : {}),
    },
  });
};
