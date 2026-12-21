# REPORT — Group 5: File preview markdown dedupe, at-file imports, e2e selectors and integration setup

**Base commit:** cf7d325230df8f697295a87bbe5ed4c188410364

Sources (never edited or moved by the implementer; the orchestrator's closing commit archives them):
- `workdocs/ai/artifacts/TICKET-21-12-2026-09-deduplicate-the-chat-markdown-parser-and.md`
- `workdocs/ai/artifacts/TICKET-21-12-2026-12-moved-at-file-components-use-the-library.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-11-at-file-composer-e2e-targets-a-component.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-10-full-integration-suite-fails-without-all.md`

## Playbook
feature. Four maintenance tickets/bugs touching the file preview, the moved `files` entry
components, four e2e specs and the npm integration-test setup; no contract, route or persistence
schema; Jest tests + a browser preview walk + e2e run + integration triage.

## Trace
- Markdown parsers: `parseChatMarkdown` in `src/ui/agent/utils/markdown.ts:261` returns
  `ChatMarkdownBlock[]` (`paragraph|heading|code|quote|list|table|hr` with nested list children and
  inline token arrays; safe links via `isSafeMarkdownHref`); the private `tokenizeInline`
  (`harness-file-preview.component.ts:198`) and `parseMarkdown` (`:269`) return the preview's own
  `MarkdownBlock[]` (no tables, no nested list children), used at `:414`; template renders them via
  `markdownBlocks()`/`inlineTokens()`. Sample markdown block types in the preview: headings,
  paragraphs, ordered/unordered lists, tables, blockquotes, fenced code, inline code/links/bold/em.
- At-file imports: `src/ui/files/components/at-file-composer/at-file-composer.component.ts:16`,
  `at-file-dock/...:2`, `at-file-picker/...:13`, `at-file-settings/...:3` import
  `AgentTranslateFallbackPipe` (and the composer `DcfChatComposerComponent`) from
  `@decaf-ts/for-angular/agent`. `src/ui/agent/i18n/agent-translate-fallback.pipe.ts` exports
  `AgentTranslateFallbackPipe` and `src/ui/agent/index.ts` exports it; `src/ui/agent/components/chat-composer/chat-composer.component.ts`
  outputs are `send`, `stop`, `valueChange`, `slashQuery`, `atQuery`, `atNavigate`, `atPick`,
  `atDismiss` while `at-file-composer.component.html:17-40` binds the library names
  `[enabled]`, `[files]`, `[indexed]`, `(sendEvent)`, `(stopEvent)`, `(valueChange)`,
  `(slashQueryEvent)`, `(atQueryEvent)`, `(atNavigateEvent)`, `(atPickEvent)`, `(atDismissEvent)`.
  The composer's own public outputs (`sendEvent`, `stopEvent`, `slashQueryEvent`, `openPathEvent`)
  are consumed by the files entry/hosts and stay unchanged.
- E2E selectors: `tests/e2e/at-file-composer.e2e.ts` (whole file uses `.at-file-composer`,
  `.at-file-picker__row`, `.at-file-dock`, `.at-file-composer__error`), `p9v-ui-live-chat.e2e.ts:247,266,292,318`,
  `phase2-plugin-matrix.e2e.ts:1212,1224`, `saa-4622-first-open-flow.e2e.ts:432,863,1256`; the
  current workspace chat renders `ngx-decaf-chat-composer` with `[data-testid='chat-composer-input']`
  and `ngx-decaf-harness-at-file-picker` (`harness-workspace-chat.component.html:124`) with
  `[data-testid='harness-at-file-picker']` rows; no template under `src/` renders the old
  `ngx-decaf-at-file-composer` or `.at-file-*` classes.
- Integration setup: `package.json:85` `build:plugins` builds every plugin workspace;
  `test:integration` (`package.json:93`) runs jest over `/tests/integration` without building
  plugins; `BUG-21-12-2026-10` records 27 suites failing with `PluginLoadError ... entry cannot be
  resolved` on a worktree with only six plugin libs built, and `README.md:119,122` documents
  `build:plugins` as required only before booting, not before `test:integration`.

## Decision
- TICKET-09: switch `HarnessFilePreviewComponent` to `parseChatMarkdown`/`ChatMarkdownBlock` (and its
  inline token helpers) imported from `@harness/agent` utils; delete the private
  `parseMarkdown`/`tokenizeInline`; adapt the preview template to the shared block shapes (nested
  list children, table cells as inline token arrays, `hr`); keep the preview theme/classes and
  README current; record BEFORE/AFTER browser comparisons for tables, nested lists, code and
  headings at wide and 390 px in light/dark.
- TICKET-12: replace the four `@decaf-ts/for-angular/agent` imports with `@harness/agent`
  (`AgentTranslateFallbackPipe`; composer `DcfChatComposerComponent`); rename the composer
  template's bindings to the `src/ui/agent` names (`send`, `stop`, `valueChange`, `slashQuery`,
  `atQuery`, `atNavigate`, `atPick`, `atDismiss`) and inputs (`enabled`, `files`, `indexed`) as
  the moved composer's template exposes; keep the at-file composer's own public outputs
  `sendEvent`, `stopEvent`, `slashQueryEvent`, `openPathEvent` unchanged; update its spec/paused
  specs and READMEs.
