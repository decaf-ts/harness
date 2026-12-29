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
}

/**
 * @description The archived conversations of one workspace, without the conversations
 * @interface ArchivedGroup
 * @category Session
 */
export interface ArchivedGroup {
  /** Id of the workspace, or {@link SESSION_NO_WORKSPACE}. */
  readonly workspace: string;
  /** Title of the workspace; absent when it is not registered any more. */
  readonly title?: string;
  /** How many match the search; 0 for a workspace whose conversations the search leaves out. */
  readonly total: number;
}
