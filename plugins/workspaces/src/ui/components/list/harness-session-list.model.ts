/**
 * @module harness-workspaces/ui/components/list/harness-session-list.model
 * @description Pure derivation helpers of the harness workspace sessions list.
 * @summary Turns the workspace and session API snapshots into display rows and
 * workspace groups, splits pinned, orchestration and agent main rows and nests forked sessions below their source. Timestamps and time buckets follow the
 * reference engine page thresholds (60 s / 1 h / 24 h / 30 d / 365 d floors).
 */
import { DELEGATED_SESSION_ORIGINS, type AgentActivity, type AgentPause, type SessionLineage } from "@decaf-ts/harness/shared";
import type { SessionSummary, WorkspaceView } from '@decaf-ts/harness-core/ui/common';

/** Order modes supported by the grouping derivation. */
export type SessionsListOrderBy = 'updated' | 'manual';

/** Live status derived from a workspace activity descriptor. */
export type SessionRowStatus = 'running' | 'waiting' | 'idle';

/** Live state of one session: running and waiting are kept as separate fields. */
export interface SessionLiveState {
  /** Whether a turn or provider activity currently runs. */
  running: boolean;
  /** Whether the session waits for the person (pending question or approval). */
  waiting: boolean;
}

/** One reading of the live state of a session, with its order. */
export interface SessionLiveReading extends SessionLiveState {
  /** Of two readings the higher one is right; same order as `rev` of the workspace activity. */
  rev: number;
}

/** Compact relative-time buckets. */
export type RelativeTimeBucket = 'now' | 'minutes' | 'hours' | 'days' | 'months' | 'years';

/** Compact relative time value returned by {@link relativeTime}. */
export interface IRelativeTime {
  bucket: RelativeTimeBucket;
  count: number;
}

/** Session summary extended with the optional runtime workspace id. */
export interface IHarnessSessionListSession extends SessionSummary {
  workspaceId?: string;
  /** Team whose lead this conversation is, when it is an orchestration. */
  orchestration?: { teamId: string; worktrees: boolean };
  /** Where the conversation comes from, given by the server with a page; a session read alone has none. */
  lineage?: SessionLineage;
}

/** Display row of one session in the list. */
export interface IHarnessSessionRow {
  sessionId: string;
  title: string;
  blank: boolean;
  createdAt: number;
  updatedAt: number;
  workspaceId?: string;
  workspaceTitle?: string;
  pinned: boolean;
  archived: boolean;
  /** Whether a person marked the conversation as unread; the row draws a dot and the title in weight. */
  unread: boolean;
  status: SessionRowStatus;
  running: boolean;
  waiting: boolean;
  /** Fork nesting level inside its list; `0` for a top-level row. */
  depth: number;
  /** Whether the conversation was forked from another one, before or after a rewind. */
  forked: boolean;
  /** Whether the conversation is the lead of an orchestration. */
  orchestration: boolean;
  /** Agent profile whose main conversation the row is, when one owns it. */
  agentId?: string;
  /** Agents of the room and who answers when nobody is named; absent outside a room. */
  room?: { members: string[]; lead?: string };
  /** What the agent of the row does now, given by the store from the agents answer. */
  agent?: { state: AgentActivity; on?: string; paused?: AgentPause };
  /** Source session of a forked row. */
  parentSessionId?: string;
  /** Session that started the conversation; a rewind child keeps the id of the first source. */
  conversationId: string;
  /** Conversation of {@link parentSessionId}, which stays the same when the source is rewound. */
  parentConversationId?: string;
}

/** One workspace section (scoped mode) or group (all-workspaces mode). */
export interface IHarnessSessionGroup {
  workspaceId: string | null;
  title: string;
  path: string;
  ungrouped: boolean;
  workspace: WorkspaceView | null;
  rows: IHarnessSessionRow[];
  pinnedRows: IHarnessSessionRow[];
  /** The rows of the unpinned ones that are orchestrations, with their forks nested. */
  orchestrationRows: IHarnessSessionRow[];
  /** The rows of the unpinned main conversations of agents, nested as the other sections are. */
  agentRows: IHarnessSessionRow[];
  unpinnedRows: IHarnessSessionRow[];
}