- BUG-11: point the four e2e specs at the current workspace chat surface
  (`[data-testid='chat-composer-input']`, `[data-testid='harness-at-file-picker']` and its rows);
  delete dock-only assertions with no current equivalent and list each deletion in `REPORT.md`.
- BUG-10: add `"pretest:integration": "npm run build:plugins"` to `package.json` (so
  `npm run test:integration` builds every plugin workspace first) and document the required order
  in `README.md` (script table and test section). Re-run `npm run test:integration` once detached at
  the final head; fix failures caused by the setup gap, file or note the remaining
  provider/frontend/workflow failures.

Flagged decisions:
- `DECISION FLAGGED FOR REVIEW: file preview adopts the shared parser's block model (nested list children, table inline token arrays) and accepts its rendering for tables/nested lists vs a new shared core parser keeping the old preview shape — reuses parseChatMarkdown as the ticket says; visual delta recorded.`
- `DECISION FLAGGED FOR REVIEW: obsolete `.at-file-dock` e2e cases deleted because the dock has no current workspace-chat equivalent vs keeping skipped tests named with the old selectors — deleted cases and reasons listed in REPORT.md.`
- `DECISION FLAGGED FOR REVIEW: `pretest:integration` runs `npm run build:plugins` on every `npm run test:integration` invocation vs a one-time manual/docs step — enforced setup per the ticket, ~existing build script, documented cost.`

## Throughput
- Blocking first steps: none external; read the current workspace chat composer/picker DOM before
  rewriting the e2e selectors; run `npm run build:plugins` before the integration triage.
- Independent workstreams: TICKET-09 (preview files + markdown util test), TICKET-12
  (`src/ui/files` components/specs/READMEs), BUG-11 (`tests/e2e` four files) and BUG-10
  (`package.json`/`README.md` + detached integration run) touch disjoint files; one implementer.
- Smallest safe decomposition: one implementer, four slices; the full integration run is a single
  detached heavy command at the end.

## Live scenario
Run the worktree app on free ports with isolated `HARNESS_HOME`/`PERSISTENCE_ROOT` and the real
`custom` provider env loaded into the API process only (model `pdm`, key never printed; never the
mock) to open the sample markdown files in the workspace file preview before/after (wide 1300x920
and 390x844, light and dark); capture untracked evidence under `<spec>/evidence/`; stop processes
by PID; restore `environment.ts`. Run `Run e2e` with its fixture server; run
`npm run test:integration` detached once with the log in a scratch dir outside the repo and record
the summary and duration.

## Baseline gates (planner checks at cf7d325)
- `npx tsc -p tsconfig.json --noEmit` -> exit 0.
- Frontend typecheck -> 0 non-TS6059 errors.
- `npx eslint src/ui/files src/ui/harness/workspaces/harness-file-preview --no-warn-ignored` -> exit 0
  (`ESLint: No issues found`).
- `grep -rn "@decaf-ts/for-angular/agent" src/ui/files` -> 4 files at base.
- `grep -rn "at-file-composer\|at-file-picker__row\|at-file-dock" tests/e2e` -> the four specs at base.
- Frontend Vitest is red at base (`BUG-17-12-2026-05`, `TICKET-20-12-2026-04`); proofs are Jest
  tests under `tests/`, the preview walk and the e2e run.
