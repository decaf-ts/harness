# Review: git diff comment box restyle (commit eb4479603)

Reviewed at HEAD `eb4479603` (branch `master`), working tree clean for `plugins/git/**`.
Read: `REPORT.md`, the full commit diff, the four screenshots, `refs/wanted.png`, `refs/current.png`,
the current `comment-box` sources, `helpers/virtual-list.ts`, `diff.component.ts`
(`sendComment`/`addComment`/`onCommentLine`), `changes.component.html` (virtual row) and the
composer analog (`plugins/chat/src/ui/components/composer/theme.ts`,
`composer.component.ts` `autoGrow`).

Code index: `codegraph_explore` "ngx-decaf-harness-git-comment-box DcfTextAreaComponent
virtual-list ... draft" -> showed `DcfHarnessGitCommentBoxComponent` has 6 callers
(`diff.component.ts`, `changes.component.ts`, `public-api.ts`, spec), `VirtualRowObserver`
observes the row element carrying `data-virtual-key` and reports its height to the virtual
list sink, and the kit `DcfTextAreaComponent` renders no label when `label` is `''`.

## Verdict: CHANGES REQUESTED

## Refusing findings

### Blocker — the textarea has no visible focus indicator

`plugins/git/src/ui/components/comment-box/theme.ts:22` (field) and `:18` (box).

The field slot neutralises every kit focus style in resting, `focus:`, `focus-visible:` and
`disabled:` forms (`border-0!`, `shadow-none!`, `ring-0!`, `outline-none!`), and the card
`box` slot has no `focus-within:` rule. Its resting border is already
`--dcf-harness-color-brand-primary`, so nothing changes when the field is focused.

Failure: a keyboard user tabs into the box (`Tab` from the diff line) and sees no indication of
where focus is — the caret alone marks it, which is not a focus indicator (WCAG 2.4.7; the repo
styling rule: a text-like field shows ONE focus indicator; the skill rule for controls where the
outline is the only indicator: keep it). Before this commit the kit ring
(`focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20`) painted the inner focus
border visible in `refs/current.png`; the commit removes it without replacing it. The composer
analog it claims to follow keeps the indicator through the card:
`plugins/chat/src/ui/components/composer/theme.ts:28` has
`focus-within:border-[var(--dcf-harness-alias-border-focus)]`.

Proof (head under review):
```
$ grep -n "focus" plugins/git/src/ui/components/comment-box/theme.ts
22: ... focus:border-0! focus:shadow-none! focus:ring-0! focus:outline-none! focus-visible:border-0! focus-visible:shadow-none! focus-visible:ring-0! focus-visible:outline-none! disabled:border-0! ...
25: ... focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] ...   # buttons only
$ grep -n "focus-within" plugins/git/src/ui/components/comment-box/theme.ts
(no match, exit 1)
$ grep -n "focus-within" plugins/chat/src/ui/components/composer/theme.ts
28: root: '... focus-within:border-[var(--dcf-harness-alias-border-focus)] ...'
$ grep -rn "focus-visible" src/frontend/src/tailwind.css plugins/core/src/ui/styles/*.css
(no global fallback)
```
Required: one visible focus indication on focus, e.g. add
`focus-within:border-[var(--dcf-harness-alias-border-focus)]` (and `transition-colors`) to `box`
like the composer card, or keep one focus ring on the field.

### Major — new `grow()` logic and restored-draft sizing are untested

`plugins/git/src/ui/components/comment-box/comment-box.component.ts:93-114`,
`comment-box.component.spec.ts` (changed in the same commit).

The commit adds `onInput`, `grow()` (160 px cap, `overflow-y` toggle) and an `afterRenderEffect`
that sizes a restored draft. The spec change only asserts `rows === 1` and that the field and
buttons sit in the same row. Nothing exercises the height calculation: a broken cap, a
`scrollHeight === 0` path that never re-runs, or an effect that no longer resizes a restored draft
ships green while GP-C40/GP-C41/GP-F1 stay passing. The composer has exactly this test
(`composer.component.spec.ts:329`, "auto-grows the textarea up to maxRows", stubs `scrollHeight`
and asserts `style.height`).

Proof:
```
$ grep -n "scrollHeight\|style.height\|grow\|overflowY\|maxHeight" plugins/git/src/ui/components/comment-box/comment-box.component.spec.ts
(no matches)
```
Required: one spec that stubs `scrollHeight` and asserts the height grows, caps at 160 px with
`overflow-y: auto`, and that a box mounted with a non-empty `text` input sizes to it.

## Notes (not refusing)

- **Accessible name (pre-existing).** `comment-box.component.html:13` passes `[label]="''"`, so
  the kit renders no `<label>`; the visible "Line 13"/"File …" span at line 3 is not associated
  with the native textarea. Its computed name falls back to the placeholder. Pre-existing before
  `eb4479603` (the diff does not touch the binding); worth a TICKET to bind `aria-labelledby` to
  the label span.
- **Cap vs line height.** `maxHeight = 160` (`comment-box.component.ts:108`) is not a multiple of
  the 24 px (`leading-6!`) line: seven lines (168 px) cap at 160 px and show a clipped 7th line.
  The composer caps at `maxRows * lineHeight`. Minor visual; 144 or 168 would keep whole lines.
- **Light palette evidence.** The light screenshots were taken by overriding harness tokens in
  the page DOM (per report), not via the stored theme; they match the dark layout, but the real
  theme toggle was not exercised.
- **Narrow width.** Only the wide right panel (783 px) was measured; 390 px was not checked
  visually (flex-1 + min-w-0 should hold).
- **`REPORT.md` details.** It names the local dev URL and local workspace/session identifiers.
  No credential, token or key; nothing refusing, but masking the identifiers before git is
  advisable.
- **Implementer decisions.** Transparent card (the old token never existed), 160 px cap and
  full-opacity pencil while disabled are reasonable and match the request.

## Checks performed

- Visual: box layout matches `refs/wanted.png` (label on top, one row, borderless field, pencil
  and arrow at the right, stacked on last line when multi-line); dark and light shots consistent.
  Border stays `--dcf-harness-color-brand-primary` (same as base).
- Behaviour read: Enter/Shift+Enter/Escape handlers unchanged; `sendComment`/`addComment` clear
  `commentDraft` and close the box; `text` change re-runs `afterRenderEffect` and resets height;
  the box sits inside the `data-virtual-key` row observed by `VirtualRowObserver`, so row height
  changes reach the virtual list as before (drafts across scrolling covered by GP-V5).
- Sensitive data: none in the diff, `REPORT.md`, screenshots or this folder.
- Gates at head `eb4479603`:
  - `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> `TypeScript: No errors found`, exit 0.
  - `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'` -> 28 files, 176 tests passed.
  - `npx vitest run tests/unit/structure/plugin-structure.test.ts` -> 1 file, 96 tests passed.
- Code-reviewer scripts (5-files diff, scripts ran; supporting only): 95/100 APPROVE, 0
  critical/high, 1 low (null-forgiving in spec). Evidence:
  `workdocs/ai/tasks/git-comment-box/evidence/review-report.md`.

## Documented symbols

None changed by this review (no doc fixes needed; the class JSDoc and README were updated by the
implementer).

## Tokens

- reviewer: not available (harness exposes no token count)

CHANGES REQUESTED

STATUS: DONE
