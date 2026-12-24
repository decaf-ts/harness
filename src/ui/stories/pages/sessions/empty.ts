/**
 * @module stories/pages/sessions/empty
 * @description Mock session "Empty": a session with no message yet.
 */
import type { MockSession } from '../session-fixture';

/**
 * @description The "Empty" session: no turns, so the page shows the greeting and the composer.
 * @const emptySession
 * @memberOf module:stories/pages/sessions/empty
 */
export const emptySession: MockSession = {
  id: 'empty',
  title: 'Empty',
  at: '2026-12-22T09:00:00Z',
  turns: [],
};
