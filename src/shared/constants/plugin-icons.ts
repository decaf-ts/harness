/**
 * @module shared/constants/plugin-icons
 * @description Tabler icon class per harness plugin
 */

/**
 * @description Tabler icon class (`ti-*`) per plugin id (the manifest `decaf.plugin.id`).
 * @summary Every name exists in the Tabler sprite bundled with `@decaf-ts/for-angular`.
 */
export const PLUGIN_ICONS = {
  audit: "ti-shield-check",
  board: "ti-layout-kanban",
  "board.github": "ti-brand-github",
  "board.jira": "ti-brand-jira",
  cost: "ti-coin",
  creator: "ti-wand",
  dummy: "ti-flask",
  evals: "ti-checklist",
  "extensions.marketplace": "ti-building-store",
  files: "ti-file-search",
  genui: "ti-layout-dashboard",
  inbox: "ti-inbox",
  memory: "ti-brain",
  modlens: "ti-eye",
  office: "ti-file-spreadsheet",
  "open-in-app": "ti-folder-open",
  projects: "ti-folders",
  providers: "ti-plug-connected",
  rewind: "ti-history",
  runners: "ti-player-play",
  "sandbox-bwrap": "ti-lock",
  "session-auto-resume": "ti-restore",
  "studio.agents": "ti-robot",
  "studio.workflows": "ti-route",
  terminal: "ti-terminal",
  workflow: "ti-hierarchy-2",
  workspaces: "ti-briefcase",
} as const;

/** @description Icon used for a plugin without a mapped icon. */
export const DEFAULT_PLUGIN_ICON = "ti-puzzle";

/**
 * @description Resolves the Tabler icon class of a plugin.
 * @param {string} id plugin id
 * @return {string} the mapped `ti-*` class, or {@link DEFAULT_PLUGIN_ICON}
 */
export function pluginIcon(id: string): string {
  return (PLUGIN_ICONS as Record<string, string>)[id] ?? DEFAULT_PLUGIN_ICON;
}
