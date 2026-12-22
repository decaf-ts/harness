# Fix round 1 report - commands-parity F1 and N5 wording

Date: 2026-12-22. Branch: `spec/terminal-plugin-owned-ui`. No push.

## F1 fix

`src/ui/agent/components/chat-composer/chat-composer.component.ts`: while `slashMenuOpen` is true,
`ArrowDown`/`ArrowUp` and `Escape` still route to the menu, but `Tab` and `Enter` (without Shift)
are intercepted only when `slashActiveDescendant` names a highlighted candidate. With the open
menu empty (`No matching commands`, a full command alias or a hidden skill name), Enter falls
through to the normal submit path (the host refuses the unknown line and keeps the draft) and
Tab/Shift+Tab keep native focus traversal; Shift+Enter still inserts a line break, including in a
multi-line draft and when the menu is open. JSDoc for `slashActiveDescendant` records the contract.

Docs updated in the same change: `chat-composer/README.md`, `chat-slash-commands/README.md` and
`harness-workspace-chat/README.md` describe the no-candidate pass-through.

## Tests first (failed before the fix)

Added to `chat-composer.component.spec.ts`:
- `submits on Enter and lets Tab move focus when the open slash menu has no highlighted candidate`
  (empty menu, `/nope` without trailing space; Enter emits `send`, Tab and Shift+Tab are not
  `defaultPrevented`, no pick/dismiss).
- `submits a multi-line draft on Enter and keeps Shift+Enter as a line break with an empty menu`.
- the existing highlighted-menu key test now passes `slashActiveDescendant`.

Added to `harness-workspace-chat.component.spec.ts`:
- `F1 Enter submits an unknown command typed without a space while the open menu is empty`:
  `/nope` + Enter shows `Unknown command: /nope`, draft stays, no command/message request.
- `F1 Tab and Shift+Tab move focus when the open menu is empty`: neither event is prevented, menu
  stays open, no dispatch.
- `F1 Enter dispatches a full command alias typed with an empty menu`: `/compactar` menu is empty,
  Enter dispatches `{ line: '/compactar' }`.
- `F1 Enter submits a full non-user-invocable skill name with an empty menu`: `/only-model` menu is
  empty, Enter refuses with `Unknown command: /only-model`, draft stays.

Before the fix: 2 spec files failed, 6 tests failed (2 composer, 4 workspace). After the fix:
`ng test harness-client` on `chat-composer`, `workspace-chat` and `agent-chat` specs -> 3 files,
115 tests passed. `./node_modules/.bin/tsc -p tsconfig.json --noEmit`,
`src/frontend/tsconfig.app.json --noEmit` and eslint on the changed TS files exit 0.

## Live verification

Scratch copy of HEAD plus the fixed `chat-composer.component.ts` in
`/tmp/claude-1000/s/495706334736/scratchpad/commands-round1.ShahTB`, linked `node_modules`,
`build-scripts --dev`, mock LLM API on `127.0.0.1:4891`, `ng serve` on `127.0.0.1:4892`, fresh
`HARNESS__HOME`/`PERSISTENCE__ROOT`, one registered workspace with a `user-invocable: false`
skill `only-model`.

- `/nope` (no trailing space): menu shows `No matching commands`, `aria-activedescendant` is
  null; Enter shows toast `Unknown command: /nope`, draft stays `/nope`, no POST `/commands`, no
  command row.
- Tab from the textarea moves focus to the composer's `Clear field` button; Shift+Tab returns to
  the textarea; menu stays open, no dispatch.
- `/plano` (valid `pt` alias, menu empty): Enter sends `POST /sessions/<id>/commands`
  `{ "line": "/plano" }`, row `/plano Done Plan mode on`, draft clears.
- `/only-model` (hidden skill, menu empty): Enter shows `Unknown command: /only-model`, draft
  stays `/only-model`.
- Multi-line slash draft: `/nope` + Shift+Enter yields `/nope\n` and closes the menu; typing
  `second line` + Enter shows `Unknown command: /nope`, draft stays `/nope\nsecond line`.
- Multi-line message: `hello` + Shift+Enter yields `hello\nworld`; Enter submits as a message
  (session created, user turn rendered, draft clears, `Completed` toast).
- Regression with a highlighted candidate: `/cpt` + Enter and `/cpt` + Tab both pick Compact
  (`POST /commands { "line": "/compact" }`, row `/compact Done No compactable history yet.`), no
  unknown toast.

Servers stopped by PID; scratch copy removed with `node_modules/.bin/rimraf`; ports 4891/4892 free.
Expected fallback 404s (`GET /sessions/<new>/commands` before the session exists) are unchanged;
no other console errors.

## N5 wording

Corrected in `checks.md` (`**Walked:**`) and `evidence/FINAL-REPORT.md`: the `/feedback key
sk-abc1234567890abcdef` row shows the ack `Feedback recorded for session <id>`; the redacted
remark `description: "key [REDACTED]"` lives in the `feedback/record` event, and no event holds
the key.

## Flagged decisions

- Native Tab focus target on the empty menu is the composer's next focusable control
  (`Clear field`); focus is not forced elsewhere, and Shift+Tab returns to the textarea.
- A multi-line draft starting with `/` stays on the typed-command path (C24), so Enter refuses an
  unknown first token and keeps the multi-line draft; it is never downgraded to a prompt.

STATUS: DONE
