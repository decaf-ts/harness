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

/**
 * @description What a list needs to draw a fork under its source, without the conversations between them
 * @summary A rewind goes on from its source under a new id, so a conversation may be several sessions; the ones left behind
 * are archived and are never sent.
 * @interface SessionLineage
 * @category Session
 */
export interface SessionLineage {
  /** First session of the conversation. */
  readonly conversationId: string;
  /** Session it was forked from, when the conversation is a fork. */
  readonly forkedFrom?: string;
  /** First session of the conversation it was forked from. */
  readonly parentConversationId?: string;
}

/**
 * @description One page of the conversations of a menu, which never has an archived one
 * @interface SessionListPage
 * @category Session
 */
export interface SessionListPage<Row> extends SessionPage<Row & { readonly lineage: SessionLineage }> {
  /** Pinned conversations, with page 1 only and never in `rows` nor in `total`. A search gives them in `rows`. */
  readonly pinned: (Row & { readonly lineage: SessionLineage })[];
  /** Orchestrations, with page 1 only and never in `rows` nor in `total`. A search gives them in `rows`. */
  readonly orchestrations: (Row & { readonly lineage: SessionLineage })[];
  /** Main conversations of agents and rooms, with page 1 only and never in `rows` nor in `total`. A pinned one is only in `pinned`; a search gives them in `rows`. */
  readonly agents: (Row & { readonly lineage: SessionLineage })[];
}
