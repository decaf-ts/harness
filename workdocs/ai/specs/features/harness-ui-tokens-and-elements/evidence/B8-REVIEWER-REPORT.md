# B8 reviewer report

Reviewer task: `working/harness-ui-b8-reviewer.md` (page id `01a28c5b-86f7-7733-bf14-980a015a915d`,
`truncated: false`, 1543 chars), which substitutes **B7 -> B8** in
`working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` ->
`working/harness-ui-b3-reviewer.md`, with the parallel-lane rules from
`working/harness-ui-parallel-rules.md` (all read with `memory_read_page`,
`truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head under review: `a3e58c5bd324a053dce5c54cb21066f762473623`
  (`DECAF-895 refactor(ui-harness): batch B8 native elements and standards`)
- Scope judged: commit `a3e58c5` and B8's folders (`chat-artifact`, `chat-artifact-document`,
  `chat-artifact-editor`, `chat-attachment-part`, `chat-attachment-preview`,
  `chat-tool-orders`), the allowed selector migration in `agent-chat.component.spec.ts`,
  `b8-standards.test.ts` and `evidence/B8-IMPLEMENTER-REPORT.md`. Other lanes' uncommitted files
  in the tree were left untouched.
- Working tree over the B8 folders / migrated selector spec / B8 test: empty. Uncommitted files
  in the tree belong to other lanes (`genui-map` README/spec, `genui-social-post` files, other
  batches' untracked evidence reports).
- Reviewer doc-only fixes: none required; no commit made by the reviewer.

## Blocking findings

### F1 — Commit `a3e58c5` includes out-of-scope B10 files under `src/ui/gen-ui/components/genui-map/**`

The commit is not limited to B8's folders plus the migrated test selector and report. It commits
four B10-folders' files (`STANDARDS.md` §6 B10 row lists `gen-ui/components/genui-map`):

```
$ git show --name-only --format= a3e58c5 | grep genui-map
src/ui/gen-ui/components/genui-map/genui-map.component.html
src/ui/gen-ui/components/genui-map/genui-map.component.scss
src/ui/gen-ui/components/genui-map/genui-map.component.ts
src/ui/gen-ui/components/genui-map/theme.ts

$ grep -n "genui-map" workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B8-IMPLEMENTER-REPORT.md
(no output; the report's scope and Files changed list only name the six B8 agent folders,
agent-chat.component.spec.ts, b8-standards.test.ts and the B8 report)

$ grep -n "B8\|B10" workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/STANDARDS.md
417:| **B8** | `agent/components/chat-artifact` · ... `agent/components/chat-tool-orders` | ...
419:| **B10** | `gen-ui/components/genui-gantt` · `gen-ui/components/genui-map` · ...
```

Another lane is working in those folders in the same tree at this head:

```
$ git status --short -- src/ui/gen-ui/components/genui-map src/ui/gen-ui/components/genui-social-post
 M src/ui/gen-ui/components/genui-map/README.md
 M src/ui/gen-ui/components/genui-map/genui-map.component.spec.ts
 M src/ui/gen-ui/components/genui-social-post/README.md
 M src/ui/gen-ui/components/genui-social-post/genui-social-post.component.html
 M src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss
 M src/ui/gen-ui/components/genui-social-post/genui-social-post.component.spec.ts
 M src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts
 M src/ui/gen-ui/components/genui-social-post/theme.ts
```

The four committed `genui-map` files are mid-lane work, not a complete batch: at HEAD the
committed `genui-map` spec/README still describe the removed class hooks and the spec now builds
invalid class selectors from the new utility theme (e.g.
`figcaption.${genuiMapTheme.title}` at spec line 166 while
`genui-map/theme.ts` now sets `title: 'm-0 mb-2 font-semibold'`), and the README still documents
`genui-map__title`, `genui-map__marker--selected`, etc. This violates parallel-lane rule 1
("Touch only your batch's folders ... Never edit, reformat, stage or revert another lane's
files"), rule 3 (exact-pathspec commit limited to your paths), and the B3 task scope rule
("nothing outside B3's folders changed except the migrated test selectors the report lists").

**Required output:** the B8 batch commit must contain only the six B8 folders, the migrated
`agent-chat.component.spec.ts` selectors, `b8-standards.test.ts` and the B8 evidence report;
`git show --name-only a3e58c5` must list no path under `src/ui/gen-ui/components/genui-map/`.
The genui-map conversion belongs to the B10 lane's own batch commit (with its spec/README).

### F2 — Three of the six B8 `ngx-decaf-image` swaps inherit the library default `w-full rounded-xl`, overriding the local theme sizing/radius

`DcfImageComponent` (`ngx-decaf-image`) always applies `imageFluid` while `width` is unset and
always applies `imageBase` before the caller `className`:

```
$ sed -n '44554,44556p' /home/demerson/development/pdm/decaf/for-angular/dist/lib/fesm2022/decaf-ts-for-angular.mjs
const imageTheme = {
    wrap: 'relative overflow-hidden',
    imageFluid: 'w-full',
    imageBase: 'rounded-xl',
...
$ sed -n '44595p' /home/demerson/development/pdm/decaf/for-angular/dist/lib/fesm2022/decaf-ts-for-angular.mjs
    i0.ɵɵclassMap((!ctx_r0.width() ? ctx_r0.resolvedTheme().imageFluid : "") + " " + ctx_r0.resolvedTheme().imageBase + " " + ctx_r0.className());
```

Only three B8 usages override those slots; the other three pass `[className]="theme.image"` with
no `[theme]` override:

```
$ grep -n "\[theme\]\|ngx-decaf-image" <six B8 templates>
chat-artifact.component.html:42:        <ngx-decaf-image [className]="theme.image" [src]="url" [alt]="resolvedImageAlt() | translate" />
chat-artifact-document.component.html:48:              <ngx-decaf-image data-slot="image" [className]="theme.image" [src]="url" [alt]="document.title" />
chat-artifact-editor.component.html:22:        <ngx-decaf-image
chat-attachment-part.component.html:11:          [theme]="{ imageFluid: '', imageBase: '' }"
chat-attachment-preview.component.html:18:                [theme]="{ imageFluid: '', imageBase: '' }"
chat-tool-orders.component.html:24:                  [theme]="{ wrap: 'h-full w-full', imageFluid: '', imageBase: '' }"
```

Effect on the three missed usages:

- `chat-artifact-editor/theme.ts:31` declares `image: 'm-auto block max-h-[26rem] max-w-full rounded-md object-contain'`; rendered `<img>` gets both `rounded-md` and the library `rounded-xl`, and the shipped CSS order lets `rounded-xl` win:

```
$ grep -bo '\.rounded-md{\|\.rounded-xl{' node_modules/@decaf-ts/for-angular/assets/core.css
37083:.rounded-md{
37241:.rounded-xl{
$ grep -n "image:" src/ui/agent/components/chat-artifact-editor/theme.ts
31:  image: 'm-auto block max-h-[26rem] max-w-full rounded-md object-contain',
```

- `chat-artifact/theme.ts:48` (`image: 'm-auto block max-h-full max-w-full object-contain'`) and
  `chat-artifact-document/theme.ts:66` (`image: 'mx-auto block max-h-[28rem] max-w-full object-contain p-3'`)
  had no `w-full` and no radius at base; rendered `<img>` now gets `w-full rounded-xl` plus the
  library wrapper `<div class="relative overflow-hidden">`, changing the original sizing/radius and
  centering/layout. This is the same conflict the implementer already accepted and fixed with
  `[theme]="{ imageFluid: '', imageBase: '' }"` on the other three B8 images (report line 77).

**Required output:** add the partial `[theme]` override (`{ imageFluid: '', imageBase: '' }`, and
`wrap` where needed) to the `ngx-decaf-image` usages in `chat-artifact.component.html:42`,
`chat-artifact-document.component.html:48` and `chat-artifact-editor.component.html:22-27`, so
all six B8 images keep their theme-declared sizing and radius (editor keeps `rounded-md`).

## Notes (non-blocking)

- **b8-standards stale-hook guard misses the `dcf-agent-artifact*` hooks (three of six folders).**
  `tests/unit/frontend/harness-ui/b8-standards.test.ts:21-22` defines
  `B8_STALE_SELECTOR_RE = /(?:dcf-)?(?:chat-artifact(?:-document|-editor)?(?:__|--)|chat-attachment-(?:part|preview)(?:__|--)|chat-tool-orders(?:__|--))/`;
  the removed hooks of the three artifact folders are `dcf-agent-artifact__*` /
  `dcf-agent-artifact--streaming`, `dcf-agent-artifact-document__*`,
  `dcf-agent-artifact-editor__*`, which the regex does not match:

```
$ node -e 'const re=/(?:dcf-)?(?:chat-artifact(?:-document|-editor)?(?:__|--)|chat-attachment-(?:part|preview)(?:__|--)|chat-tool-orders(?:__|--))/; for (const s of ["dcf-agent-artifact__title","dcf-agent-artifact--streaming","dcf-agent-artifact-document__status","dcf-agent-artifact-editor__mode"]) console.log(s, re.exec(s)?.[0] ?? null)'
dcf-agent-artifact__title null
dcf-agent-artifact--streaming null
dcf-agent-artifact-document__status null
dcf-agent-artifact-editor__mode null
```

  The head itself is clean: a manual grep for all 94 base B8 class tokens across `src/`, `tests/`
  and `plugins/` (excluding `*.md`/`*.json`, theme files and build caches) returned zero hits, and
  all seven `b8-standards.test.ts` tests pass. Recommend extending the regex to include
  `agent-artifact(?:-document|-editor)?` so the guard actually asserts its claim.

- **Pre-existing, unchanged from base:** `chat-tool-orders/theme.ts:30` row carries
  `focus-visible:outline-primary` without a `dark:` outline variant (identical in base
  `a3e58c5^`), deferred as pre-existing debt; it is not newly introduced by B8.

- **Documented symbols check** (no stale doc found, no reviewer doc fixes): `IChatArtifactTheme`
  (removed `streaming` slot; README documents `data-streaming` and `data-slot` `title`/`content`/`footer`,
  matching the template), `IChatArtifactDocumentTheme`, `IChatArtifactEditorTheme` (added
  `onContentChange` JSDoc), `IChatAttachmentPartTheme` (`emptyState` JSDoc updated; README contrast
  pairings match `theme.ts`), `IChatAttachmentPreviewTheme`, `IChatToolOrdersTheme`, and the six
  components' public `theme` member plus `data-slot` README hook lists (all verified against the
  templates: `tool-name`, `status`, `error`, `error-message`, `title`, `version`, `image`,
  `content`, `placeholder`; `kind`, `language`, `mode`, `static`, `image`; `fallback`, `content`;
  `item`, `thumb`, `fallback-icon`, `excerpt`, `chip`; `row`, `count`, `status`, `empty`).
- **Tokens:** implementer B8 `### Tokens` line is present in `evidence/B8-IMPLEMENTER-REPORT.md`
  (`input: not available, output: not available`); `REPORT.md` `## Tokens` untouched
  (orchestrator-owned per parallel rules). Reviewer token counts: `not available`.
- **Accessibility skill rerun:** `a11y_scanner.py` per B8 folder gives the report's counts
  (chat-artifact 4, tool-orders 4, others 3) — only reusable-fragment landmark checks and
  `heading-missing-h1` on the `<h3>`s, same triage as the report; zero image-alt/ARIA/label
  findings. Contrast recomputed for every B8 light/dark text and UI pair with
  `contrast_checker.py` (state badges, muted/status/version/placeholder/empty text, hover/selected
  item rows, chips, fallbacks, remove control base/hover, focus outlines, `opacity-60` streaming
  text composite `#70747e`/white 4.68 and `#9fa3a9`/`#101828` 7.00): all pass (lowest text pair
  `gray-500` on `gray-50` 4.63; focus outline cyan-700 on gray-200 4.26 as UI >= 3). Booster
  `fixing-accessibility`/`baseline-ui`: no new hover-only control, no added motion; ARIA state
  forwarded to inner controls via `[aria-label]`/`ariaPressed` inputs, specs read inner button
  attributes. No new AA violation found in B8 changed files.
- **Gates at head:**
  - `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
  - `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` -> `BUILD_EXIT=1`, 69 `ERROR` blocks (accepted for-angular dist/other-lane environment drift); exact grep for the six B8 folder paths and `genui-map` = 0 errors; no bundle emitted, so baseline `tokens-css.test.ts` `[C1]`/`[C10]` remain failing on missing `dist/client2/browser/styles.css`.
  - `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 9 passed, 10 total; Tests: 2 failed, 99 passed, 101 total` (only the accepted `[C1]`/`[C10]` baseline); `b8-standards.test.ts` 7/7 passed.
  - Scoped eslint on commit `*.ts` -> exit 1 with only the two pre-existing findings (`EVENTS_URL` unused in `agent-chat.component.spec.ts:56`, missing rule definition for `@angular-eslint/no-output-native` in `chat-artifact.component.ts:51`).
  - `git diff --check a3e58c5^ a3e58c5` -> `CHECK_EXIT=0`.
  - STANDARDS §7 greps over the six B8 folders: zero BEM/state/legacy-prefix hooks, zero inline `styles:`/`template:`, zero `style=`/`[style.*]`, selectors all `ngx-decaf-*`, `theme.ts` present in all six, zero theme colour literals/`prefers-color-scheme`, zero native element tags in B8 HTML, `data-testid` counts base 0 -> current 0.
  - Removed-hook grep over `src/`, `tests/`, `plugins/` for all 94 base B8 class tokens: zero hits.
  - Angular `*.spec.ts` beside `src/ui` not executable in this environment (accepted baseline); reviewed statically: selectors target `data-slot`/inner buttons, assertions preserved, no weakened claims.
  - Visual verification: `not visually verified` (build emits no bundle; dev server 4210 untouched).

VERDICT: CHANGES REQUESTED
STATUS: DONE