- Full integration suite at base: not measured by this planner; `BUG-21-12-2026-10` records
  28 failed / 10 skipped / 203 passed suites and 1103 s on a six-plugin-built worktree.

## Complexity
Score: 5/10. Four maintenance items across file preview, four moved components, four e2e specs and
the npm integration setup; no contract/schema change; one detached full integration triage.

## Regression test
not needed for new behavior beyond the new Jest guards: the frontend test runner is paused, the
preview is proven by a browser walk plus pure Jest checks of `parseChatMarkdown` and static source
guards (`tests/unit/frontend/harness-ui/file-preview-markdown.test.ts`,
`tests/unit/frontend/harness-ui/at-file-migration.test.ts`,
`tests/unit/structure/integration-setup.test.ts`); existing `at-file-utils.test.ts` stays green;
the e2e spec run and the integration plugin-boot suites are the end-to-end proofs.

## Files to change

- src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.ts
- src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.html
- src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.scss
- src/ui/harness/workspaces/harness-file-preview/theme.ts
- src/ui/harness/workspaces/harness-file-preview/README.md
- src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.spec.ts
- src/ui/agent/utils/markdown.ts
- src/ui/files/components/at-file-composer/at-file-composer.component.ts
- src/ui/files/components/at-file-composer/at-file-composer.component.html
- src/ui/files/components/at-file-composer/at-file-composer.component.spec.ts
- src/ui/files/components/at-file-composer/README.md
- src/ui/files/components/at-file-dock/at-file-dock.component.ts
- src/ui/files/components/at-file-dock/README.md
- src/ui/files/components/at-file-picker/at-file-picker.component.ts
- src/ui/files/components/at-file-picker/README.md
- src/ui/files/components/at-file-settings/at-file-settings.component.ts
- src/ui/files/components/at-file-settings/README.md
- tests/e2e/at-file-composer.e2e.ts
- tests/e2e/p9v-ui-live-chat.e2e.ts
- tests/e2e/phase2-plugin-matrix.e2e.ts
- tests/e2e/saa-4622-first-open-flow.e2e.ts
- package.json
- README.md
- tests/unit/frontend/harness-ui/file-preview-markdown.test.ts
- tests/unit/frontend/harness-ui/at-file-migration.test.ts
- tests/unit/structure/integration-setup.test.ts
- workdocs/ai/artifacts/BUG-*.md (new files only when the integration triage finds unrecorded failures)
- workdocs/ai/specs/features/group-5-file-components-and-test-setup/checks.md
- workdocs/ai/specs/features/group-5-file-components-and-test-setup/REPORT.md

Shared docs: `README.md` is also updated by other groups in other waves; commit only this group's
lines and leave other changes intact.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md`
- `workdocs/ai/skills/decaf-angular-component/SKILL.md`
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/playwright-cli/SKILL.md`
- Reviewer adds `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md`

## Tokens
- planner: not available
- implementer: not available

PLANNER: DONE


## Implementation (implementer)

### What was built

- **S1 (TICKET-21-12-2026-09):** `HarnessFilePreviewComponent` now imports `parseChatMarkdown`,
  `isSafeMarkdownHref` and `tokenizeChatMarkdownInline` plus the shared `ChatMarkdown*` types from
  `@harness/agent`; the private `parseMarkdown`/`tokenizeInline`/`SAFE_SCHEME`/`isSafeHref` and the
  preview-local `MarkdownBlock`/`InlineToken` models were deleted. The template renders the shared
  block shapes: headings (level 6 through `heading5`), paragraphs, nested ordered/unordered lists
  (`#listTpl`, one `theme.list` indent step per depth), GFM tables (`theme.tableWrap` horizontal
  scroll wrapper, `harness-file-preview-table-wrap`/`-table` hooks, `table`/`tableRow`/`tableHead`/
  `tableCell` slots added to `theme.ts`), quotes, fenced code (`code.language` as `data-lang`), `hr`
  and inline tokens through `#inlineTpl`; links pass `linkHref()` (`isSafeMarkdownHref`), external
  `http(s)` links get `target="_blank"` + `rel="noopener noreferrer"`, unsafe links render plain
  label text, no `innerHTML`. `src/ui/harness/public-api.ts` no longer re-exports the deleted
  preview-local markdown types (they live in `@harness/agent`).
