# Review round 1 — commands-parity F1 fix

Head reviewed: `bd883cbe` (`DECAF-895 fix(commands): let Enter submit and Tab move focus
when the command menu is empty`). Incremental diff only (`git show bd883cbe`):
`chat-composer.component.ts` (+4/-3: Tab and Enter intercepted only when
`slashActiveDescendant() !== null`, JSDoc updated), READMEs (`chat-composer`,
`chat-slash-commands`, `harness-workspace-chat`), specs (`chat-composer`,
`harness-workspace-chat`), `checks.md` / `FINAL-REPORT.md` N5 wording, and the
round-0 review evidence.

## Specs

`NO_COLOR=1 npm run test:frontend -- '../ui/agent/components/chat-composer/*.spec.ts'
'../ui/agent/components/chat-slash-commands/*.spec.ts'
'../ui/harness/workspaces/harness-workspace-chat/*.spec.ts'` -> 4 files, 108 passed
(new F1 tests included: composer no-candidate Enter/Tab and multi-line; workspace
`/nope` + Enter, Tab/Shift+Tab, `/compactar` alias, `/only-model` hidden skill).
The highlighted-candidate composer test now passes an explicit
`slashActiveDescendant` and keeps its pick assertions. No test weakened.

## Live run at the head

Scratch copy of HEAD (`git archive`), linked `node_modules`, `build-scripts --dev`,
mock LLM on `127.0.0.1:4891`, `ng serve` on `127.0.0.1:4892`, fresh
`HARNESS__HOME`/`PERSISTENCE__ROOT`, one workspace, bundled `genui` skill plus a
`user-invocable: false` skill `only-model` in the scratch home. Scrubbed
`index.html` injected the API base in the scratch copy only.

- `/nope` (no space): menu shows `No matching commands`, `aria-activedescendant`
  null; Enter -> toast `Unknown command: /nope`, draft stays `/nope`, no POST
  `/commands`/`/messages`, no command row. Tab -> focus moves to the composer's
  `Clear field` button (menu stays open); Shift+Tab returns to the textarea; no
  request. F1 fixed.
- Skill name in full: `/genui` -> one option highlighted, Enter inserts `/genui `
  in the draft, no dispatch. `/only-model` -> empty menu, Enter -> toast
  `Unknown command: /only-model`, draft stays, no request.
- Command name in full: `/goal` -> one option highlighted, Enter claims it (chip
  shown, draft cleared). `/plano` (pt alias, empty menu) -> Enter posts
  `{ "line": "/plano" }`, row `/plano Done Plan mode on`, draft clears.
- Multi-line: `/nope` + Shift+Enter -> `/nope\n`, menu closes; `second line` +
  Enter -> `Unknown command: /nope`, draft stays `/nope\nsecond line`, no request.
  `hello` + Shift+Enter + `world` + Enter -> `POST /messages` with
  `hello\nworld`, user bubble rendered, draft clears.
- IME composition: `KeyboardEvent('keydown', { key: 'Enter', isComposing: true })`
  on the textarea with the open empty menu and with a highlighted candidate:
  `defaultPrevented` false, no submit, no pick, no POST.
- Highlighted candidate: `/cpt` (aria-activedescendant `…-option-0`) + Enter ->
  `{ "line": "/compact" }`, row `/compact Done No compactable history yet.`, draft
  clears, no unknown toast; `/cpt` + Tab -> same dispatch.

## Notes

- Flagged decisions from ROUND-1-REPORT.md: native Tab target (`Clear field` button)
  and the multi-line `/…` draft staying on the typed-command path are both sound
  and match the live behaviour; the latter keeps C24 (never downgrade `/…` to a
  prompt).
- No new code defect. Neighbour commits between round 0 and round 1
  (`32e647dd`, `0ef7687c`, `ddebcee8`, etc.) are outside this incremental diff.

## Token report

- reviewer: not available

APPROVED
STATUS: DONE
