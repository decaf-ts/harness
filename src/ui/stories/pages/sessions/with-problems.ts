/**
 * @module stories/pages/sessions/with-problems
 * @description Mock session "With problems": a failed tool, an error turn, a cancelled turn and a refused Gen UI block.
 */
import type { MockSession } from '../session-fixture';

/** A fence the server guard refuses: the node type is not in the component vocabulary. */
const REFUSED_FENCE = '\n\n```decaf-ui\n{"items":[{"type":"sparkline","values":[29,49,99]}]}\n```\n\n';

/**
 * @description The "With problems" session: every failure state the chat can draw.
 * @const withProblems
 * @memberOf module:stories/pages/sessions/with-problems
 */
export const withProblems: MockSession = {
  id: 'with-problems',
  title: 'With problems',
  at: '2026-12-21T15:25:00Z',
  turns: [
    {
      ask: 'Run the pricing test suite.',
      words: ['pricing', 'failing', 'test_run', 'suite'],
      tools: [
        {
          name: 'shell',
          args: { command: 'npm test -- src/pricing/discount.spec.ts' },
          result: [
            'FAIL src/pricing/discount.spec.ts',
            '  discount rounding',
            '    ✕ rounds 12.5% on 19.99 to 2.50 (received 2.49)',
            '',
            'Tests: 1 failed, 1 total',
          ].join('\n'),
          isError: true,
          error: 'npm test exited with code 1',
        },
      ],
      answer: 'The pricing suite fails on the discount rounding check; the fix belongs in the rounding helper.',
    },
    {
      ask: 'Summarise the failures in one paragraph.',
      words: ['failure', 'summarise', 'paragraph', 'provider'],
      answer: '',
      error: 'The provider closed the connection before the answer completed.',
    },
    {
      ask: 'Draft a release note for the pricing fix.',
      words: ['release_note', 'draft', 'cancel', 'stopped'],
      answer: '',
      cancelled: true,
    },
    {
      ask: 'Draw the pricing tiers as cards.',
      words: ['tiers', 'widget', 'refused', 'fallback'],
      answer: 'Here is the pricing overview.' + REFUSED_FENCE,
    },
  ],
};
