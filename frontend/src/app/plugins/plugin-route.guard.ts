import { inject } from "@angular/core";
import {
  type CanActivateFn,
  Router,
  type UrlTree,
} from "@angular/router";
import { HarnessApiClient } from "../services/harness-api.client";

/**
 * @description Whether an installed plugin name satisfies one required token.
 * @summary Matches on the package/name substring so `harness-board` and
 * `@decaf-ts/harness-board` both satisfy the requirement, mirroring the rail
 * destination gating in `@decaf-ts/for-angular/harness-ui`.
 * @param {string[]} enabledPluginNames - installed plugin package
 *   names that are currently enabled.
 * @param {string} required - the capability token a route needs.
 * @return {boolean} `true` when an enabled plugin name contains the token.
 * @function pluginSatisfies
 * @category Plugins
 */
export function pluginSatisfies(
  enabledPluginNames: readonly string[],
  required: string,
): boolean {
  const wanted = required.trim();
  if (!wanted) return false;
  return enabledPluginNames.some((name) => {
    const short = (name.trim().split("/").pop() ?? name).trim();
    if (short === wanted) return true;
    if (short === `harness-${wanted}`) return true;
    return wanted.startsWith("harness-") &&
      short === wanted.slice("harness-".length);
  });
}

/**
 * @description Route guard that keeps a plugin-contributed screen mounted only
 * while its owning plugin is enabled.
 * @summary Fetches the authoritative enabled-plugin set from `GET /plugins`
 * and, when none of the route's required plugins are enabled, redirects to the
 * core Sessions surface. A disabled plugin therefore removes its route
 * entirely instead of rendering a placeholder. Core routes pass no requirements
 * and are never gated.
 * @param {string[]} requiredPlugins - capability tokens that may
 *   satisfy the route (any one enabled plugin is enough).
 * @return {CanActivateFn} an async guard returning `true` or a redirect tree.
 * @function pluginRouteGuard
 * @category Plugins
 */
export function pluginRouteGuard(
  requiredPlugins: readonly string[],
): CanActivateFn {
  return async (): Promise<boolean | UrlTree> => {
    if (requiredPlugins.length === 0) {
      return true;
    }
    const api = inject(HarnessApiClient);
    const router = inject(Router);
    try {
      const statuses = await api.plugins();
      const enabled = statuses
        .filter((status) => status.enabled && !status.error)
        .map((status) => status.name);
      const allowed = requiredPlugins.some((required) =>
        pluginSatisfies(enabled, required),
      );
      return allowed ? true : router.createUrlTree(["/chat"]);
    } catch {
      return router.createUrlTree(["/chat"]);
    }
  };
}
