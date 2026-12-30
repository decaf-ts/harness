# chat slice (S10) - review, round 1

Head reviewed: `45ca49e8`; reviewer doc commit `4d482542` (navigation class comment).

## Refusing finding

`plugins/chat/src/ui/components/navigation/navigation.component.spec.ts`, C55: the example "no reply, no reply text" is not asserted.

Proof, at the head, in `navigation.component.html`:
`@if (item.preview) {` -> `@if (true) {` and `{{ item.preview }}` -> `{{ item.preview || item.title }}`
`npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`
Output: `Test Files 44 passed (44)`, `Tests 665 passed (665)`. Required: C55 red. File restored.

Fix: in C55, point at a mark whose `preview` is `''`; assert the card has the title and no `[data-slot="preview-text"]`.

## Notes

- All other proofs pass (struct 111/111, chat 665/665, three `tsc` and `eslint` 0, structure folder only the known `usage` C48).
- DOC FIXED: `navigation.component.ts:35`.

VERDICT: CHANGES REQUESTED
STATUS: DONE
