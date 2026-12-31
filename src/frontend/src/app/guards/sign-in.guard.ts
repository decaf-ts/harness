/**
 * @module app/guards/sign-in
 * @description Route guard of every route but `/login`.
 * @summary Asks the sign-in state of the account door and obeys it: an admitted page goes through,
 * an unreadable account opens the login screen with that reason, a refused page opens the login
 * screen with the address asked for as `returnTo`, and an answer that never came lets the page
 * through. One place attaches it to the expanded routes.
 */
import { inject } from "@angular/core";
import { Router, type CanActivateFn, type Routes, type UrlTree } from "@angular/router";
import { DcfHarnessAuthService } from "@decaf-ts/harness-core/ui/shell";

/**
 * @description Leads to `/login` while the server refuses the page
 * @return {Promise<true | UrlTree>} `true` when the route may open, else the login address.
 * @function signInGuard
 */
export const signInGuard: CanActivateFn = async (_route, state): Promise<true | UrlTree> => {
  const router = inject(Router);
  const auth = inject(DcfHarnessAuthService);
  const result = await auth.ensure();
  if (result.kind === "unreadable") {
    return router.createUrlTree(["/login"], { queryParams: { reason: "unreadable" } });
  }
  if (result.kind !== "answer" || result.session.admitted) return true;
  const target = state?.url || router.url || "/";
  return router.createUrlTree(["/login"], { queryParams: { returnTo: target } });
};

/**
 * @description Adds {@link signInGuard} to every route but `login`, children included
 * @param {Routes} routes - the Angular routes of the application.
 * @return {Routes} the routes with the guard attached in one place.
 * @function signInGuardedRoutes
 */
export function signInGuardedRoutes(routes: Routes): Routes {
  return routes.map((route) => {
    // Angular forbids a guard on a redirect: the guard of the target route asks.
    if (route.path === "login" || route.redirectTo !== undefined) return route;
    return {
      ...route,
      canActivate: [signInGuard, ...(route.canActivate ?? [])],
      ...(route.children ? { children: signInGuardedRoutes(route.children) } : {}),
    };
  });
}