/** Input of {@link deriveGroups}. */
export interface IDeriveGroupsInput {
  workspaces: readonly WorkspaceView[];
  sessions: readonly IHarnessSessionListSession[];
  workspaceId?: string | null;
  pinnedSessionIds?: readonly string[];
  unreadSessionIds?: readonly string[];
  archivedSessionIds?: readonly string[];
  /** Live state per session from the tab's notices; the newer of it and the workspace activity counts. */
  liveStatuses?: Readonly<Record<string, SessionLiveReading>>;
  orderBy?: SessionsListOrderBy;
}

/** Maximum search query length in UTF-16 code units. */
export const SEARCH_QUERY_MAX_LENGTH = 500;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MONTH_MS = 30 * DAY_MS;
const YEAR_MS = 365 * DAY_MS;

/**
 * @description Convert an API timestamp into epoch milliseconds.
 * @summary Accepts numbers, ISO strings and `Date` values; invalid input
 * yields `NaN` so callers can render the empty placeholder instead of `NaN`.
 * @param {number|string|Date|null|undefined} raw - timestamp value.
 * @return {number} epoch milliseconds, or `NaN` when invalid.
 * @function timestampOf
 */
export function timestampOf(raw: number | string | Date | null | undefined): number {
  if (raw === undefined || raw === null) return Number.NaN;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : Number.NaN;
  return Date.parse(raw);
}

/**
 * @description Format an elapsed delay into the compact relative-time bucket.
 * @summary Buckets use the reference thresholds: below 60 s `now`, below 1 h
 * minutes, below 24 h hours, below 30 days days, below 365 days months
 * (30-day months) and years otherwise (365-day years), all floored. Future
 * timestamps clamp to `now`. Invalid timestamps return `null`.
 * @param {number} at - event timestamp in epoch milliseconds.
 * @param {number} now - current timestamp in epoch milliseconds.
 * @return {IRelativeTime|null} bucket and floored count, or `null`.
 * @function relativeTime
 */
export function relativeTime(at: number, now: number): IRelativeTime | null {
  if (!Number.isFinite(at) || !Number.isFinite(now)) return null;
  const elapsed = Math.max(0, now - at);
  if (elapsed < MINUTE_MS) return { bucket: 'now', count: 0 };
  if (elapsed < HOUR_MS) return { bucket: 'minutes', count: Math.floor(elapsed / MINUTE_MS) };
  if (elapsed < DAY_MS) return { bucket: 'hours', count: Math.floor(elapsed / HOUR_MS) };
  if (elapsed < MONTH_MS) return { bucket: 'days', count: Math.floor(elapsed / DAY_MS) };
  if (elapsed < YEAR_MS) return { bucket: 'months', count: Math.floor(elapsed / MONTH_MS) };
  return { bucket: 'years', count: Math.floor(elapsed / YEAR_MS) };
}

/**
 * @description Clean and cap a local search query.
 * @summary Strips NUL characters, caps the value at 500 UTF-16 code units
 * without splitting a surrogate pair, then trims.
 * @param {string|null|undefined} raw - raw input value.
 * @return {string} sanitized query.
 * @function sanitizeSearchQuery
 */
export function sanitizeSearchQuery(raw: string | null | undefined): string {
  if (!raw) return '';
  let value = raw.replace(/\0/g, '');
  if (value.length > SEARCH_QUERY_MAX_LENGTH) {
    let end = SEARCH_QUERY_MAX_LENGTH;
    const last = value.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    value = value.slice(0, end);
  }
  return value.trim();
}

/**
 * @description Display label of one workspace.
 * @summary Falls back from `title` to `path` to `workspaceId`.
 * @param {Pick<WorkspaceView,'title'|'path'|'workspaceId'>} workspace - workspace descriptor.
 * @return {string} display label.
 * @function workspaceLabel
 */
export function workspaceLabel(workspace: Pick<WorkspaceView, 'title' | 'path' | 'workspaceId'>): string {
  return workspace.title || workspace.path || workspace.workspaceId;
}