- **S2 (TICKET-21-12-2026-12):** the four `src/ui/files` components import
  `AgentTranslateFallbackPipe` (and the composer `DcfChatComposerComponent`) from `@harness/agent`;
  `src/ui/files` has zero `@decaf-ts/for-angular/agent` references. The at-file composer template
  binds the `@harness/agent` composer outputs `(send)`, `(stop)`, `(valueChange)`, `(slashQuery)`,
  `(atQuery)`, `(atNavigate)`, `(atPick)`, `(atDismiss)` and inputs `[value]`, `[running]`,
  `[disabled]`, `[placeholder]`, `[atFileEnabled]` (dock/picker keep `[enabled]`, `[indexed]`,
  `[files]`); public outputs `sendEvent`, `stopEvent`, `slashQueryEvent`, `openPathEvent` and
  `valueChange` unchanged. READMEs updated for all four components.
- **S3 (BUG-21-12-2026-11):** the four e2e specs plus `p9v-ui-live-workspaces.e2e.ts` (found by the
  grep) target `[data-testid='workspace-composer'] [data-testid='chat-composer-input'] textarea`,
  `[data-testid='harness-at-file-picker']` and its `[role='option']` rows; no `.at-file-composer`,
  `ngx-decaf-at-file-composer`, `.at-file-picker__row` or `.at-file-dock` selector remains under
  `tests/e2e`. `tests/e2e/harness-api-mock.ts` gained an optional `workspaces` option so the
  `at-file-composer.e2e.ts` spec boots the current `/workspace/:workspaceId` route.
- **S4 (BUG-21-12-2026-10):** `package.json` adds `"pretest:integration": "npm run build:plugins"`;
  `test:integration` is unchanged. `README.md` documents the hook in the scripts table row and a note
  under the table that direct `npx jest` runs still need `npm run build:plugins`.

### New tests (Jest, runnable proofs)

- `tests/unit/frontend/harness-ui/file-preview-markdown.test.ts` — C1-C3.
- `tests/unit/frontend/harness-ui/at-file-migration.test.ts` — C5-C8.
- `tests/unit/structure/integration-setup.test.ts` — C10.

### Deviations and difficulties

- **Shared util touched (flagged):** `src/ui/agent/utils/markdown.ts` — `isSafeMarkdownHref` now
  returns `false` for any href containing a backslash. The shared parser otherwise accepted
  `/\evil.example` and `\\evil.example` (no scheme prefix matched the fallback), regressing the
  preview's old backslash rejection and exposing a URL-parser protocol-relative bypass; the guard
  preserves the old preview behavior and also protects the chat renderer.
- **Link policy differences (shared parser truth):** bare relative links (`docs/guide.md`) are now
  safe anchors (old preview kept them literal); non-external anchors (`mailto:`, relative,
  fragment) no longer carry `target`/`rel` (external `http(s)` still do); unsafe links render as
  their label text instead of the literal `[label](href)` source. Preview spec, README and walk
  evidence updated.
