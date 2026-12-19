# B8 reviewer report — round 2 (incremental)

Reviewer task: `working/harness-ui-b8-reviewer-round2.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c65-a895-72e3-99c8-b5fdeab92374`, `truncated: false`, 1,292
chars), read with `memory_read_page`; it substitutes **B9 -> B8** in
`working/harness-ui-b9-reviewer-round2.md` (page id `01a28c53-4b99-75d2-bc95-c3b5b67d9eaf`,
`truncated: false`, 1,220 chars), which substitutes B6 -> B9 in
`working/harness-ui-b6-reviewer-round2.md` (`01a28c01-ecb5-70f3-b8aa-6ab3f566272d`,
`truncated: false`, 941 chars), which substitutes B6 -> B3 in
`working/harness-ui-b3-reviewer-round2.md` (`01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`,
`truncated: false`, 1,577 chars), plus `working/harness-ui-parallel-rules.md`
(`01a28c01-beab-7620-ac14-54e13bb337fb`, `truncated: false`, 3,813 chars).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head at review: `9cf2cf4` (`DECAF-895 refactor(ui-harness): batch B10 native elements and
  standards`, outside B8). `git log --oneline b09bd02..HEAD -- <six B8 folders>
  tests/unit/frontend/harness-ui/b8-standards.test.ts` is empty and
  `git status --short --` on the same paths plus `agent-chat.component.spec.ts` is empty.
- Judged commit: `b09bd02e97931c71690902b7d3efd29852264765`
  (`DECAF-895 fix(ui-harness): batch B8 review round 1`), incremental diff over `a3e58c5`.
- Round-1 report: `evidence/B8-REVIEWER-REPORT.md`; fix report:
  `evidence/B8-FIX1-IMPLEMENTER-REPORT.md`.
- Scope diff `git show --name-status --format= b09bd02`: 8 files — 3 B8 `.html`,
  3 B8 `.component.spec.ts`, `tests/unit/frontend/harness-ui/b8-standards.test.ts`,
  `evidence/B8-FIX1-IMPLEMENTER-REPORT.md` (118 insertions, 2 deletions). No theme file,
  no README, no cross-lane file, `REPORT.md` untouched.
- **F1 (B10 `genui-map` files inside `a3e58c5`) was orchestrator-decided as accepted**
  (history attribution only, B10 lane's live files swept in by a parallel commit). Not
  re-raised and not blocking.

## F2 re-checked at the current head — FIXED

The three templates now carry the same partial override the other three B8 images already had:

```
$ git show b09bd02 --stat --format= -- src/ui/agent/components/chat-artifact/chat-artifact.component.html src/ui/agent/components/chat-artifact-document/chat-artifact-document.component.html src/ui/agent/components/chat-artifact-editor/chat-artifact-editor.component.html
 src/ui/agent/components/chat-artifact-document/chat-artifact-document.component.html | 8 ++-
 src/ui/agent/components/chat-artifact-editor/chat-artifact-editor.component.html    | 1 +
 src/ui/agent/components/chat-artifact/chat-artifact.component.html                 | 7 +-
```

Round-1 proof command re-run at head:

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

All six B8 `ngx-decaf-image` usages now pass `imageFluid: ''` and `imageBase: ''`. Behaviour
verified against the installed for-angular build: `DcfImageComponent` merges the override one
level deep (`mergeTheme(imageTheme, this.theme())`, undefined skipped, empty strings kept) and
renders `(!width ? resolvedTheme().imageFluid : "") + " " + resolvedTheme().imageBase + " " +
className()`. With both slots empty, each `<img>` receives exactly its theme `image` class
(editor keeps `rounded-md`; artifact/document keep no radius and no `w-full`). The default
`wrap` stays `relative overflow-hidden`, same as the other three B8 images.

### Specs and standards guard added in `b09bd02`

- `b8-standards.test.ts` new test `clears the library image default width and radius on every
  B8 ngx-decaf-image` reads every B8 `.html` and requires `imageFluid: ''`/`imageBase: ''` on
  every `<ngx-decaf-image>` tag; suite passes 8/8 at head.
- The three component specs assert every `theme.image` token is on the rendered `<img>` and
  that neither `w-full` nor `rounded-xl` is present. Imports (`chatArtifactTheme`,
  `chatArtifactDocumentTheme`, `chatArtifactEditorTheme`) are present; selectors are `img` /
  `[data-slot="image"] img` as before; existing assertions kept. Angular specs beside
  `src/ui` are not executable in this environment (accepted baseline); reviewed statically.

## Gates re-run at this head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B8 standards suite | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b8-standards.test.ts" --runInBand --verbose` | `Test Suites: 1 passed, 1 total; Tests: 8 passed, 8 total` (new image-default test included) |
| All harness-ui suites | `... jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 10 passed, 11 total; Tests: 2 failed, 111 passed, 113 total` — only the accepted `tokens-css.test.ts` `[C1]`/`[C10]` baseline (`ENOENT .../dist/client2/browser/styles.css`) |
| Scoped eslint | `./node_modules/.bin/eslint` on the 3 changed specs + `b8-standards.test.ts` | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check b09bd02^..b09bd02` | `CHECK_EXIT=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 64 `ERROR` blocks (accepted for-angular/environment drift); grep for the six B8 folder paths returns 0 lines |
| Visual | build emits no bundle; dev server 4210 untouched | `not visually verified` |

## Known defect classes — no new defect introduced by `b09bd02`

- **AA contrast:** `git show --name-only b09bd02 -- '*.theme.ts' '*.scss'` is empty; the
  commit adds no colour, opacity or class token to any template. Contrast pairs are unchanged
  from round 1 (all passing).
- **ARIA on the host / naming:** no ARIA attribute changed; every `<ngx-decaf-image>` keeps
  its `[alt]` (and `data-slot="image"` where it existed). The `names every B8 image and keeps
  at most one aria-live attribute per element` test passes.
- **Dropped rules/attributes:** the template diffs only add the `[theme]` binding and reflow
  the tag across lines; `data-slot`, `[className]`, `[src]`, `[alt]`, `(click)` and the
  surrounding control-flow blocks are unchanged.
- **Stale selectors:** specs still query `img` / `[data-slot="image"] img`; the B8 stale-hook
  guard test passes. No removed B8 class hook appears in the new lines.
- **Stale docs:** the six B8 READMEs describe the components without claiming library image
  defaults; `B8-FIX1-IMPLEMENTER-REPORT.md` statements match the code and the re-run gates
  (all six templates clear both slots, 8/8 tests, tsc 0, eslint 0). No doc-only fix needed;
  no reviewer commit made.

## Notes (non-blocking)

- Round-1 note about the `b8-standards.test.ts` stale-hook regex not matching the
  `dcf-agent-artifact*` hooks is unchanged (not part of this fix; the head remains clean by
  manual grep). Pre-existing `chat-tool-orders/theme.ts:30` focus-visible dark outline note is
  also unchanged.
- The new standards test iterates matched tags without asserting the total count; the six
  usages are present and each is checked by the exact same regex as the existing image-name
  test. No weakening found.
- Tokens: implementer B8 fix1 `input/output: not available`; reviewer round 2 `not available`.
  `REPORT.md` untouched per parallel-lane rule 2.

VERDICT: APPROVED
STATUS: DONE
