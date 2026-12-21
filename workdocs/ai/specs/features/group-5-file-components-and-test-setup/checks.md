# Group 5 - File preview markdown dedupe, at-file imports, e2e selectors and integration setup checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint src/ui/files src/ui/harness/workspaces/harness-file-preview --no-warn-ignored`
Run unit: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/file-preview-markdown.test.ts tests/unit/frontend/harness-ui/at-file-migration.test.ts tests/unit/structure/integration-setup.test.ts --verbose`
Run e2e: `npx playwright test -c tests/e2e/playwright.i18n.config.ts tests/e2e/at-file-composer.e2e.ts`
Run plugin-boot: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/plugin-loading-npm-boot.test.ts tests/integration/server/creator-plugin-boot.test.ts --verbose`
Plan: `workdocs/ai/specs/features/group-5-file-components-and-test-setup/plan.md`

The frontend `*.spec.ts` runner is red at base (`BUG-17-12-2026-05`, `TICKET-20-12-2026-04`) and
`src/frontend` lint crashes on missing `angular-eslint` (`BUG-20-12-2026-02`), so runnable proofs
are Jest tests under `tests/`, the browser preview walk and the e2e command. `Run plugin-boot`
requires all plugin workspaces built (`npm run build:plugins`, run by the new setup step before
`Run`/`test:integration`). The full `npm run test:integration` is run detached once for the C11
triage; remaining provider/frontend/workflow failures become `BUG-*.md` artifacts.

11 checks in 4 slices · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - File preview uses the shared markdown parser

**C1** - The file preview imports `parseChatMarkdown` from the shared markdown util and contains no private `parseMarkdown`/`tokenizeInline` parser (AC 1)
Proof: run unit | ✓ C1 file preview uses the shared parseChatMarkdown parser and keeps no private parser

**C2** - The preview renders headings, paragraphs, nested ordered/unordered lists, tables, blockquotes, fenced code and inline code/links/strong/em without raw markers; tables scroll inside their wrapper and nested lists keep indentation (AC 2)
Proof: run unit | ✓ C2 parseChatMarkdown covers headings, nested lists, tables, quotes and code
Proof: walk - open the sample markdown files in the workspace file preview in light and dark, at 1300x920 and 390x844: read each block's rendered element/text (no raw `#`, `**`, ``` or pipe markers), table wrapper computed `overflow-x: auto` and `scrollWidth > clientWidth` for a wide table, nested list padding/indent depth; record them
  **Walked:** 

**C3** - Unsafe inline link schemes (`javascript:`, `data:`) render as plain text while `https:`, `mailto:` and relative links render as anchors with `rel="noopener noreferrer"`/`target="_blank"` when external (AC 3)
Proof: run unit | ✓ C3 parseChatMarkdown keeps unsafe links as text and safe links as links

**C4** - The before/after preview comparison is recorded for tables, nested lists, code and headings at wide and 390 px, light and dark, with intentional differences listed in `REPORT.md` (AC 4)
Proof: walk - capture BEFORE from base `cf7d325` (or a `git archive` copy) and AFTER at head of the same sample markdown files in the preview at 1300x920 and 390x844 light/dark; read the block-element inventory and compare; record the BEFORE/AFTER evidence paths (untracked) and any intentional differences in `REPORT.md`
  **Walked:** 

### S2 - Moved at-file components import from `@harness/agent`

**C5** - The four at-file components import `AgentTranslateFallbackPipe` (and the composer `DcfChatComposerComponent`) from `@harness/agent`; `src/ui/files` has zero `@decaf-ts/for-angular/agent` references (AC 5)
Proof: run unit | ✓ C5 at-file components import from @harness/agent and none from the library agent entry

**C6** - The at-file composer template binds the `@harness/agent` composer's inputs/outputs (`enabled`, `files`, `indexed`, `send`, `stop`, `valueChange`, `slashQuery`, `atQuery`, `atNavigate`, `atPick`, `atDismiss`) and keeps its own public outputs `sendEvent`, `stopEvent`, `slashQueryEvent`, `openPathEvent` (AC 6)
Proof: run unit | ✓ C6 at-file composer binds the @harness/agent composer outputs and keeps its public outputs

**C7** - The four components and their specs compile against the moved component paths with no library agent import (AC 7)
Proof: run unit | ✓ C7 at-file component specs keep the moved component paths

### S3 - E2E specs target the current surface

**C8** - The four e2e specs contain no `.at-file-composer`, `ngx-decaf-at-file-composer`, `.at-file-picker__row` or `.at-file-dock` selector and target `[data-testid='chat-composer-input']` and `[data-testid='harness-at-file-picker']` rows (AC 8)
Proof: run unit | ✓ C8 e2e specs target the current workspace chat composer and picker selectors

**C9** - The at-file composer e2e spec operates on the current workspace chat composer and picker with no leftover old-surface assertion (AC 9)
Proof: run e2e | passed

### S4 - Integration suite builds plugin workspaces first

**C10** - `npm run test:integration` runs `npm run build:plugins` before Jest through `pretest:integration`, and `README.md` documents the required order (AC 10)
Proof: run unit | ✓ C10 npm run test:integration builds plugin workspaces first and README documents it

**C11** - Formerly unbuilt-plugin suites pass after the setup step, and any remaining full-suite failures are filed as `BUG-*.md` or noted with the run summary and duration in `REPORT.md` (AC 11)
Proof: run plugin-boot | Test Suites: 2 passed
Proof: walk - run `npm run test:integration` once detached at the final head (log in a scratch file outside the repo), record `Test Suites:`/`Tests:` summary and duration in `REPORT.md`; check every remaining failing suite is either caused by this delivery's gap (fix) or recorded as a new `BUG-*.md`/noted when already filed
  **Walked:** 

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| markdown block types (7) | heading C2 · paragraph C2 · nested unordered list C2 · nested ordered list C2 · table C2 · blockquote C2 · fenced code C2 | - |
| inline tokens (5) | code C2 · link C3 · strong C2 · em C2 · unsafe scheme text C3 | - |
| viewport and palette pairs (4) | wide light C4 · wide dark C4 · 390 light C4 · 390 dark C4 | - |
| at-file components (4) | composer C5 · dock C5 · picker C5 · settings C5 | - |
| composer outputs (8) | `send` C6 · `stop` C6 · `valueChange` C6 · `slashQuery` C6 · `atQuery` C6 · `atNavigate` C6 · `atPick` C6 · `atDismiss` C6 | - |
| e2e specs (4) | at-file-composer C8, C9 · p9v-ui-live-chat C8 · phase2-plugin-matrix C8 · saa-4622-first-open-flow C8 | - |
| setup entry points (2) | `pretest:integration` C10 · `README.md` C10 | - |
| formerly unbuilt plugin suites (2) | plugin-loading-npm-boot C11 · creator-plugin-boot C11 | - |

## Swept

- validation: C3, C8
- failure modes: C3, C11
- idempotency: existing - the shared parser and preview are pure, and the setup step is an idempotent build before each run
- authorization: n/a - no user-facing authorization change
- concurrency: n/a - no shared mutable state or ordering change
- data lifecycle: n/a - no persisted data or lifecycle change
- dependency failure: C11
- state transitions: n/a - no state machine change
- observability: existing - Jest/Playwright output and the recorded full-suite summary in `REPORT.md`, plus the build step output

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none yet
- **Abandoned:** none
- **Walked:** none yet
