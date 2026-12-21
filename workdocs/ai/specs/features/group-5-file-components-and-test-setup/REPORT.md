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

PLANNER: DONE
