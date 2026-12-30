/**
 * @module stories/pages/sessions/bug-fix
 * @description Mock session "Bug fix": reasoning, read/search/edit/test tool rows and a final answer with code.
 */
import type { MockSession } from '../session-fixture';

const FINAL_ANSWER = [
  'The cause was an early exit in `lineTotal`: once the quantity went past ten the function returned the subtotal before the tax pass ran.',
  '',
  '```ts',
  '// src/sales/invoice.ts',
  'export function lineTotal(cents: number, quantity: number, taxRate: number): number {',
  '  const subtotal = cents * quantity;',
  '  const tax = Math.round(subtotal * taxRate);',
  '  return subtotal + tax;',
  '}',
  '```',
  '',
  'I added a regression test for quantity 12 with a 7% tax rate; the suite is green.',
].join('\n');

/**
 * @description The "Bug fix" session: a reasoning step, four tool calls with results and the patched code.
 * @const bugFix
 * @memberOf module:stories/pages/sessions/bug-fix
 */
export const bugFix: MockSession = {
  id: 'bug-fix',
  title: 'Bug fix',
  at: '2026-12-21T12:05:00Z',
  turns: [
    {
      ask: 'The invoice total drops tax when the quantity is above ten. Fix it.',
      words: ['invoice', 'tax', 'quantity', 'hotfix'],
      reasoning:
        'The report narrows the bug to quantities above ten. I will read the invoice helper, search for the early branch, fix the calculation, and rerun the tax tests.',
      tools: [
        {
          name: 'fs_read',
          args: { path: 'src/sales/invoice.ts' },
          result: [
            'export function lineTotal(cents: number, quantity: number, taxRate: number): number {',
            '  const subtotal = cents * quantity;',
            '  if (quantity > 10) return subtotal;',
            '  return subtotal + Math.round(subtotal * taxRate);',
            '}',
          ].join('\n'),
        },
        {
          name: 'grep',
          args: { pattern: 'quantity > 10', path: 'src/sales' },
          result: 'src/sales/invoice.ts:3:  if (quantity > 10) return subtotal;',
        },
        {
          name: 'fs_edit',
          args: {
            path: 'src/sales/invoice.ts',
            old_string: '  if (quantity > 10) return subtotal;\n  return subtotal + Math.round(subtotal * taxRate);',
            new_string: '  const tax = Math.round(subtotal * taxRate);\n  return subtotal + tax;',
          },
          result: 'Updated src/sales/invoice.ts',
        },
        {
          name: 'shell',
          args: { command: 'npm test -- src/sales/invoice.spec.ts' },
          result: [
            'PASS src/sales/invoice.spec.ts',
            '  lineTotal',
            '    ✓ keeps tax above quantity 10',
            '    ✓ rounds tax to the nearest cent',
            '',
            'Tests: 2 passed, 2 total',
          ].join('\n'),
        },
      ],
      answer: FINAL_ANSWER,
    },
  ],
};
