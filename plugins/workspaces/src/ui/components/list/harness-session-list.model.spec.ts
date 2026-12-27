/**
 * @module harness-workspaces/ui/components/list/harness-session-list.model.spec
 * @summary Unit coverage for the pure sessions list model: relative-time
 * thresholds and invalid timestamps, query sanitization, 5-row collapse with
 * blank rows, pinned partition, grouping/order modes, workspace membership,
 * archived hiding, fork nesting and rewind continuation, activity status
 * mapping and local search.
 */
import { describe, expect, it } from 'vitest';
import type { SessionSummary, WorkspaceView } from '@decaf-ts/harness-core/ui/common';
import {
  COLLAPSED_SESSION_LIMIT,
  SEARCH_QUERY_MAX_LENGTH,
  buildSessionRow,
  collapseSessionRows,
  deriveGroups,
  deriveSearchResults,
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

  describe('collapseSessionRows', () => {
    it('shows 5 ordinary rows and counts the overflow while collapsed', () => {
      const rows = Array.from({ length: 7 }, (_, index) =>
        buildSessionRow(session(`s${index}`, { updatedAt: NOW - index }))
      );
      const result = collapseSessionRows(rows, true);
      expect(result.visible).toHaveLength(COLLAPSED_SESSION_LIMIT);
      expect(result.hiddenCount).toBe(2);
      expect(result.canToggle).toBe(true);
    });

    it('expands to all rows while keeping the toggle available', () => {
      const rows = Array.from({ length: 7 }, (_, index) => buildSessionRow(session(`s${index}`)));
      const result = collapseSessionRows(rows, false);
      expect(result.visible).toHaveLength(7);
      expect(result.hiddenCount).toBe(0);
      expect(result.canToggle).toBe(true);
    });

    it('always shows blank rows without counting them toward the limit', () => {
      const rows = [
        ...Array.from({ length: 5 }, (_, index) => buildSessionRow(session(`s${index}`))),
        buildSessionRow(session('blank', { title: '' })),
        buildSessionRow(session('s6')),
      ];
      const result = collapseSessionRows(rows, true);
      expect(result.visible.map((row) => row.sessionId)).toContain('blank');
      expect(result.visible).toHaveLength(6);
      expect(result.hiddenCount).toBe(1);
      expect(result.canToggle).toBe(true);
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

    it('shows archived rows in place when the show filter is chosen and only archived rows for the archived-only filter', () => {
      const withArchived = workspace('ws-f', {
        title: 'Filter',
        sessionIds: ['live', 'old'],
        activity: { archivedSessionIds: ['old'], activeSessions: [] },
      });
      const pair = [
        session('live', { updatedAt: NOW - 1000 }),
        session('old', { title: 'Old', updatedAt: NOW }),
      ];
      const hidden = deriveGroups({ workspaces: [withArchived], sessions: pair, workspaceId: 'ws-f' });
      expect(hidden[0].rows.map((row) => row.sessionId)).toEqual(['live']);

      const shown = deriveGroups({
        workspaces: [withArchived],
        sessions: pair,
        workspaceId: 'ws-f',
        archivedFilter: 'show',
      });
      expect(shown[0].rows.map((row) => row.sessionId)).toEqual(['old', 'live']);
      expect(shown[0].rows.find((row) => row.sessionId === 'old')?.archived).toBe(true);
      expect(shown[0].rows.find((row) => row.sessionId === 'live')?.archived).toBe(false);

      const only = deriveGroups({
        workspaces: [withArchived],
        sessions: pair,
        workspaceId: 'ws-f',
        archivedFilter: 'only',
      });
      expect(only[0].rows.map((row) => row.sessionId)).toEqual(['old']);
      expect(only[0].rows[0].archived).toBe(true);
    });

    it('omits workspaces with no archived sessions from the archived-only groups', () => {
      const withArchive = workspace('ws-a', {
        title: 'Has archive',
        sessionIds: ['live-a', 'old-a'],
        activity: { archivedSessionIds: ['old-a'], activeSessions: [] },
      });
      const withoutArchive = workspace('ws-b', {
        title: 'No archive',
        sessionIds: ['live-b'],
        activity: { archivedSessionIds: [], activeSessions: [] },
      });
      const groups = deriveGroups({
        workspaces: [withArchive, withoutArchive],
        sessions: [
          session('live-a', { workspaceId: 'ws-a' }),
          session('old-a', { workspaceId: 'ws-a' }),
          session('live-b', { workspaceId: 'ws-b' }),
        ],
        archivedFilter: 'only',
      });
      expect(groups.map((group) => group.workspaceId)).toEqual(['ws-a']);
      expect(groups[0].rows.map((row) => row.sessionId)).toEqual(['old-a']);
    });

    it('never puts an archived row in the pinned section', () => {
      const withArchived = workspace('ws-f', {
        title: 'Filter',
        sessionIds: ['live', 'old'],
        activity: { archivedSessionIds: ['old'], activeSessions: [] },
      });
      const [group] = deriveGroups({
        workspaces: [withArchived],
        sessions: [session('live', { updatedAt: NOW - 1000 }), session('old', { updatedAt: NOW })],
        workspaceId: 'ws-f',
        archivedFilter: 'show',
        pinnedSessionIds: ['live', 'old'],
      });
      expect(group.pinnedRows.map((row) => row.sessionId)).toEqual(['live']);
      expect(group.unpinnedRows.map((row) => row.sessionId)).toEqual(['old']);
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

    it('keeps a fork next to its source when the group collapses', () => {
      const roots = Array.from({ length: 7 }, (_, index) => root(`s${index}`, NOW - index * 1000));
      const rows = derive([
        ...roots,
        fork('child-shown', 's4', NOW - 4500),
        fork('child-hidden', 's5', NOW - 5500),
      ]).unpinnedRows;
      const result = collapseSessionRows(rows, true);
      expect(result.visible.map((row) => row.sessionId)).toEqual(['s0', 's1', 's2', 's3', 's4', 'child-shown']);
      expect(result.hiddenCount).toBe(3);
      expect(result.canToggle).toBe(true);
    });

    it('shows a new fork of an old session while the group is collapsed', () => {
      const roots = Array.from({ length: 7 }, (_, index) => root(`s${index}`, NOW - (index + 1) * 1000));
      const { visible } = collapseSessionRows(derive([...roots, fork('new-fork', 's6')]).unpinnedRows, true);
      expect(visible.map((row) => row.sessionId)).toEqual(['s6', 'new-fork', 's0', 's1', 's2', 's3']);
    });
  });

  describe('deriveSearchResults', () => {
    const rows = [
      buildSessionRow(session('a', { title: 'Deploy pipeline', updatedAt: NOW - 2000 }), {
        workspaceTitle: 'Alpha',
      }),
      buildSessionRow(session('b', { title: 'Fix tests', updatedAt: NOW }), { workspaceTitle: 'Beta' }),
      buildSessionRow(session('c', { title: 'Deploy notes', updatedAt: NOW - 1000 }), {
        workspaceTitle: 'Beta',
      }),
      buildSessionRow(session('blank', { title: '' }), { workspaceTitle: 'Alpha' }),
      buildSessionRow(session('archived', { title: 'Deploy archived' }), { archived: true }),
    ];

    it('matches title or workspace label, excludes blank rows and searches archived rows the view passes in', () => {
      const result = deriveSearchResults({ rows, query: 'deploy', limit: 10 });
      expect(result.results.map((row) => row.sessionId)).toEqual(['archived', 'c', 'a']);
      expect(result.total).toBe(3);
      expect(result.hasMore).toBe(false);

      const byWorkspace = deriveSearchResults({ rows, query: 'beta' });
      expect(byWorkspace.results.map((row) => row.sessionId)).toEqual(['b', 'c']);
    });

    it('caps results and reports hasMore', () => {
      const result = deriveSearchResults({ rows, query: 'deploy', limit: 1 });
      expect(result.results).toHaveLength(1);
      expect(result.total).toBe(3);
      expect(result.hasMore).toBe(true);
    });

    it('returns nothing for an empty or sanitized-away query', () => {
      expect(deriveSearchResults({ rows, query: '   ' })).toEqual({ results: [], total: 0, hasMore: false });
      expect(deriveSearchResults({ rows, query: '\0' })).toEqual({ results: [], total: 0, hasMore: false });
    });
  });
});

// Keep the imported SessionSummary type exercised for type-checking of the fixture contract.
const _summaryCheck: SessionSummary = { sessionId: 'x', title: 'x', createdAt: NOW, updatedAt: NOW };
void _summaryCheck;