/**
 * @description First session of a conversation.
 * @summary A rewind continues its source under a new session id, so the climb goes through every
 * `origin: "rewind"` child up to the session that was created or forked.
 * @param {IHarnessSessionListSession} session - any session of the conversation.
 * @param {ReadonlyMap<string, IHarnessSessionListSession>} sessions - every session by id, archived included.
 * @return {IHarnessSessionListSession} the first session, or the last one found when a source is missing.
 * @function conversationStart
 */
export function conversationStart(
  session: IHarnessSessionListSession,
  sessions: ReadonlyMap<string, IHarnessSessionListSession>
): IHarnessSessionListSession {
  const climbed = new Set<string>(); // guards against a circular lineage
  let start = session;
  while (start.origin === 'rewind' && start.parentSessionId && !climbed.has(start.sessionId)) {
    climbed.add(start.sessionId);
    const source = sessions.get(start.parentSessionId);
    if (!source) break;
    start = source;
  }
  return start;
}

/**
 * The lineage of a session read alone, from the sessions this page knows; the server gives the whole one with a page.
 */
function lineageOf(
  session: IHarnessSessionListSession,
  sessions: ReadonlyMap<string, IHarnessSessionListSession>
): SessionLineage {
  const start = conversationStart(session, sessions);
  const forkedFrom = start.origin === 'fork' ? start.parentSessionId : undefined;
  const parent = forkedFrom ? sessions.get(forkedFrom) : undefined;
  return {
    conversationId: start.sessionId,
    ...(forkedFrom
      ? { forkedFrom, parentConversationId: parent ? conversationStart(parent, sessions).sessionId : forkedFrom }
      : {}),
  };
}

/**
 * @description Build a display row from a session summary.
 * @summary Empty titles become blank rows (localized `New Session`, no time,
 * never found by a search). Missing timestamps stay `NaN`.
 * `running` and `waiting` are kept as separate flags (`status` shows waiting
 * over running over idle); `unread` is true only for a non-archived row in the
 * unread marks. Rows start at depth 0; {@link nestForkedRows} places
 * the forked ones. The fork relation is the one of the whole conversation: a
 * rewind child takes it from the session it replaces.
 * @param {IHarnessSessionListSession} session - session summary.
 * @param {Object} [context] - workspace, status/running/waiting and pin/archive context, plus every
 * known session by id to follow the rewinds.
 * @return {IHarnessSessionRow} display row.
 * @function buildSessionRow
 */
export function buildSessionRow(
  session: IHarnessSessionListSession,
  context: {
    workspaceId?: string;
    workspaceTitle?: string;
    status?: SessionRowStatus;
    running?: boolean;
    waiting?: boolean;
    archived?: boolean;
    pinned?: boolean;
    unread?: boolean;
    sessions?: ReadonlyMap<string, IHarnessSessionListSession>;
  } = {}
): IHarnessSessionRow {
  const title = typeof session.title === 'string' ? session.title : '';
  const running = context.running ?? context.status === 'running';
  const waiting = context.waiting ?? context.status === 'waiting';
  const status: SessionRowStatus = waiting ? 'waiting' : running ? 'running' : 'idle';
  const updatedAt = timestampOf(session.updatedAt);
  const sessions = context.sessions ?? new Map<string, IHarnessSessionListSession>();
  const lineage = session.lineage ?? lineageOf(session, sessions);
  return {
    sessionId: session.sessionId,
    title,
    blank: title.trim().length === 0,
    createdAt: timestampOf(session.createdAt),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : timestampOf(session.createdAt),
    workspaceId: context.workspaceId,
    workspaceTitle: context.workspaceTitle,
    pinned: context.pinned === true,
    archived: context.archived === true,
    unread: context.unread === true,
    status,
    running,
    waiting,
    depth: 0,
    forked: !!lineage.forkedFrom,
    orchestration: !!session.orchestration,
    ...(session.agentProfileId ? { agentId: session.agentProfileId } : {}),
    ...(session.room ? { room: session.room } : {}),
    conversationId: lineage.conversationId,
    ...(lineage.forkedFrom
      ? { parentSessionId: lineage.forkedFrom, parentConversationId: lineage.parentConversationId ?? lineage.forkedFrom }
      : {}),
  };
}

