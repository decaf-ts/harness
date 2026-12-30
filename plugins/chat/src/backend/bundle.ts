/**
 * @module harness-chat/backend/bundle
 * @description The server side of the chat plugin, which keeps nothing and serves nothing.
 */
import "reflect-metadata";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { panel } from "@decaf-ts/ui-decorators/plugin";

/**
 * Server catalogue entry of the skill source preview panel.
 * The browser declares the same panel in `src/ui/panels.ts` with its component;
 * this class only lets the server list the frontend-only contribution.
 */
@panel({
  id: "skill.source",
  pluginId: "chat",
  slot: "sidebar.right.pane.tab",
  title: "Skill source preview",
  description: "Shows the source of a skill opened from a skill chip in the chat.",
  order: 40,
})
export class ChatSkillSourcePanel {}

/** The chat lives in the browser: no table, route, tool or service is registered. */
export const chatBundle = defineBundle({
  name: "chat",
  register(): void {},
});
export default chatBundle;
