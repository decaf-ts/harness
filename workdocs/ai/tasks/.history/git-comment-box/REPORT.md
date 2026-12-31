# Report: restyle git diff comment box like the reference

## Root cause of the old look
- The library textarea (`ngx-decaf-text-area`) applies `className` to the native `<textarea>`
  (`elementClass` = `formFieldTheme.base` + `className` + state classes), so the classes did reach
  it. The inner box in `current.png` was the kit's `focus:ring-3` ring (and `rounded-lg` radius)
  plus `focus:border-primary-500`, left unneutralised by the old `field` slot, and the visible
  resize handle came from the old `resize-y!` class.
- The chat composer (`plugins/chat/src/ui/components/composer/theme.ts`, `input` slot) already
  neutralises the kit: `block! w-full! resize-none! border-0! rounded-none! bg-transparent! p-0!
  shadow-none! ring-0! outline-none!` plus the `focus:*`, `focus-visible:*` and `disabled:*` forms.
  The comment box field now follows that same pattern.
- The old `box` slot referenced `--dcf-harness-bg-elevated`, which does not exist in
  `plugins/core/src/ui/styles/tokens.css`, so the background rule applied nothing (transparent).
  The token was removed; the card is transparent like `wanted.png`.

## What changed
- `plugins/git/src/ui/components/comment-box/comment-box.component.html`
  - One card with label on top, then one row: borderless kit textarea (`[rows]="1"`, host
    `min-w-0 flex-1`) and the pencil/send buttons inside the same row, no separate actions row.
  - Icons at 16px (`pencil`, `arrow-up`); send button adds the `send` slot.
  - Input handler passes the event value as before (`onInput($event.value)`) so the field can
    grow.
- `plugins/git/src/ui/components/comment-box/theme.ts`
  - `box`: `gap-3 rounded-md border border-[var(--dcf-harness-color-brand-primary)] px-4 py-3`
    (single thin border, harness token, same padding geometry as the reference: 16px sides,
    12px top/bottom).
  - `label`: muted, `leading-4`.
  - New `row`: `flex items-end gap-2` (icons stay right, aligned to the last line).
  - `field`: textarea resets following the composer pattern, `block!`, `text-sm! leading-6!`,
    placeholder muted.
  - `actions`: `flex shrink-0 items-center gap-1`.
  - `action`: muted resting colour, `focus-visible` outline kept; no `disabled:opacity-40`.
  - New `send`: `disabled:opacity-40` (arrow looks dimmed while disabled; pencil stays visible).
- `plugins/git/src/ui/components/comment-box/comment-box.component.ts`
  - Added `onInput` + `grow()` (same scrollHeight approach as the chat composer, capped at 160px
    with `overflow-y: auto`), run on input and `afterRenderEffect` so a restored draft sizes the
    field; constructor focus logic unchanged. Class JSDoc updated.
- `plugins/git/src/ui/components/comment-box/comment-box.component.spec.ts`
  - [GP-F1] now also asserts the one-line rows attribute, and that field, pencil and send live in
    the single row.
- `plugins/git/src/ui/components/comment-box/README.md`
  - Layout and grow behaviour updated.

## Flags
- DECISION FLAGGED FOR REVIEW: removed the undefined `--dcf-harness-bg-elevated` background from
  the card (transparent, matching `wanted.png`) vs fixing it to `--dcf-harness-color-bg-elevated`
  (elevated surface) — the token never existed so the old rule applied nothing; transparent keeps
  the reference look.
- DECISION FLAGGED FOR REVIEW: field grows up to 160px then scrolls vs no cap — a cap keeps a
  long draft from pushing the diff off screen; 160px is roughly six lines.
- DECISION FLAGGED FOR REVIEW: pencil stays full opacity while disabled (still `disabled`) vs
  dimming both actions — acceptance 6 asks for a clearly visible pencil and a dimmed arrow.

