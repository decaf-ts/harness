/**
 * @module shared/constants/plugin-icons
 * @description Tabler icon class per harness plugin
 */

/**
 * @description Tabler icon class (`ti-*`) per plugin id (the manifest `decaf.plugin.id`).
 * @summary Every name exists in the Tabler sprite bundled with `@decaf-ts/for-angular`.
 */
export const PLUGIN_ICONS = {
  agents: "ti-robot",
  audit: "ti-shield-check",
  board: "ti-layout-kanban",
  browser: "ti-world",
  commands: "ti-terminal-2",
  core: "ti-settings",
  "board.github": "ti-brand-github",
  "board.gitlab": "ti-brand-gitlab",
  "board.linear": "ti-ticket",
  "board.zendesk": "ti-headset",
  "board.jira": "ti-brand-jira",
  cost: "ti-coin",
  creator: "ti-wand",
  dummy: "ti-flask",
  evals: "ti-checklist",
  "extensions.marketplace": "ti-building-store",
  files: "ti-file-search",
  genui: "ti-layout-dashboard",
  git: "ti-git-branch",
  hooks: "ti-webhook",
  inbox: "ti-inbox",
  memory: "ti-brain",
  modlens: "ti-eye",
  office: "ti-file-spreadsheet",
  "open-in-app": "ti-folder-open",
  projects: "ti-folders",
  providers: "ti-plug-connected",
  remote: "ti-device-mobile",
  rewind: "ti-history",
  runners: "ti-player-play",
  "sandbox-bwrap": "ti-lock",
  "session-auto-resume": "ti-restore",
  "side-panel": "ti-layout-sidebar-right",
  slack: "ti-brand-slack",
  skills: "ti-tools",
  "studio.workflows": "ti-route",
  terminal: "ti-terminal",
  usage: "ti-chart-bar",
  voice: "ti-microphone",
  webhook: "ti-webhook",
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
