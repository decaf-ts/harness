/**
 * @module harness-side-panel/backend/bundle
 * @description The server side of the side panel plugin, which keeps nothing and serves nothing.
 */
import "reflect-metadata";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";

/** The side panel lives in the browser: no table, route, tool or service is registered. */
export const sidePanelBundle = defineBundle({
  name: "side-panel",
  register(): void {},
});
export default sidePanelBundle;