## Visual verification
Headless playwright-cli against the owner's dev server at http://127.0.0.1:4210 (no server
started, stopped or restarted; no comment sent; no app data or settings changed). Session:
workspace `workspace-1085b36b-ef5c-4104-8558-b0d6e7526dca` (for-react), existing session
`cd24c453-b0f9-492c-83aa-fc718682ed9b`; right panel opened, Changes pane, `REVIEWER-PROMPT.md`
expanded, line `+` opened the box. Right panel dragged wide (783px box) for comparison with
`wanted.png` (1465px); computed geometry at that width: box 783x78, textarea 24px high (rows=1),
border `1px rgb(156, 103, 210)`, textarea `border-top-width: 0px`, `border-radius: 0px`,
`resize: none`, `box-shadow` 0px/transparent, `outline: none`, background transparent, focused.
Dropdown typing `first line`, Shift+Enter, `second line` grew the textarea inline style to
`48px` (two 24px lines) with the icons on the bottom-right, aligned to the last line.

Light palette was checked by overriding the harness light tokens on the `.dcf-palette-dark`
ancestor in the page DOM (the app re-applies its class on change detection, and toggling the real
theme setting would change stored settings); the override was removed afterwards.

Screenshots (committed):
- `shot-empty-dark.png` — empty, single line, pencil visible, arrow dimmed.
- `shot-multiline-dark.png` — two lines, icons aligned to the last line.
- `shot-empty-light.png` — empty in light palette.
- `shot-multiline-light.png` — two lines in light palette.

Note: on start the first rebuild failed silently in the dev server (Angular template type
check rejected the `inputEvent` payload passed to `onInput(string)`); the template was corrected
to pass `$any($event).value ?? $event`, after which the dev server rebuilt and served the new
component.

## Gates
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> exit 0, no output.
- `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'` -> 28 files, 176 tests
  passed (includes `comment-box.component.spec.ts`).
- `npx vitest run tests/unit/structure/plugin-structure.test.ts` -> 96 passed.
- `npx eslint plugins/git/src/ui/components/comment-box/comment-box.component.ts comment-box.component.spec.ts theme.ts` -> no issues.
- `node workdocs/ai/skills/harness-ui/scripts/check.mjs plugins/git/src/ui/components/comment-box/` -> passed (369 components known, 0 pending).

## Documented symbols
- `DcfHarnessGitCommentBoxComponent` class JSDoc updated (`comment-box.component.ts`).

## Tokens
- implementer: not available (harness exposes no token count)

## Fix round 1
- Focus indicator restored (finding 1): `box` now rests on the neutral harness token
  `border-[var(--dcf-harness-color-border)]` and turns to
  `focus-within:border-[var(--dcf-harness-color-brand-primary)]` with `transition-colors` and
  `motion-reduce:transition-none`, matching the composer's single card-level indicator. The field
  keeps no inner border/ring/outline, so there is one indicator only.
- Grow spec added (finding 2): `[GP-F1] grows with scrollHeight, caps at 168px with a scrollbar
  and sizes a restored draft` stubs `HTMLTextAreaElement.prototype.scrollHeight`, asserts the
  restored draft sizes to 48px (`overflow-y: hidden`), input grows to 72px, and a 300px content
  caps at 168px with `overflow-y: auto`. Cap changed from 160 to 168 (7 × 24px lines) in
  `comment-box.component.ts` and `README.md`.
- Visual verification: focused box (textarea focused, `:focus-within` true) has border
  `rgb(156, 103, 210)`; blurred box has border `oklch(1 0 0 / 0.07)` (neutral); box geometry
  unchanged 783×78. Screenshots committed: `shot-focus-dark.png`, `shot-blur-dark.png`.
- Gates: tsc frontend exit 0; git UI specs 28 files / 177 tests passed (comment-box 6/6);
  `plugin-structure.test.ts` 96 passed; eslint clean; `harness-ui check` passed.
- Tokens: implementer not available.

STATUS: FIXED 1
