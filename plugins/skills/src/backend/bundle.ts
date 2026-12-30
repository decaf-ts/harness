/**
 * @module harness-skills/backend/bundle
 * @description Server side of the skills plugin: only its entry in the catalogue.
 * @summary The plugin owns only the Settings > Skills screen. The preferences (`/settings`, group `skills`) and the
 * global folder (`/skills/library`) stay in the core, which needs them for the skills of the agent while this plugin
 * is off.
 */
import "reflect-metadata";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** What the server catalogue says this plugin adds. */
@panel({
  id: "skills.settings",
  pluginId: "skills",
  slot: "sidebar.settings",
  title: "Skills",
  description: "Lists, imports, previews and deletes the skills of the global folder.",
})
export class SkillsSettingsPanel {}

/** Listed by the server so that the screen has a switch. */
export const skillsBundle = defineBundle({
  name: "skills",
  register(): void {},
});

export default skillsBundle;
