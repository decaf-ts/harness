/**
 * @module harness-workspaces/ui/components/list/harness-session-list.model.spec
 * @summary Unit coverage for the pure sessions list model: relative-time
 * thresholds and invalid timestamps, query sanitization, pinned partition, grouping/order modes, workspace membership,
 * archived hiding, fork nesting and rewind continuation, activity status
 * mapping.
 */
import { describe, expect, it } from 'vitest';
import type { SessionSummary, WorkspaceView } from '@decaf-ts/harness-core/ui/common';
import {
  SEARCH_QUERY_MAX_LENGTH,
  buildSessionRow,
  deriveGroups,
  orderSessionRows,
  partitionPinned,
  relativeTime,
  sanitizeSearchQuery,
  timestampOf,
  workspaceLabel,
} from './harness-session-list.model';
import type { IHarnessSessionListSession, IHarnessSessionRow } from './harness-session-list.model';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

function workspace(workspaceId: string, overrides: Partial<WorkspaceView> = {}): WorkspaceView {
  return {
    workspaceId,
    path: `/workspaces/${workspaceId}`,
    title: workspaceId,
    sessionIds: [],
    createdAt: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    ...overrides,
  };
}

function session(sessionId: string, overrides: Partial<IHarnessSessionListSession> = {}): IHarnessSessionListSession {
  return {
    sessionId,
    title: sessionId,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('harness-session-list.model', () => {
  describe('timestampOf', () => {
    it('parses numbers, strings and dates and yields NaN for invalid values', () => {
      expect(timestampOf(NOW)).toBe(NOW);
      expect(timestampOf(new Date(NOW))).toBe(NOW);
      expect(timestampOf(new Date(NOW).toISOString())).toBe(NOW);
      expect(Number.isNaN(timestampOf(undefined))).toBe(true);
      expect(Number.isNaN(timestampOf(null))).toBe(true);
      expect(Number.isNaN(timestampOf('not-a-date'))).toBe(true);
      expect(Number.isNaN(timestampOf(Number.NaN))).toBe(true);
    });
  });

  describe('relativeTime', () => {
    it('covers every threshold boundary', () => {
      expect(relativeTime(NOW - 59_999, NOW)).toEqual({ bucket: 'now', count: 0 });
      expect(relativeTime(NOW - 60_000, NOW)).toEqual({ bucket: 'minutes', count: 1 });
      expect(relativeTime(NOW - 3_599_999, NOW)).toEqual({ bucket: 'minutes', count: 59 });
      expect(relativeTime(NOW - 3_600_000, NOW)).toEqual({ bucket: 'hours', count: 1 });
      expect(relativeTime(NOW - 86_399_999, NOW)).toEqual({ bucket: 'hours', count: 23 });
      expect(relativeTime(NOW - 86_400_000, NOW)).toEqual({ bucket: 'days', count: 1 });
      expect(relativeTime(NOW - (30 * DAY - 1), NOW)).toEqual({ bucket: 'days', count: 29 });
      expect(relativeTime(NOW - 30 * DAY, NOW)).toEqual({ bucket: 'months', count: 1 });
      expect(relativeTime(NOW - (365 * DAY - 1), NOW)).toEqual({ bucket: 'months', count: 12 });
      expect(relativeTime(NOW - 365 * DAY, NOW)).toEqual({ bucket: 'years', count: 1 });
      expect(relativeTime(NOW - 2 * 365 * DAY - DAY, NOW)).toEqual({ bucket: 'years', count: 2 });
    });

    it('returns null for invalid timestamps and clamps future timestamps to now', () => {
      expect(relativeTime(Number.NaN, NOW)).toBeNull();
      expect(relativeTime(NOW, Number.NaN)).toBeNull();
      expect(relativeTime(NOW + 10_000, NOW)).toEqual({ bucket: 'now', count: 0 });
    });
  });

  describe('sanitizeSearchQuery', () => {
    it('strips NUL, trims and caps at 500 code units', () => {
      expect(sanitizeSearchQuery('  hello\0 world  ')).toBe('hello world');
      expect(sanitizeSearchQuery(null)).toBe('');
      expect(sanitizeSearchQuery('   ')).toBe('');

      const long = 'a'.repeat(SEARCH_QUERY_MAX_LENGTH + 20);
      expect(sanitizeSearchQuery(long)).toHaveLength(SEARCH_QUERY_MAX_LENGTH);
    });

    it('does not split a surrogate pair at the cap', () => {
      const prefix = 'a'.repeat(SEARCH_QUERY_MAX_LENGTH - 1);
      const value = `${prefix}😀tail`;
      const sanitized = sanitizeSearchQuery(value);
      expect(sanitized).toHaveLength(SEARCH_QUERY_MAX_LENGTH - 1);
      expect(sanitized.endsWith('a')).toBe(true);
    });
  });

  describe('workspaceLabel and buildSessionRow', () => {
    it('falls back from title to path to id', () => {
      expect(workspaceLabel(workspace('ws', { title: 'Title', path: '/p' }))).toBe('Title');
      expect(workspaceLabel(workspace('ws', { title: '', path: '/p' }))).toBe('/p');
      expect(workspaceLabel(workspace('ws', { title: '', path: '' }))).toBe('ws');
    });

    it('marks empty titles as blank and maps status flags', () => {
      const blank = buildSessionRow(session('s1', { title: '   ' }), { status: 'running' });
      expect(blank.blank).toBe(true);
      expect(blank.status).toBe('running');
      expect(blank.running).toBe(true);
      expect(blank.waiting).toBe(false);

      const waiting = buildSessionRow(session('s2', { title: 'T' }), { status: 'waiting' });
      expect(waiting.blank).toBe(false);
      expect(waiting.waiting).toBe(true);

      const fallback = buildSessionRow(session('s3', { updatedAt: 'bad', createdAt: NOW }));
      expect(fallback.updatedAt).toBe(NOW);
    });

    it('takes the lineage the server sent with a page, without the other sessions', () => {
      const row = buildSessionRow(
        session('fork', {
          lineage: { conversationId: 'fork', forkedFrom: 'gone', parentConversationId: 'first' },
        })
      );
      expect(row.forked).toBe(true);
      expect(row.conversationId).toBe('fork');
      expect(row.parentSessionId).toBe('gone');
      expect(row.parentConversationId).toBe('first');
    });

    it('keeps the fork mark of a rewound fork through its known sessions', () => {
      const known = new Map<string, IHarnessSessionListSession>([
        ['source', session('source')],
        ['fork', session('fork', { origin: 'fork', parentSessionId: 'source' })],
        ['rewind', session('rewind', { origin: 'rewind', parentSessionId: 'fork', status: 'archived' })],
      ]);
      const row = buildSessionRow(
        session('fork-2', { origin: 'rewind', parentSessionId: 'rewind' }),
        { sessions: known }
      );
      expect(row.forked).toBe(true);
      expect(row.conversationId).toBe('fork');
      expect(row.parentSessionId).toBe('source');
      expect(row.parentConversationId).toBe('source');
    });
  });

  describe('orderSessionRows and partitionPinned', () => {
    const rows = [
      buildSessionRow(session('a', { updatedAt: NOW - 1000 })),
      buildSessionRow(session('b', { updatedAt: NOW })),
      buildSessionRow(session('c', { updatedAt: NOW - 1000 }), { pinned: true }),
    ];

    it('orders by recency with an id tie-break', () => {
      expect(orderSessionRows(rows, 'updated').map((row) => row.sessionId)).toEqual(['b', 'a', 'c']);
    });

    it('orders by manual ids with unknown rows trailing in recency order', () => {
      expect(orderSessionRows(rows, 'manual', ['c', 'a']).map((row) => row.sessionId)).toEqual(['c', 'a', 'b']);
    });

    it('partitions pinned rows preserving order', () => {
      const partitioned = partitionPinned(rows);
      expect(partitioned.pinned.map((row) => row.sessionId)).toEqual(['c']);
      expect(partitioned.rest.map((row) => row.sessionId)).toEqual(['a', 'b']);
    });
  });

  describe('deriveGroups', () => {
    const workspaces = [
      workspace('ws-b', { title: 'Beta', sessionIds: ['s2', 's1'], createdAt: '2020-01-02T00:00:00Z' }),
      workspace('ws-a', { title: 'Alpha', sessionIds: ['s3'] }),
    ];
    const sessions: IHarnessSessionListSession[] = [
      session('s1', { updatedAt: NOW - 3000 }),
      session('s2', { updatedAt: NOW - 1000, title: 'Second' }),
      session('s3', { updatedAt: NOW - 5000 }),
      session('s4', { updatedAt: NOW - 2000, title: 'Loose' }),
      session('s-archived', { updatedAt: NOW }),
    ];

    it('returns one scoped group with only that workspace sessions union workspaceId', () => {
      const withRuntimeWorkspace: IHarnessSessionListSession[] = [
        ...sessions,
        session('s-runtime', { workspaceId: 'ws-a', updatedAt: NOW }),
      ];
      const groups = deriveGroups({
        workspaces,
        sessions: withRuntimeWorkspace,
        workspaceId: 'ws-a',
        archivedSessionIds: ['s-archived'],
      });
      expect(groups).toHaveLength(1);
      expect(groups[0].workspaceId).toBe('ws-a');
      expect(groups[0].title).toBe('Alpha');
      expect(groups[0].rows.map((row) => row.sessionId)).toEqual(['s-runtime', 's3']);
      expect(groups[0].rows.some((row) => row.sessionId === 's-archived')).toBe(false);
    });

    it('splits pinned rows in scoped mode and supports manual order', () => {
      const [group] = deriveGroups({
        workspaces,
        sessions,
        workspaceId: 'ws-b',
        pinnedSessionIds: ['s1'],
        orderBy: 'manual',
      });
      expect(group.rows.map((row) => row.sessionId)).toEqual(['s2', 's1']);
      expect(group.pinnedRows.map((row) => row.sessionId)).toEqual(['s1']);
      expect(group.unpinnedRows.map((row) => row.sessionId)).toEqual(['s2']);
    });

    it('groups every workspace in host order and appends an ungrouped bucket', () => {
      const groups = deriveGroups({ workspaces, sessions, archivedSessionIds: ['s-archived'] });
      expect(groups.map((group) => group.workspaceId)).toEqual(['ws-b', 'ws-a', null]);
      expect(groups[0].rows.map((row) => row.sessionId)).toEqual(['s2', 's1']);
      expect(groups[1].rows.map((row) => row.sessionId)).toEqual(['s3']);
      expect(groups[2].ungrouped).toBe(true);
      expect(groups[2].rows.map((row) => row.sessionId)).toEqual(['s4']);
    });

    it('hides workspace-archived sessions and maps activity state to row status', () => {
      const withActivity = [
        workspace('ws-b', {
          title: 'Beta',
          sessionIds: ['s1', 's2'],
          activity: {
            archivedSessionIds: ['s2'],
            activeSessions: [
              { sessionId: 's1', state: 'running' },
              { sessionId: 's2', state: 'waiting' },
            ],
          },
        }),
      ];
      const [group] = deriveGroups({ workspaces: withActivity, sessions, workspaceId: 'ws-b' });
      expect(group.rows.map((row) => row.sessionId)).toEqual(['s1']);
      expect(group.rows[0].status).toBe('running');
      expect(group.rows[0].running).toBe(true);
    });

    it('renders a session listed in two workspaces only once in the first group', () => {
      const sharedWorkspaces = [
        workspace('ws-one', { title: 'One', sessionIds: ['shared', 'only-one'] }),
        workspace('ws-two', { title: 'Two', sessionIds: ['shared', 'only-two'] }),
      ];
      const sharedSessions = [
        session('shared', { updatedAt: NOW }),
        session('only-one', { updatedAt: NOW - 1000 }),
        session('only-two', { updatedAt: NOW - 2000 }),
      ];
      const groups = deriveGroups({ workspaces: sharedWorkspaces, sessions: sharedSessions });
      expect(groups).toHaveLength(2);
      expect(groups[0].rows.map((row) => row.sessionId)).toEqual(['shared', 'only-one']);
      expect(groups[1].rows.map((row) => row.sessionId)).toEqual(['only-two']);
    });

    it('keeps an empty scoped group for an unknown workspace id', () => {
      const [group] = deriveGroups({ workspaces, sessions, workspaceId: 'missing' });
      expect(group.workspaceId).toBe('missing');
      expect(group.title).toBe('missing');
      expect(group.rows).toEqual([]);
    });

    it('leaves delegated child sessions out of every group, even when they carry the workspace', () => {
      const workspaceWithChildren = workspace('ws-c', {
        title: 'Children',
        sessionIds: ['root', 'helper', 'team', 'workflow', 'fork'],
      });
      const rows: IHarnessSessionListSession[] = [
        session('root', { workspaceId: 'ws-c' }),
        session('helper', { workspaceId: 'ws-c', origin: 'subagent', parentSessionId: 'root' }),
        session('team', { workspaceId: 'ws-c', origin: 'agentic', parentSessionId: 'root' }),
        session('workflow', { workspaceId: 'ws-c', origin: 'workflow', parentSessionId: 'root' }),
        session('fork', { workspaceId: 'ws-c', origin: 'fork', parentSessionId: 'root' }),
        session('loose-helper', { workspaceId: 'ws-c', origin: 'subagent' }),
      ];
      const scoped = deriveGroups({
        workspaces: [workspaceWithChildren],
        sessions: rows,
        workspaceId: 'ws-c',
      });
      expect(scoped[0].rows.map((row) => row.sessionId)).toEqual(['root', 'fork']);

      const all = deriveGroups({ workspaces: [workspaceWithChildren], sessions: rows });
      expect(all.flatMap((group) => group.rows).map((row) => row.sessionId)).toEqual([
        'root',
        'fork',
      ]);
    });

    it('never shows an archived row, nor a pinned one that is archived', () => {
      const withArchived = workspace('ws-f', {
        title: 'Filter',
        sessionIds: ['live', 'old'],
        activity: { archivedSessionIds: ['old'], activeSessions: [] },
      });
      const [group] = deriveGroups({
        workspaces: [withArchived],
        sessions: [session('live', { updatedAt: NOW - 1000 }), session('old', { updatedAt: NOW })],
        workspaceId: 'ws-f',
        pinnedSessionIds: ['live', 'old'],
      });
      expect(group.rows.map((row) => row.sessionId)).toEqual(['live']);
      expect(group.pinnedRows.map((row) => row.sessionId)).toEqual(['live']);
    });

    it('nests a fork by the lineage of the server, without the archived sessions between them', () => {
      const [group] = deriveGroups({
        workspaces: [workspace('ws-l')],
        workspaceId: 'ws-l',
        sessions: [
          session('fork', { workspaceId: 'ws-l', updatedAt: NOW, lineage: { conversationId: 'fork', forkedFrom: 'gone', parentConversationId: 'first' } }),
          session('goes-on', { workspaceId: 'ws-l', updatedAt: NOW - 1000, origin: 'rewind', parentSessionId: 'gone', lineage: { conversationId: 'first' } }),
        ],
      });
      expect(group.rows.map((row) => [row.sessionId, row.depth, row.forked])).toEqual([['goes-on', 0, false], ['fork', 1, true]]);
    });

    it('hides a session whose own status is archived, even when the activity omits it', () => {
      const [group] = deriveGroups({
        workspaces: [workspace('ws-s', { sessionIds: ['live', 'gone'] })],
        workspaceId: 'ws-s',
        sessions: [
          session('live', { workspaceId: 'ws-s', updatedAt: NOW - 1000 }),
          session('gone', { workspaceId: 'ws-s', updatedAt: NOW, status: 'archived' }),
        ],
        unreadSessionIds: ['gone'],
      });
      expect(group.rows.map((row) => row.sessionId)).toEqual(['live']);
      expect(group.unpinnedRows.map((row) => row.sessionId)).toEqual(['live']);
    });

    it('keeps the fork mark of a fork whose source is archived, at the top level', () => {
      const [group] = deriveGroups({
        workspaces: [workspace('ws-a', { sessionIds: ['child'] })],
        workspaceId: 'ws-a',
        sessions: [
          session('child', { workspaceId: 'ws-a', origin: 'fork', parentSessionId: 'source' }),
          session('source', { workspaceId: 'ws-a', origin: 'fork', status: 'archived' }),
        ],
      });
      expect(group.rows.map((row) => [row.sessionId, row.depth, row.forked, row.parentSessionId])).toEqual([
        ['child', 0, true, 'source'],
      ]);
    });

    it('nests the fork of a fork by lineage when the source between them is archived', () => {
      const [group] = deriveGroups({
        workspaces: [workspace('ws-d')],
        workspaceId: 'ws-d',
        sessions: [
          session('grandchild', {
            workspaceId: 'ws-d',
            updatedAt: NOW,
            lineage: { conversationId: 'grandchild', forkedFrom: 'fork', parentConversationId: 'root' },
          }),
          session('fork', { workspaceId: 'ws-d', updatedAt: NOW - 1000, status: 'archived' }),
          session('root-2', { workspaceId: 'ws-d', updatedAt: NOW - 2000, lineage: { conversationId: 'root' } }),
        ],
      });
      expect(group.rows.map((row) => [row.sessionId, row.depth, row.forked])).toEqual([
        ['root-2', 0, false],
        ['grandchild', 1, true],
      ]);
    });
  });

  describe('orchestrations', () => {
    const orchestrationSession = (sessionId: string, overrides: Partial<IHarnessSessionListSession> = {}) =>
      session(sessionId, {
        workspaceId: 'ws-o',
        updatedAt: NOW,
        orchestration: { teamId: 'team-1', worktrees: false },
        ...overrides,
      });
    const derive = (sessions: IHarnessSessionListSession[], pinnedSessionIds: string[] = []) =>
      deriveGroups({ workspaces: [workspace('ws-o')], workspaceId: 'ws-o', sessions, pinnedSessionIds })[0];

    it('an orchestration is in its own list, and not in the ordinary one', () => {
      const group = derive([
        orchestrationSession('orch'),
        session('plain', { workspaceId: 'ws-o', updatedAt: NOW - 1000 }),
      ]);
      expect(group.orchestrationRows.map((row) => row.sessionId)).toEqual(['orch']);
      expect(group.orchestrationRows[0].orchestration).toBe(true);
      expect(group.unpinnedRows.map((row) => row.sessionId)).toEqual(['plain']);
      expect(group.unpinnedRows[0].orchestration).toBe(false);
      expect(group.rows.map((row) => row.sessionId)).toEqual(['orch', 'plain']);
    });

    it('a pinned one is only in the pinned list', () => {
      const group = derive([orchestrationSession('orch')], ['orch']);
      expect(group.pinnedRows.map((row) => row.sessionId)).toEqual(['orch']);
      expect(group.orchestrationRows).toEqual([]);
      expect(group.unpinnedRows).toEqual([]);
    });

    it('a fork of it is ordinary', () => {
      const group = derive([
        orchestrationSession('orch'),
        session('fork', {
          workspaceId: 'ws-o',
          origin: 'fork',
          parentSessionId: 'orch',
          updatedAt: NOW - 1000,
        }),
      ]);
      expect(group.orchestrationRows.map((row) => row.sessionId)).toEqual(['orch']);
      expect(group.unpinnedRows.map((row) => [row.sessionId, row.orchestration])).toEqual([['fork', false]]);
    });

    it('a conversation of a task is in no list', () => {
      const groups = deriveGroups({
        workspaces: [workspace('ws-o')],
        workspaceId: 'ws-o',
        sessions: [
          session('task', { workspaceId: 'ws-o', origin: 'agentic', taskId: 'task-1' }),
          orchestrationSession('orch'),
        ],
      });
      expect(groups[0].rows.map((row) => row.sessionId)).toEqual(['orch']);
      expect(groups[0].orchestrationRows.map((row) => row.sessionId)).toEqual(['orch']);
      expect(groups[0].unpinnedRows).toEqual([]);
      expect(groups[0].pinnedRows).toEqual([]);
    });
  });

  describe('agents', () => {
    const agentSession = (sessionId: string, overrides: Partial<IHarnessSessionListSession> = {}) =>
      session(sessionId, {
        workspaceId: 'ws-a',
        updatedAt: NOW,
        agentMain: true,
        agentProfileId: 'agent-1',
        ...overrides,
      });
    const derive = (sessions: IHarnessSessionListSession[], pinnedSessionIds: string[] = []) =>
      deriveGroups({ workspaces: [workspace('ws-a')], workspaceId: 'ws-a', sessions, pinnedSessionIds })[0];

    it('a main conversation is only in its section', () => {
      const ordinary = derive([agentSession('main')]);
      expect(ordinary.agentRows.map((row) => row.sessionId)).toEqual(['main']);
      expect(ordinary.unpinnedRows).toEqual([]);

      const pinned = derive([agentSession('main')], ['main']);
      expect(pinned.pinnedRows.map((row) => row.sessionId)).toEqual(['main']);
      expect(pinned.agentRows).toEqual([]);

      const open = deriveGroups({
        workspaces: [workspace('ws-a', { sessionIds: ['other'] })],
        workspaceId: 'ws-a',
        sessions: [
          agentSession('open', { workspaceId: 'ws-a' }),
          session('other', { workspaceId: 'ws-a', updatedAt: NOW - 1000 }),
        ],
      })[0];
      expect(open.agentRows.map((row) => row.sessionId)).toEqual(['open']);
      expect(open.unpinnedRows.map((row) => row.sessionId)).toEqual(['other']);

      const fork = derive([
        agentSession('main'),
        session('fork', {
          workspaceId: 'ws-a',
          origin: 'fork',
          parentSessionId: 'main',
          updatedAt: NOW - 1000,
        }),
      ]);
      expect(fork.agentRows.map((row) => row.sessionId)).toEqual(['main']);
      expect(fork.unpinnedRows.map((row) => [row.sessionId, row.agentId])).toEqual([['fork', undefined]]);
    });
  });

  describe('rooms', () => {
    const roomSession = (sessionId: string, overrides: Partial<IHarnessSessionListSession> = {}) =>
      session(sessionId, {
        workspaceId: 'ws-r',
        updatedAt: NOW,
        room: { members: ['agent-1'] },
        ...overrides,
      });
    const derive = (sessions: IHarnessSessionListSession[], pinnedSessionIds: string[] = []) =>
      deriveGroups({ workspaces: [workspace('ws-r')], workspaceId: 'ws-r', sessions, pinnedSessionIds })[0];

    it('a room is only in the section of the agents', () => {
      const agent = session('main', {
        workspaceId: 'ws-r',
        updatedAt: NOW - 1000,
        agentMain: true,
        agentProfileId: 'agent-1',
      });
      const group = derive([roomSession('room'), agent, session('plain', { workspaceId: 'ws-r', updatedAt: NOW - 2000 })]);
      expect(group.agentRows.map((row) => row.sessionId)).toEqual(['main', 'room']);
      expect(group.agentRows[1].room).toEqual({ members: ['agent-1'] });
      expect(group.unpinnedRows.map((row) => row.sessionId)).toEqual(['plain']);

      const pinned = derive([roomSession('room'), agent], ['room']);
      expect(pinned.pinnedRows.map((row) => row.sessionId)).toEqual(['room']);
      expect(pinned.agentRows.map((row) => row.sessionId)).toEqual(['main']);
      expect(pinned.unpinnedRows).toEqual([]);

      const fork = derive([
        roomSession('room'),
        session('fork', {
          workspaceId: 'ws-r',
          origin: 'fork',
          parentSessionId: 'room',
          updatedAt: NOW - 1000,
        }),
      ]);
      expect(fork.agentRows.map((row) => row.sessionId)).toEqual(['room']);
      expect(fork.unpinnedRows.map((row) => [row.sessionId, row.room])).toEqual([['fork', undefined]]);

      const fresh = buildSessionRow(roomSession('fresh', { room: { members: [] } }));
      const noticed = derive([agent, roomSession('fresh', { room: { members: [] } })]);
      expect(fresh.room).toEqual({ members: [] });
      expect(noticed.agentRows.map((row) => [row.sessionId, row.room])).toEqual([
        ['main', undefined],
        ['fresh', { members: [] }],
      ]);
      expect(noticed.unpinnedRows).toEqual([]);
    });
  });

  describe('fork nesting', () => {
    const fork = (id: string, parentSessionId: string, updatedAt = NOW): IHarnessSessionListSession =>
      session(id, { parentSessionId, origin: 'fork', workspaceId: 'ws', updatedAt });
    const root = (id: string, updatedAt: number): IHarnessSessionListSession =>
      session(id, { workspaceId: 'ws', updatedAt });
    const shape = (rows: readonly IHarnessSessionRow[]): [string, number, boolean][] =>
      rows.map((row) => [row.sessionId, row.depth, row.forked]);
    const derive = (sessions: IHarnessSessionListSession[], pinnedSessionIds: string[] = []) =>
      deriveGroups({ workspaces: [workspace('ws')], sessions, workspaceId: 'ws', pinnedSessionIds })[0];

    it('lists every fork once, directly below its source, recursively', () => {
      const group = derive([
        fork('grandchild', 'child-a'),
        fork('child-b', 'old', NOW - 3000),
        fork('child-a', 'old', NOW - 2000),
        root('new', NOW - 4000),
        root('old', NOW - 5000),
      ]);
      const expected = [
        ['old', 0, false],
        ['child-a', 1, true],
        ['grandchild', 2, true],
        ['child-b', 1, true],
        ['new', 0, false],
      ];
      expect(shape(group.rows)).toEqual(expected);
      expect(shape(group.unpinnedRows)).toEqual(expected);
    });

    it('keeps a fork whose source is not listed at the top level', () => {
      expect(shape(derive([fork('orphan', 'gone'), root('a', NOW - 1000)]).rows)).toEqual([
        ['orphan', 0, true],
        ['a', 0, false],
      ]);
    });

    it('nests inside each section when only the source is pinned', () => {
      const group = derive([root('source', NOW - 1000), fork('child', 'source')], ['source']);
      expect(shape(group.pinnedRows)).toEqual([['source', 0, false]]);
      expect(shape(group.unpinnedRows)).toEqual([['child', 0, true]]);
    });

    it('does not lose rows whose lineage is circular', () => {
      const rows = derive([fork('a', 'b'), fork('b', 'a'), fork('self', 'self')]).rows;
      expect(rows.map((row) => row.sessionId).sort()).toEqual(['a', 'b', 'self']);
    });

    it('shows only the last child of a chain of rewinds, in the place of the first source', () => {
      const rewound = { origin: 'rewind', workspaceId: 'ws' };
      const group = derive([
        session('source', { workspaceId: 'ws', status: 'archived' }),
        session('first', { ...rewound, parentSessionId: 'source', status: 'archived' }),
        session('second', { ...rewound, parentSessionId: 'first', status: 'active' }),
      ]);
      expect(shape(group.rows)).toEqual([['second', 0, false]]);
    });

    describe('after a rewind', () => {
      const archived = (row: IHarnessSessionListSession): IHarnessSessionListSession => ({ ...row, status: 'archived' });
      const rewind = (id: string, parentSessionId: string, updatedAt = NOW): IHarnessSessionListSession =>
        session(id, { parentSessionId, origin: 'rewind', workspaceId: 'ws', status: 'active', updatedAt });

      it('keeps a rewound fork below its source, with the fork mark', () => {
        const group = derive([
          rewind('fork-2', 'fork-1'),
          archived(rewind('fork-1', 'fork')),
          archived(fork('fork', 'source')),
          root('source', NOW - 1000),
        ]);
        expect(shape(group.rows)).toEqual([
          ['source', 0, false],
          ['fork-2', 1, true],
        ]);
      });

      it('nests the forks of a rewound source below its live continuation', () => {
        const group = derive([
          rewind('source-2', 'source-1', NOW - 3000),
          archived(rewind('source-1', 'source')),
          archived(root('source', NOW)),
          fork('fork-of-source', 'source', NOW - 1000),
          fork('fork-of-rewind', 'source-1', NOW - 2000),
        ]);
        expect(shape(group.rows)).toEqual([
          ['source-2', 0, false],
          ['fork-of-source', 1, true],
          ['fork-of-rewind', 1, true],
        ]);
      });

      it('keeps every level when a source, its fork and the fork of that fork were all rewound', () => {
        const group = derive([
          rewind('grandchild-1', 'grandchild'),
          archived(fork('grandchild', 'fork')),
          rewind('fork-1', 'fork'),
          archived(fork('fork', 'source')),
          rewind('source-1', 'source'),
          archived(root('source', NOW)),
        ]);
        expect(shape(group.rows)).toEqual([
          ['source-1', 0, false],
          ['fork-1', 1, true],
          ['grandchild-1', 2, true],
        ]);
      });

      it('prefers the exact source when it is listed next to a rewind of it', () => {
        const group = derive([
          rewind('source-1', 'source'),
          root('source', NOW - 1000),
          fork('fork', 'source', NOW - 2000),
        ]);
        expect(shape(group.rows)).toEqual([
          ['source-1', 0, false],
          ['source', 0, false],
          ['fork', 1, true],
        ]);
      });
    });
  });
});

// Keep the imported SessionSummary type exercised for type-checking of the fixture contract.
const _summaryCheck: SessionSummary = { sessionId: 'x', title: 'x', createdAt: NOW, updatedAt: NOW };
void _summaryCheck;
