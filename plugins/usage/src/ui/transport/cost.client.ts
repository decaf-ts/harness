/**
 * @module harness-usage/ui/transport/cost.client
 * @description How the usage screens read the calls.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { createHarnessCostClient, type HarnessCostClient } from "./cost-client";

/**
 * @description Client of the cost routes of the harness (`/ai/cost`, `/ai/cost/groups`, `/ai/cost/page`)
 * @summary The one of the harness, on the address and the token the application already gives to its components;
 * provide another one to replace it. In the root because the page draws the screens outside the plugin.
 * @const USAGE_COST_CLIENT
 */
export const USAGE_COST_CLIENT = new InjectionToken<HarnessCostClient>("USAGE_COST_CLIENT", {
  providedIn: "root",
  factory: () => {
    const token = inject(HARNESS_UI_API_TOKEN, { optional: true })?.();
    return createHarnessCostClient({
      baseUrl: inject(HARNESS_UI_API_BASE),
      ...(token && { headers: { Authorization: `Bearer ${token}` } }),
    });
  },
});