- **Preview walk host:** no route in the current routed client mounts `HarnessFilePreviewComponent`
  (the Workspace right-panel `files` entry is a stub); BEFORE/AFTER walks ran from untracked
  `git archive` copies in the job tmp with a temporary `/dev-preview` route hosting the real
  component, API 3691 booted from the worktree lib with the real `custom` provider env in the API
  process only, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`, web servers 4291/4292, processes
  stopped by PID. No worktree source was modified for the host.
- **E2E route/locale:** `/chat/:sessionId` no longer exists; `at-file-composer.e2e.ts` navigates to
  `/workspace/<id>` with the new `workspaces` mock option. The workspace route hides the shell
  language toggle, so the Portuguese copy test seeds `localStorage['dcf-lang'] = 'pt'`. The client
  build output is `dist/client2/browser` (angular.json), passed as `HARNESS_CLIENT_ROOT`.
- The other three e2e files (`p9v-ui-live-chat`, `phase2-plugin-matrix`, `saa-4622-first-open-flow`)
  were updated statically (C8) and not executed by `Run e2e`; their harnesses mock more endpoints
  than `harness-api-mock`.
- `IMPLEMENTER-PROMPT.md`/`REVIEWER-PROMPT.md` are gitignored by the repo, so they are not in the
  spec commits; `evidence/` stays untracked.

Flagged decisions:
- `DECISION FLAGGED FOR REVIEW: isSafeMarkdownHref rejects backslash-bearing hrefs vs keeping the shared util byte-unchanged and accepting the preview policy regression — security bypass and old-contract preservation.`
- `DECISION FLAGGED FOR REVIEW: preview walk through a temporary untracked /dev-preview host in a git-archive copy vs adding a route to the worktree — current app has no mounted file-preview route; no shared worktree file touched.`
- `DECISION FLAGGED FOR REVIEW: at-file-composer.e2e.ts targets /workspace/:workspaceId with a new optional workspaces mock option and seeds Portuguese via localStorage vs keeping /chat/:sessionId — the old route no longer exists in AppRoutes.`

### Deleted dock-only e2e cases and reasons

| File / case | Deleted or rewritten | Reason |
| --- | --- | --- |
| `at-file-composer.e2e.ts` "typing @ opens the picker…" dock block | dock visible, `.at-file-dock__path` text and `.at-file-dock__remove` draft-removal assertions deleted | the workspace chat renders no dock; picking inserts the `@relative` token straight into the composer |
| `at-file-composer.e2e.ts` keyboard navigation final `.at-file-dock__path` assertion | deleted | same: no dock in the workspace surface |
| `at-file-composer.e2e.ts` Portuguese copy `.at-file-dock__remove` aria-label assertions | deleted | same: no dock in the workspace surface |
| `at-file-composer.e2e.ts` "falls back to the agent shell composer…" | rewritten | `ngx-decaf-dcfh-composer-shell` no longer exists; now asserts the workspace composer stays and no picker opens when files settings are 404 |
| `saa-4622-first-open-flow.e2e.ts` `.at-file-dock__path` assertion | replaced with composer value check | no dock; the picker insertion is verified on the composer |

### Changed files with commits

- `6bc3a27` `DECAF-895 refactor(files): use the shared chat markdown parser in the file preview` —
  `src/ui/agent/utils/markdown.ts`, `src/ui/harness/public-api.ts`,
  `src/ui/harness/workspaces/harness-file-preview/{harness-file-preview.component.ts,harness-file-preview.component.html,harness-file-preview.component.spec.ts,theme.ts,README.md}`,
  `tests/unit/frontend/harness-ui/file-preview-markdown.test.ts`, spec
  `plan.md`/`checks.md`/`REPORT.md`.
- `5538302` `DECAF-895 refactor(ui-files): import the at-file components from @harness/agent` — the
  four `src/ui/files/components/at-file-*/` component `.ts`/`.html`/README files and
  `tests/unit/frontend/harness-ui/at-file-migration.test.ts`.
- `50f9e09` `DECAF-895 test(e2e): point the at-file specs at the current workspace composer and picker` —
  `tests/e2e/at-file-composer.e2e.ts`, `tests/e2e/harness-api-mock.ts`,
  `tests/e2e/p9v-ui-live-chat.e2e.ts`, `tests/e2e/p9v-ui-live-workspaces.e2e.ts`,
  `tests/e2e/phase2-plugin-matrix.e2e.ts`, `tests/e2e/saa-4622-first-open-flow.e2e.ts`.
- `a9dbf69` `DECAF-895 chore(test): build plugin workspaces before the integration suite` —
  `package.json`, `README.md`, `tests/unit/structure/integration-setup.test.ts`.
- Final docs commit: spec `REPORT.md`, `checks.md`.

### Documented symbols (JSDoc/TSDoc updated)

- `HarnessFilePreviewComponent` class, `markdownBlocks`, `asParagraph`, `asHeading`, `asCode`,
  `asQuote`, `asList`, `asTable`, `linkHref`, `isExternalLink`, `inline`, module header
  (`harness-file-preview.component.ts`) and `filePreviewKind`/`extensionOf` unchanged docs kept.
- `IHarnessFilePreviewTheme` (`tableWrap`, `table`, `tableRow`, `tableHead`, `tableCell` and list
  nesting note) and module header (`theme.ts`).
- `isSafeMarkdownHref` doc (`markdown.ts`).
- `AtFileComposerComponent` class JSDoc (inner composer outputs/bindings and `@harness/agent`).
- Component READMEs: `harness-file-preview`, `at-file-composer`, `at-file-dock`, `at-file-picker`,
  `at-file-settings`; root `README.md` scripts/test note.

### Proofs (verbatim)

- `npx tsc -p tsconfig.json --noEmit` -> `TypeScript: No errors found` (exit 0).
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` non-TS6059 error count -> `0`.
- `npx eslint src/ui/files src/ui/harness/workspaces/harness-file-preview --no-warn-ignored` ->
  `ESLint: No issues found` (exit 0).