/**
 * @description Deterministic recency ranking (newest first, id tie-break).
 * @param {IHarnessSessionRow} left - first row.
 * @param {IHarnessSessionRow} right - second row.
 * @return {number} sort comparator value.
 * @function compareRowsByRecency
 */
export function compareRowsByRecency(left: IHarnessSessionRow, right: IHarnessSessionRow): number {
  const a = Number.isFinite(left.updatedAt) ? left.updatedAt : -Infinity;
  const b = Number.isFinite(right.updatedAt) ? right.updatedAt : -Infinity;
  if (a !== b) return b - a;
  return left.sessionId.localeCompare(right.sessionId);
}

/**
 * @description Order rows by recency or by the manual id list.
 * @summary Manual order follows `sessionIds`; unknown ids trail in recency
 * order. The updated mode is always newest first with an id tie-break.
 * @param {readonly IHarnessSessionRow[]} rows - rows to order.
 * @param {SessionsListOrderBy} orderBy - order mode.
 * @param {readonly string[]} [sessionIds] - manual order ids.
 * @return {IHarnessSessionRow[]} ordered rows.
 * @function orderSessionRows
 */
export function orderSessionRows(
  rows: readonly IHarnessSessionRow[],
  orderBy: SessionsListOrderBy,
  sessionIds: readonly string[] = []
): IHarnessSessionRow[] {
  const recency = rows.slice().sort(compareRowsByRecency);
  if (orderBy !== 'manual') return recency;
  const rank = new Map(sessionIds.map((id, index) => [id, index]));
  return recency.slice().sort((left, right) => {
    const leftRank = rank.get(left.sessionId) ?? Number.POSITIVE_INFINITY;
    const rightRank = rank.get(right.sessionId) ?? Number.POSITIVE_INFINITY;
    if (leftRank !== rightRank) return leftRank - rightRank;
    return compareRowsByRecency(left, right);
  });
}

/**
 * @description Split rows into the pinned subset and the rest.
 * @summary Preserves the incoming row order in both lists.
 * @param {readonly IHarnessSessionRow[]} rows - ordered rows.
 * @return {{pinned: IHarnessSessionRow[]; rest: IHarnessSessionRow[]}} partition.
 * @function partitionPinned
 */
export function partitionPinned(rows: readonly IHarnessSessionRow[]): {
  pinned: IHarnessSessionRow[];
  rest: IHarnessSessionRow[];
} {
  const pinned: IHarnessSessionRow[] = [];
  const rest: IHarnessSessionRow[] = [];
  for (const row of rows) {
    if (row.pinned) pinned.push(row);
    else rest.push(row);
  }
  return { pinned, rest };
}

/**
 * @description Place each forked row directly below the row it was forked from.
 * @summary Recursive: a fork of a fork nests one level deeper, and sibling forks
 * keep the incoming order. A source and its forks move together to the place of
 * the first of them, so a new fork of an old session is listed among the recent
 * ones. When the source was rewound, its forks go below the row that continues
 * it. A forked row with neither in `rows` stays at the top level, so no row is
 * ever lost.
 * @param {readonly IHarnessSessionRow[]} rows - ordered rows of one list.
 * @return {IHarnessSessionRow[]} the same rows in display order with their `depth`.
 * @function nestForkedRows
 */
export function nestForkedRows(rows: readonly IHarnessSessionRow[]): IHarnessSessionRow[] {
  const byId = new Map(rows.map((row) => [row.sessionId, row]));
  const parentOf = new Map<IHarnessSessionRow, IHarnessSessionRow | undefined>(
    rows.map((row) => [
      row,
      row.parentSessionId
        ? (byId.get(row.parentSessionId) ??
          rows.find((candidate) => candidate.conversationId === row.parentConversationId))
        : undefined,
    ])
  );
  const placed = new Set<string>();
  const nested: IHarnessSessionRow[] = [];
  const place = (row: IHarnessSessionRow, depth: number): void => {
    if (placed.has(row.sessionId)) return;
    placed.add(row.sessionId);
    nested.push({ ...row, depth });
    for (const child of rows) {
      if (parentOf.get(child) === row) place(child, depth + 1);
    }
  };
  for (const row of rows) {
    let root = row;
    const climbed = new Set<string>(); // guards against a circular lineage
    for (let parent = parentOf.get(root); parent && !climbed.has(root.sessionId); parent = parentOf.get(root)) {
      climbed.add(root.sessionId);
      root = parent;
    }
    place(root, 0);
  }
  return nested;
}

