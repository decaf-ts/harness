/**
 * @module harness-ui/workspaces/harness-workspace-sessions-list/harness-session-list.model.spec
 * @summary Unit coverage for the pure sessions list model: relative-time
 * thresholds and invalid timestamps, query sanitization, 5-row collapse with
 * blank rows, pinned partition, grouping/order modes, workspace membership,
 * archived hiding, activity status mapping and local search.
 */
import { describe, expect, it } from 'vitest';
import type { SessionSummary, WorkspaceView } from '../../api/types';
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
import type { IHarnessSessionListSession } from './harness-session-list.model';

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

    it('matches title or workspace label, excludes blank/archived and sorts by recency', () => {
      const result = deriveSearchResults({ rows, query: 'deploy', limit: 10 });
      expect(result.results.map((row) => row.sessionId)).toEqual(['c', 'a']);
      expect(result.total).toBe(2);
      expect(result.hasMore).toBe(false);

      const byWorkspace = deriveSearchResults({ rows, query: 'beta' });
      expect(byWorkspace.results.map((row) => row.sessionId)).toEqual(['b', 'c']);
    });

    it('caps results and reports hasMore', () => {
      const result = deriveSearchResults({ rows, query: 'deploy', limit: 1 });
      expect(result.results).toHaveLength(1);
      expect(result.total).toBe(2);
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