- `Run unit` -> `Test Suites: 3 passed, 3 total`, `Tests: 8 passed, 8 total`
  (`file-preview-markdown.test.ts` C1-C3, `at-file-migration.test.ts` C5-C8,
  `integration-setup.test.ts` C10).
- `Run e2e` -> `9 passed (26.2s)`.
- `Run plugin-boot` -> `Test Suites: 1 failed, 1 passed, 2 total`, `Tests: 1 failed, 4 passed, 5 total`
  (`plugin-loading-npm-boot.test.ts` STEP 1 failed: expected `0` creator bundles registered in npm
  mode, received `1`; `creator-plugin-boot.test.ts` 4/4 passed). Triaged below.
- Preview walk -> metrics in `evidence/walk-before.json` and `evidence/walk-after.json`; screenshots
  `evidence/{before,after}-{wide,390}-{light,dark}-{sample,links}.png` (untracked).


### Integration triage (C11)

Run at code head `a9dbf69` (`npm run test:integration`, log in a scratch dir outside the repo,
2026-12-21): `pretest:integration` ran `npm run build:plugins` (exit 0, 52.8 s); total wall time
1339 s, Jest `Time: 1283.562 s`. Summary verbatim:
`Test Suites: 15 failed, 10 skipped, 222 passed, 237 of 247 total`;
`Tests: 15 failed, 15 skipped, 763 passed, 793 total`.

- `tests/integration/frontend/harness-api-base.interceptor.test.ts` failed only because the
  concurrent settings group had left `src/frontend/src/environments/environment.ts` at
  `127.0.0.1:4471` while the test expects the template default `3080`. Restored the generated
  file to the session-start host `127.0.0.1:3080`; the suite passes standalone
  (`Test Suites: 1 passed, 1 total`, `Tests: 4 passed, 4 total`, 1.068 s).
- Remaining 14 failing suites, 13 already listed in `BUG-21-12-2026-10` as product failures
  surfaced after the plugin build and one (`server/session-auto-resume-inactive`) filed during
  review as `BUG-21-12-2026-14`: `core/providers/provider-connection-test-success`,
  `core/providers/provider-credential-regression`, `core/workflow/workflow-rest-journey`,
  `frontend/harness-agent-chat-transport`, `server/files-plugin-inactive`,
  `server/memory-plugin-inactive`, `server/memory-plugin-skill-inactive`,
  `server/p9m-catalogue-live`, `server/p9v-plugin-contributions-live`,
  `server/plugin-add-remove-symmetry`, `server/plugin-loading-npm-boot`,
  `server/rewind-plugin`, `server/session-auto-resume-inactive`,
  `server/workflow-plugin-inactive`.
- `server/plugin-loading-npm-boot` failed with a new assertion after the build (STEP 1 expected
  0 creator bundles registered in npm mode, received 1; disabled plugin status reports the
  manifest bundle name), not covered by the unbuilt-plugin cause in `BUG-21-12-2026-10`; filed
  as `workdocs/ai/artifacts/BUG-21-12-2026-13-plugin-loader-reports-bundles-for-a-disa.md`.
- `server/session-auto-resume-inactive` failed at the head standalone with
  `libService("harness-session-auto-resume")` resolving instead of rejecting (`Tests: 1 failed,
  1 passed, 2 total`); `BUG-21-12-2026-10` lists the distinct `server/session-auto-resume-plugin`
  suite, so it was filed by the reviewer as
  `workdocs/ai/artifacts/BUG-21-12-2026-14-session-auto-resume-service-is-registere.md`.
- None of the remaining failures is caused by this delivery's setup gap; `pretest:integration`
  built every plugin workspace before Jest (the six-plugin baseline had 28 failed / 10 skipped /
  203 passed suites).

## Review

