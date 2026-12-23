/**
 * @module harness-chat/backend/bundle
 * @description The server side of the chat plugin, which keeps nothing and serves nothing.
 */
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";

/** The chat lives in the browser: no table, route, tool or service is registered. */
export const chatBundle = defineBundle({
  name: "chat",
  register(): void {},
});
export default chatBundle;
