# B8 fix round 1 — implementer report

Task: `working/harness-ui-b8-fix1.md` (page id `01a28c64-02a2-7ba1-9491-23280d497961`, not
truncated, read with `memory_read_page`), following `working/harness-ui-b7-fix1.md` ->
`working/harness-ui-b3-fix1.md` and `working/harness-ui-parallel-rules.md` with the B8
substitutions.

Scope: fix F2 only. F1 (B10 `genui-map` files swept into `a3e58c5`) is orchestrator-decided and was
not touched: nothing under `genui-map` or any B10 folder was edited, moved, restaged or reverted.

## F2 — three B8 `ngx-decaf-image` usages inherited library `w-full rounded-xl`

Added the partial `[theme]="{ imageFluid: '', imageBase: '' }"` override (same as the other three
B8 images) to `chat-artifact.component.html:42`, `chat-artifact-document.component.html:48` and
`chat-artifact-editor.component.html:22`, so every B8 image keeps its theme-declared sizing and
radius (editor keeps `rounded-md`; artifact and document keep no radius/no `w-full`). The default
`wrap: 'relative overflow-hidden'` was left unchanged; no `wrap` override was needed.

### Proof commands and current output

Reviewer proof command (grep over the six B8 templates):

```
$ grep -rn "\[theme\]\|ngx-decaf-image" src/ui/agent/components/chat-artifact src/ui/agent/components/chat-artifact-document src/ui/agent/components/chat-artifact-editor src/ui/agent/components/chat-attachment-part src/ui/agent/components/chat-attachment-preview src/ui/agent/components/chat-tool-orders --include=*.html
src/ui/agent/components/chat-artifact/chat-artifact.component.html:42:        <ngx-decaf-image
src/ui/agent/components/chat-artifact/chat-artifact.component.html:43:          [theme]="{ imageFluid: '', imageBase: '' }"
src/ui/agent/components/chat-artifact-document/chat-artifact-document.component.html:48:              <ngx-decaf-image
src/ui/agent/components/chat-artifact-document/chat-artifact-document.component.html:50:                [theme]="{ imageFluid: '', imageBase: '' }"
src/ui/agent/components/chat-artifact-editor/chat-artifact-editor.component.html:22:        <ngx-decaf-image
src/ui/agent/components/chat-artifact-editor/chat-artifact-editor.component.html:24:          [theme]="{ imageFluid: '', imageBase: '' }"
src/ui/agent/components/chat-attachment-part/chat-attachment-part.component.html:10:        <ngx-decaf-image
src/ui/agent/components/chat-attachment-part/chat-attachment-part.component.html:11:          [theme]="{ imageFluid: '', imageBase: '' }"
src/ui/agent/components/chat-attachment-preview/chat-attachment-preview.component.html:16:              <ngx-decaf-image
src/ui/agent/components/chat-attachment-preview/chat-attachment-preview.component.html:18:                [theme]="{ imageFluid: '', imageBase: '' }"
src/ui/agent/components/chat-tool-orders/chat-tool-orders.component.html:22:                <ngx-decaf-image
src/ui/agent/components/chat-tool-orders/chat-tool-orders.component.html:24:                  [theme]="{ wrap: 'h-full w-full', imageFluid: '', imageBase: '' }"
```

All six B8 `ngx-decaf-image` usages now clear `imageFluid` and `imageBase`.

Spec proof:

- `tests/unit/frontend/harness-ui/b8-standards.test.ts` — new test `clears the library image default
  width and radius on every B8 ngx-decaf-image` asserts every B8 `<ngx-decaf-image>` tag clears
  `imageFluid` and `imageBase`.
- `chat-artifact.component.spec.ts` (`renders image artifacts as an image preview`),
  `chat-artifact-document.component.spec.ts` (`renders an image document preview`) and
  `chat-artifact-editor.component.spec.ts` (`renders an image artifact from the src input`) now
  assert the rendered `<img>` carries all `theme.image` tokens and does not carry `w-full` or
  `rounded-xl`. (Angular `*.spec.ts` beside `src/ui` are not executable in this environment —
  accepted baseline; reviewed statically.)

### Gates

- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b8-standards.test.ts" --runInBand`
  -> `Test Suites: 1 passed, 1 total; Tests: 8 passed, 8 total`.
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `./node_modules/.bin/eslint` on the four changed `.ts` files -> `ESLINT_EXIT=0`.
- `git diff --check` on the B8 files -> `CHECK_EXIT=0`.
- Visual verification: `not visually verified` (shared build environment unchanged; dev server 4210
  untouched).

## Files changed

- `src/ui/agent/components/chat-artifact/chat-artifact.component.html`
- `src/ui/agent/components/chat-artifact/chat-artifact.component.spec.ts`
- `src/ui/agent/components/chat-artifact-document/chat-artifact-document.component.html`
- `src/ui/agent/components/chat-artifact-document/chat-artifact-document.component.spec.ts`
- `src/ui/agent/components/chat-artifact-editor/chat-artifact-editor.component.html`
- `src/ui/agent/components/chat-artifact-editor/chat-artifact-editor.component.spec.ts`
- `tests/unit/frontend/harness-ui/b8-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B8-FIX1-IMPLEMENTER-REPORT.md` (new)

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B8 review round 1" --only --pathspec-from-file`),
only the paths above.

STATUS: DONE
