/**
 * @description Most rows one page of conversations may carry
 * @const SESSION_PAGE_MAX
 * @category Session
 */
export const SESSION_PAGE_MAX = 600;

/**
 * @description Value of the workspace filter for the conversations with no workspace
 * @const SESSION_NO_WORKSPACE
 * @category Session
 */
export const SESSION_NO_WORKSPACE = "none";

/**
 * @description Which conversations a paged list asks for
 * @interface SessionPageFilter
 * @category Session
 */
export interface SessionPageFilter {
  /** Id of a workspace, {@link SESSION_NO_WORKSPACE}, or absent for all of them. */
  readonly workspace?: string;
  /** Text the title contains, in any case. */
  readonly search?: string;
}

/**
 * @description One page of conversations, the most recent first
 * @interface SessionPage
 * @category Session
 */
export interface SessionPage<Row> {
  readonly rows: Row[];
  /** How many conversations match the filter, in every page. */
  readonly total: number;
  /** Workspaces that have a conversation in this list, whatever the filter; {@link SESSION_NO_WORKSPACE} for none. */
  readonly workspaces: string[];
}
