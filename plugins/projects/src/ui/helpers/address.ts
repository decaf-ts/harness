/**
 * @module harness-projects/ui/helpers/address
 * @description Reads the parts of a projects page address.
 */

/** Parts of a `/projects` address. */
export interface ProjectsAddressParts {
  /** Project named by the path (`/projects/<id>`), or `null` when the address names none. */
  readonly projectId: string | null;
  /** View chosen in the query (`?view=...`), or `null` for the default one. */
  readonly view: string | null;
  /** Project chosen in the query (`?project=<id>`), or `null`. */
  readonly project: string | null;
}

/**
 * @description The centre of the projects page an address names
 * @summary `portfolio` on `/projects`; `tasks` and `attention` are the lists of
 * tasks of all projects on `/projects?view=...`; `overview`, `project-tasks`
 * and `project-settings` are one project on `/projects/<id>`. An unknown view
 * is the default one.
 * @typedef {('portfolio'|'tasks'|'attention'|'overview'|'project-tasks'|'project-settings')} ProjectsScreen
 */
export type ProjectsScreen =
  | "portfolio"
  | "tasks"
  | "attention"
  | "overview"
  | "project-tasks"
  | "project-settings";

/**
 * @description Reads the project, view and chosen project from an address.
 * @param {string} url - the address of the page, with or without origin.
 * @return {ProjectsAddressParts} the parts; a missing one is `null`.
 * @function projectsAddress
 */
export function projectsAddress(url: string): ProjectsAddressParts {
  const parsed = new URL(url || "/", "http://harness.local");
  const match = /^\/projects\/([^/]+)/.exec(parsed.pathname);
  let projectId: string | null = null;
  if (match) {
    try {
      projectId = decodeURIComponent(match[1]);
    } catch {
      projectId = match[1];
    }
  }
  return {
    projectId,
    view: parsed.searchParams.get("view"),
    project: parsed.searchParams.get("project"),
  };
}

/**
 * @description The centre of the page named by the parts of an address
 * @summary One project accepts `overview` (absent or unknown is the default) and
 * `tasks`; `/projects` accepts `tasks` and `attention` and is the portfolio
 * otherwise.
 * @param {ProjectsAddressParts} parts - the parts read by {@link projectsAddress}.
 * @return {ProjectsScreen} the centre to draw.
 * @function projectsScreen
 */
export function projectsScreen(parts: ProjectsAddressParts): ProjectsScreen {
  if (parts.projectId) {
    if (parts.view === "tasks") return "project-tasks";
    if (parts.view === "settings") return "project-settings";
    return "overview";
  }
  if (parts.view === "tasks" || parts.view === "attention") return parts.view;
  return "portfolio";
}