**Reviewer:** 2026-12-21, worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`,
group 5 head `b464e3f77cb3e713e04c4ddd185d26ef189dad6c`, base
`cf7d325230df8f697295a87bbe5ed4c188410364`. Group 5 commits reviewed: `6bc3a27`, `5538302`,
`50f9e09`, `a9dbf69`, `b464e3f` (per-commit `git show` and the task-path diff scoped to the
`## Files to change` list; the approved group 4 commits `27e1376`, `679a3d1`, `cc9e6a8`,
`8a370bc`, `d60d296`, `0855d05` excluded). Read-only on code except the doc fixes below. Text
evidence: `evidence/review-head-walk.json`, `evidence/review-head-{before,after}-*.png` (untracked).

Skills reviewed: `decaf-angular-consumer` (preview and moved at-file components import
`@harness/agent`, no stale library entry), `decaf-angular-component` (theme slots kept, no new
component, `@Dynamic`/OnPush untouched), `decaf-angular-testing` (Jest proofs under `tests/` per
paused Vitest at base, browser walk), `typescript` (typed narrows/helpers, no new dependency),
`skt-code-documenter` (JSDoc on touched symbols current), `playwright-cli` (e2e selectors and
walk), `code-reviewer` (correctness, contract, regression and diff hygiene).

### Gates rerun at head (`b464e3f`)

| Gate | Command | Result |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck gate | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059)" = 0` | exit 0 (non-TS6059 errors `0`) |
| eslint | `npx eslint src/ui/files src/ui/harness/workspaces/harness-file-preview --no-warn-ignored` | exit 0 (`ESLint: No issues found`) |
| Run unit | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/file-preview-markdown.test.ts tests/unit/frontend/harness-ui/at-file-migration.test.ts tests/unit/structure/integration-setup.test.ts --verbose` | `Test Suites: 3 passed, 3 total`; `Tests: 8 passed, 8 total` (C1-C3, C5-C8, C10) |
| Run e2e | `HARNESS_FIXTURE_PORT=4391 HARNESS_CLIENT_ROOT=dist/client2/browser npx playwright test -c tests/e2e/playwright.i18n.config.ts tests/e2e/at-file-composer.e2e.ts --reporter=line` | `9 passed (19.4s)` |
| Build plugins | `npm run build:plugins` | exit 0 |
| Run plugin-boot | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/plugin-loading-npm-boot.test.ts tests/integration/server/creator-plugin-boot.test.ts --verbose` | `Test Suites: 1 failed, 1 passed, 2 total`; `Tests: 1 failed, 4 passed, 5 total`; STEP 1 `Expected no creator bundle registered in npm mode to be 0 and received 1` (= `BUG-21-12-2026-13`) |

Not run per dispatch: full `npm run test:integration` (recorded summary checked below), frontend
Vitest, `npm run lint` / `src/frontend` eslint, library build, dependency installs, remote git.

### Preview walk C2/C4 at head

BEFORE from a `git archive cf7d325` copy (web `4291`) and AFTER from a `git archive HEAD` copy
(web `4292`), each with a temporary untracked `/dev-preview` host in the job scratch dir hosting
the real `HarnessFilePreviewComponent`; API `3691` booted from the worktree `lib/` with the real
`custom` provider env (model `pdm`, key never printed) in the API process only, isolated
`HARNESS__HOME`/`PERSISTENCE__ROOT`, processes stopped by PID, `environment.ts` untouched.
16 states (2 sides x 1300x920/390x844 x light/dark x `sample.md`/`links.md`), 0 page errors:

- AFTER blocks: `h1,h2,p,h3,ul,ol,blockquote,pre[harness-file-preview-pre],hr,div[harness-file-preview-table-wrap]`;
  no raw `#`, `**`, fence or `|` markers; table wrapper `overflow-x: auto`,
  `scrollWidth 1181 > clientWidth 1104` (wide) and `1181 > 194` (390), 3 rows x 8 cols; nested
  lists `ul.d0/ul.d1/ul.d2` and `ol.d0/ol.d1` each `padding-left: 24px`, cumulative left
  97/121/145 px; external `https:` anchors carry `target="_blank"`/`rel="noopener noreferrer"`,
  `mailto:`/relative/fragment anchors carry neither; `javascript:`, `data:` and `//` render as
  label text (`js`, `data`, `proto`); dark markdown colour `rgb(255, 255, 255)`, light
  `oklch(0.21 0.034 264.665)`.