function statusOf(state: unknown): SessionRowStatus {
  if (state === 'running') return 'running';
  if (state === 'waiting') return 'waiting';
  return 'idle';
}

function collectArchivedIds(input: IDeriveGroupsInput): Set<string> {
  const archived = new Set<string>();
  for (const id of input.archivedSessionIds ?? []) {
    if (id) archived.add(id);
  }
  // A rewind archives its source on the session itself; the workspace activity
  // only reports archived sessions attached to it, which a rewind child is not.
  for (const session of input.sessions ?? []) {
    if (session.status === 'archived') archived.add(session.sessionId);
  }
  for (const workspace of input.workspaces) {
    for (const id of workspace.activity?.archivedSessionIds ?? []) {
      if (id) archived.add(id);
    }
  }
  return archived;
}

function buildGroup(
  workspace: WorkspaceView | null,
  memberIds: readonly string[],
  sessionById: Map<string, IHarnessSessionListSession>,
  options: {
    workspaceId: string | null;
    title: string;
    archived: Set<string>;
    pinned: Set<string>;
    unread: Set<string>;
    orderBy: SessionsListOrderBy;
    manualOrder: readonly string[];
    statuses: Map<string, SessionLiveState>;
  }
): IHarnessSessionGroup {
  const seen = new Set<string>();
  const rows: IHarnessSessionRow[] = [];
  for (const sessionId of memberIds) {
    if (seen.has(sessionId)) continue;
    const session = sessionById.get(sessionId);
    if (!session) continue;
    if (options.archived.has(sessionId)) continue;
    seen.add(sessionId);
    const live = options.statuses.get(sessionId);
    rows.push(
      buildSessionRow(session, {
        workspaceId: options.workspaceId ?? undefined,
        workspaceTitle: options.title || undefined,
        running: live?.running === true,
        waiting: live?.waiting === true,
        pinned: options.pinned.has(sessionId),
        unread: options.unread.has(sessionId),
        sessions: sessionById,
      })
    );
  }
  const ordered = orderSessionRows(rows, options.orderBy, options.manualOrder);
  const partitioned = partitionPinned(ordered);
  const orchestrationRows: IHarnessSessionRow[] = [];
  const agentRows: IHarnessSessionRow[] = [];
  const roomRows: IHarnessSessionRow[] = [];
  const ordinaryRows: IHarnessSessionRow[] = [];
  for (const row of partitioned.rest) {
    if (row.orchestration) orchestrationRows.push(row);
    else if (sessionById.get(row.sessionId)?.agentMain) agentRows.push(row);
    else if (row.room) roomRows.push(row);
    else ordinaryRows.push(row);
  }
  return {
    workspaceId: options.workspaceId,
    title: options.title,
    path: workspace?.path ?? '',
    ungrouped: workspace === null && options.workspaceId === null,
    workspace,
    rows: nestForkedRows(ordered),
    pinnedRows: nestForkedRows(partitioned.pinned),
    orchestrationRows: nestForkedRows(orchestrationRows),
    agentRows: nestForkedRows([...agentRows, ...roomRows]),
    unpinnedRows: nestForkedRows(ordinaryRows),
  };
}

/**
 * The state of each session: what the workspace activity said, unless a notice is newer. The
 * activity names only the active sessions, so one it leaves out was idle.
 */
