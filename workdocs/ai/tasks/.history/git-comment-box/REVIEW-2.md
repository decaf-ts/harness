# Re-review: comment box fix round 1 (commit 1f24cc07e)

Reviewed at HEAD `1f24cc07e` (branch `master`), against `workdocs/ai/tasks/git-comment-box/REVIEW.md`
(two refusing findings). Scope: `git show 1f24cc07e` only, plus regressions and uncommitted state
of `plugins/git/**` (none; working tree clean for the plugin).

Read: `REVIEW.md`, `REPORT.md` (full, including "Fix round 1"), the commit diff, the two new
screenshots (`shot-focus-dark.png`, `shot-blur-dark.png`), the current `comment-box` component,
theme, template, spec and README, `tokens.css` (both palettes).

Code index: `codegraph_explore` "DcfHarnessGitCommentBoxComponent harnessGitCommentBoxTheme grow"
-> `grow` has 2 callers (both inside the component: `onInput`, constructor effect), tested by the
spec; `harnessGitCommentBoxTheme` has 1 caller (the component); the component has 6 callers
(`diff.component.ts`, `changes.component.ts`, `public-api.ts`, spec). No external caller depends
on the height cap, so 160 -> 168 is private behaviour.

## Verdict: APPROVED

## Refusing findings

None.

### Finding 1 — no visible focus indicator: RESOLVED

`plugins/git/src/ui/components/comment-box/theme.ts:18`: `box` now rests on
`border-[var(--dcf-harness-color-border)]` and turns to
`focus-within:border-[var(--dcf-harness-color-brand-primary)]` with `transition-colors` and
`motion-reduce:transition-none`. The field still carries no inner ring/border/outline, so there is
one indicator on the card, matching the composer's card-level `focus-within:` pattern.

Proof:
- `shot-focus-dark.png`: 1px border visible in brand purple (`#9c67d2`, `--dcf-harness-color-brand-primary`
  at `plugins/core/src/ui/styles/tokens.css:62`). `shot-blur-dark.png`: same geometry, neutral
  border (`--dcf-harness-color-border`, dark `oklch(1 0 0 / 7%)` at `tokens.css:252`). The two shots
  differ only in the border colour; 783x78 geometry unchanged.
- `grep -n "dcf-harness-color-border:\|dcf-harness-color-brand-primary:" plugins/core/src/ui/styles/tokens.css`
  -> both tokens exist in the light and dark blocks; no undefined token (the prior bug class).
- Automated focus test not added (CSS-only behaviour, visual proof as in the base commit); acceptable.

### Finding 2 — `grow()` untested: RESOLVED

`comment-box.component.spec.ts:115-149` adds
`[GP-F1] grows with scrollHeight, caps at 168px with a scrollbar and sizes a restored draft`,
stubbing `HTMLTextAreaElement.prototype.scrollHeight` (restored in `finally`) and asserting:
restored draft sizes to 48px with `overflow-y: hidden`; input growth to 72px; 300px content caps at
168px with `overflow-y: auto`. It fails if the effect stops sizing restored drafts, if the cap
reverts to 160, or if the overflow toggle breaks. Composer analog test
(`composer.component.spec.ts:329`) is matched.

The cap change 160 -> 168 (`comment-box.component.ts:108`) is 7 x 24px (`leading-6!`) whole lines,
resolving the base note about a clipped 7th line; README (`README.md:19`) updated to 168 px to match.

## Notes (not refusing)

- **`REPORT.md` local identifiers (pre-existing).** `REPORT.md:56-59` carries the loopback dev URL
  `http://127.0.0.1:4210` and local workspace/session UUIDs, introduced in base `eb4479603` (not by
  this fix). No credential, token, key or PII; `tracked since eb4479603`, `on a remote: no`
  (`git branch -r --contains eb4479603` and `git tag --contains eb4479603` empty). Masking the
  identifiers before any push is still advisable.
- **`REPORT.md` round-0 text.** Lines 36 and 50 still say "capped at 160px"; true for `eb4479603`,
  superseded by the "Fix round 1" section (168). Historical report text, not code docs.
- **Buttons also light the card.** `focus-within:` fires when focus is on the pencil/Send buttons
  too; they already draw their own `focus-visible` outline, so a focused button shows the card
  border plus the button outline. Cosmetic; no failure.
- **Null-forgiving operator (pre-existing style).** The scripts flagged one `!` in the new spec
  (`one("git-comment-text")!`); the same convention is used across the base spec.
- **Template label (pre-existing).** The accessible-name note from `REVIEW.md` remains open
  (unchanged by this fix).

## Checks performed

- Sensitive data: scanned `1f24cc07e` diff, `REPORT.md`, `evidence/`, screenshots and this folder;
  no credential, token, key, connection string or PII. Only the pre-existing loopback URL/UUIDs
  noted above.
- Gates at head `1f24cc07e`:
  - `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> `TypeScript: No errors found`, exit 0.
  - `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'` -> 28 files, 177 tests
    passed (comment-box 6/6, including the new grow spec).
  - `npx vitest run tests/unit/structure/plugin-structure.test.ts` -> 1 file, 96 tests passed.
  - `npx eslint plugins/git/src/ui/components/comment-box/{comment-box.component.ts,comment-box.component.spec.ts,theme.ts}`
    -> no issues.
  - `node workdocs/ai/skills/harness-ui/scripts/check.mjs plugins/git/src/ui/components/comment-box/`
    -> passed (369 known, 0 pending).
- Code-reviewer scripts (7 files, supporting only): 95/100 APPROVE, 0 critical/high, 1 medium
  (null-forgiving in spec).
- Regression read: field/label/row/action/send slots unchanged by the fix; Enter/Shift+Enter/
  Escape handlers and outputs untouched; callers `diff.component.ts` and `changes.component.ts`
  unaffected.

## Documented symbols

None changed by this review (no doc fixes needed; README and class JSDoc were already consistent
with the new behaviour).

## Tokens

- reviewer: not available (harness exposes no token count)

APPROVED

STATUS: DONE
