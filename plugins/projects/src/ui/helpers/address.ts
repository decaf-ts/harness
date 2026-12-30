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