function statusMapFor(
  workspace: WorkspaceView | null,
  liveStatuses?: Readonly<Record<string, SessionLiveReading>>
): Map<string, SessionLiveState> {
  const statuses = new Map<string, SessionLiveState>();
  for (const active of workspace?.activity?.activeSessions ?? []) {
    if (!active?.sessionId) continue;
    const state = statusOf(active.state);
    // `state` says `waiting` for background work too; it only counts for a server without the fields.
    statuses.set(active.sessionId, {
      running: active.running ?? state === 'running',
      waiting: active.waiting ?? state === 'waiting',
    });
  }
  const loaded = workspace?.activity?.rev ?? 0;
  for (const [sessionId, live] of Object.entries(liveStatuses ?? {})) {
    if (live.rev > loaded) statuses.set(sessionId, live);
  }
  return statuses;
}

/**
 * @description Derive the workspace groups/sections from the API snapshots.
 * @summary With a `workspaceId`, returns one scoped group containing only that
 * workspace's sessions (`workspace.sessionIds` union matching `workspaceId`),
 * with pinned, orchestration and agent main rows split out and unread marks set on non-archived rows. Without it, returns one group per host workspace
 * in host order plus a trailing ungrouped bucket for sessions not claimed by
 * any workspace. Archived sessions are hidden everywhere, so the child of a
 * rewind takes the place of its source, fork relation included; forked sessions nest below their source
 * in each list. Workspace activity maps `running`/`waiting` states onto row status.
 * Delegated child sessions (`DELEGATED_SESSION_ORIGINS`) are left out of every group.
 * @param {IDeriveGroupsInput} input - workspaces, sessions and view options.
 * @return {IHarnessSessionGroup[]} derived groups.
 * @function deriveGroups
 */
export function deriveGroups(input: IDeriveGroupsInput): IHarnessSessionGroup[] {
  const workspaces = input.workspaces ?? [];
  const sessions = (input.sessions ?? []).filter(
    (session) => !DELEGATED_SESSION_ORIGINS.has(session.origin ?? "")
  );
  const archived = collectArchivedIds(input);
  const pinned = new Set(input.pinnedSessionIds ?? []);
  const unread = new Set(input.unreadSessionIds ?? []);
  const orderBy = input.orderBy ?? 'updated';
  const sessionById = new Map(sessions.map((session) => [session.sessionId, session]));
  const scopedId = input.workspaceId ?? null;

  if (scopedId !== null) {
    const workspace = workspaces.find((candidate) => candidate.workspaceId === scopedId) ?? null;
    const members = new Set<string>(workspace?.sessionIds ?? []);
    for (const session of sessions) {
      if (session.workspaceId === scopedId) members.add(session.sessionId);
    }
    const title = workspace ? workspaceLabel(workspace) : scopedId;
    const group = buildGroup(workspace, [...members], sessionById, {
      workspaceId: scopedId,
      title,
      archived,
      pinned,
      unread,
      orderBy,
      manualOrder: workspace?.sessionIds ?? [],
      statuses: statusMapFor(workspace, input.liveStatuses),
    });
    return [group];
  }

  const groups: IHarnessSessionGroup[] = [];
  const claimed = new Set<string>();
  for (const workspace of workspaces) {
    if (claimed.has(workspace.workspaceId)) continue;
    const members = new Set<string>();
    for (const id of workspace.sessionIds ?? []) {
      if (!claimed.has(id)) members.add(id);
    }
    for (const session of sessions) {
      if (session.workspaceId === workspace.workspaceId && !claimed.has(session.sessionId)) {
        members.add(session.sessionId);
      }
    }
    const title = workspaceLabel(workspace);
    const group = buildGroup(workspace, [...members], sessionById, {
      workspaceId: workspace.workspaceId,
      title,
      archived,
      pinned,
      unread,
      orderBy,
      manualOrder: workspace.sessionIds ?? [],
      statuses: statusMapFor(workspace, input.liveStatuses),
    });
    for (const row of group.rows) claimed.add(row.sessionId);
    groups.push(group);
  }

  const looseIds = sessions
    .map((session) => session.sessionId)
    .filter((sessionId) => !claimed.has(sessionId));
  if (looseIds.length) {
    const loose = buildGroup(null, looseIds, sessionById, {
      workspaceId: null,
      title: '',
      archived,
      pinned,
      unread,
      orderBy: 'updated',
      manualOrder: [],
      statuses: statusMapFor(null, input.liveStatuses),
    });
    groups.push(loose);
  }
  return groups;
}