- BEFORE: table rendered as a pipe paragraph (no wrapper, `pipe: true`), nested lists flattened
  (`ul.d0`/`ol.d0` only), every anchor `_blank`; intentional differences match `REPORT.md`.

### Static verification

- No new parser/component/dependency: `package.json` only adds `pretest:integration`; no new
  source component; file preview imports `parseChatMarkdown`, `isSafeMarkdownHref` and
  `tokenizeChatMarkdownInline` from `@harness/agent` and has no private
  `parseMarkdown`/`tokenizeInline`; no `innerHTML`/`outerHTML`.
- `src/ui/files` `.ts`/`.html`: 0 `@decaf-ts/for-angular/agent` imports; the four READMEs mention
  the string only to prohibit it (note). At-file composer public outputs (`sendEvent`,
  `stopEvent`, `slashQueryEvent`, `openPathEvent`, `valueChange`) unchanged; template binds the
  `@harness/agent` composer's `send`/`stop`/`valueChange`/`slashQuery`/`atQuery`/`atNavigate`/
  `atPick`/`atDismiss` plus dock/picker `enabled`/`indexed`/`files`.
- E2E selectors match the current DOM: `workspace-composer` wraps `ngx-decaf-chat-composer`
  (`harness-workspace-chat.component.html:138`), picker root `harness-at-file-picker` with
  `role="option"` rows and `-loading`/`-empty`/`-truncated`/`-error` testids; 0 legacy
  `.at-file-*`/`ngx-decaf-at-file-composer` selectors under `tests/e2e`; deleted dock-only cases
  listed with reasons in `REPORT.md`.
- `package.json` `pretest:integration: npm run build:plugins`, `test:integration` unchanged,
  `README.md` scripts table and test note document the hook and direct `npx jest`;
  `PARITY.md` updated; the four source artifacts in `workdocs/ai/artifacts/` untouched; no
  screenshot/data/`environment.ts` in the group 5 commits; no reference application name/path
  added.
- Implementer report completeness: What was built, New tests, Deviations/difficulties, flagged
  decisions, deleted dock cases, changed files with commits, documented symbols, proofs,
  integration triage and `## Tokens` lines are present; the missing completion `STATUS` line is
  noted and the triage gap is fixed below.

### Refusing findings

None. All 11 checks pass at head with reproducing output after the doc fixes below; flagged
decisions (`isSafeMarkdownHref` backslash rejection, temporary preview-walk host, `/workspace`
e2e route with localStorage language seed, `pretest:integration`) match the approved plan and
were verified.

### Notes (non-refusing)

- The four `src/ui/files` READMEs name `@decaf-ts/for-angular/agent` only in a
  "never import" sentence; the code has no such import.
- The implementer's report ended without a `STATUS:` line; its content is otherwise complete.
- C11 triage recorded 14 remaining failing suites: 13 appear in `BUG-21-12-2026-10`,
  `plugin-loading-npm-boot` is `BUG-21-12-2026-13`, and `session-auto-resume-inactive` was
  unrecorded (fixed below).

### Documentation fixes (reviewer)

DOC FIXED: `workdocs/ai/artifacts/BUG-21-12-2026-14-session-auto-resume-service-is-registere.md`
- created for the unrecorded remaining failure; standalone head proof
`npx jest tests/integration/server/session-auto-resume-inactive.test.ts --verbose` ->
`Tests: 1 failed, 1 passed, 2 total`, `libService("harness-session-auto-resume")` resolved
instead of rejecting (`session-auto-resume-inactive.test.ts:88`).
DOC FIXED: `workdocs/ai/specs/features/group-5-file-components-and-test-setup/checks.md:63` - C11
plugin-boot proof corrected from `Test Suites: 2 passed` to the actual `1 failed, 1 passed, 2 total`
(`BUG-21-12-2026-13`); line 65 updated to reference `BUG-21-12-2026-14`.
DOC FIXED: `workdocs/ai/specs/features/group-5-file-components-and-test-setup/REPORT.md:313,327` -
triage list corrected: `session-auto-resume-inactive` is not in `BUG-21-12-2026-10` and is filed
as `BUG-21-12-2026-14`.

### Tokens

- reviewer: not available

STATUS: DONE

VERDICT: APPROVED
