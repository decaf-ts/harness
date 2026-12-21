# Group 5 - File preview markdown dedupe, moved at-file imports, e2e selectors and integration setup

**Approved**: 2026-12-21 - user: "usa spec lean" and "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" (team mode: plan review waived; verification is the team reviewer's)

## Problem

Four maintenance defects sit in file-facing UI components and the integration-test setup:

- Two markdown parsers exist: `parseChatMarkdown` in `src/ui/agent/utils/markdown.ts:261` (chat) and the private `parseMarkdown`/`tokenizeInline` subset in `src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.ts:198,269` (used at `:414`). Extracting one shared parser changes the file preview's output for tables and nested lists, so it needs its own visual check (`TICKET-21-12-2026-09`).
- The four moved `ngx-decaf-at-file-*` components still import `@decaf-ts/for-angular/agent` (`at-file-composer`, `at-file-dock`, `at-file-picker`, `at-file-settings` each import `AgentTranslateFallbackPipe`; the composer also wraps the library `DcfChatComposerComponent` with `sendEvent`/`stopEvent`/`valueChange`/`slashQueryEvent`/`atQueryEvent`/`atNavigateEvent`/`atPickEvent`/`atDismissEvent` bindings, while `src/ui/agent/components/chat-composer/chat-composer.component.ts` names its outputs `send`, `stop`, `valueChange`, `slashQuery`, `atQuery`, `atNavigate`, `atPick`, `atDismiss`). `AGENTS.md` says harness components import agent pieces through `@harness/agent` and never the stale library entry (`TICKET-21-12-2026-12`).
- E2E suites still drive the removed `ngx-decaf-at-file-composer`/`.at-file-composer`/`.at-file-picker__row`/`.at-file-dock` surface: `tests/e2e/at-file-composer.e2e.ts` (whole file), `tests/e2e/p9v-ui-live-chat.e2e.ts:247,266,292,318`, `tests/e2e/phase2-plugin-matrix.e2e.ts:1212,1224`, `tests/e2e/saa-4622-first-open-flow.e2e.ts:432,863,1256`; no template under `src/` renders those selectors (the workspace chat uses `ngx-decaf-chat-composer` plus `ngx-decaf-harness-at-file-picker`, `harness-workspace-chat.component.html:124`, `BUG-21-12-2026-11`).
- `npm run test:integration` on a fresh worktree fails 27 suites with `PluginLoadError ... entry cannot be resolved` because only six plugin workspaces were built; `package.json:85` defines `build:plugins` to build every plugin workspace, but neither the script nor the docs enforce that step before `test:integration` (`BUG-21-12-2026-10`).

Who pays: a developer previewing markdown sees two parsers drift; the `files` entry keeps a stale library dependency alive; four e2e suites cannot pass against the current client; a fresh worktree integration run is red for environmental reasons and hides real failures.

When this ships, the file preview renders through the shared `parseChatMarkdown` with a recorded visual comparison; the moved at-file components import only from `@harness/agent` with unchanged public outputs; the four e2e specs target the current composer/picker selectors; and `npm run test:integration` builds the plugin workspaces first, documented in `README.md`, with remaining failures filed separately.

## Shape

This reuses the existing shared `parseChatMarkdown`/`ChatMarkdownBlock`/`isSafeMarkdownHref` markdown layer, the existing `@harness/agent` `DcfChatComposerComponent`/`AgentTranslateFallbackPipe`, the existing workspace chat picker DOM, and the existing `build:plugins` npm script; no new parser, component, dependency or test runner is introduced.

1. file preview text -> `parseChatMarkdown` (exists) in `src/ui/agent/utils/markdown.ts` - returns `ChatMarkdownBlock[]`; `HarnessFilePreviewComponent` (exists) - deletes its private `parseMarkdown`/`tokenizeInline`, maps the shared blocks in its template, and keeps its theme/README current
2. moved at-file components -> `DcfChatComposerComponent` (exists) from `@harness/agent` - the composer wraps it with the src/ui/agent input/output names and keeps its own public `sendEvent`/`stopEvent`/`slashQueryEvent`/`openPathEvent`; the other three components import `AgentTranslateFallbackPipe` (exists) from `@harness/agent`
3. e2e specs -> `HarnessAtFilePickerComponent` (exists) and the workspace chat composer - selectors move from the old `.at-file-*`/`ngx-decaf-at-file-composer` surface to `[data-testid='chat-composer-input']` and `[data-testid='harness-at-file-picker']` rows; obsolete dock-only cases are deleted with the reason recorded
4. fresh worktree setup -> `package.json` (exists) - `pretest:integration` runs `npm run build:plugins` before Jest; `README.md` (exists) - documents that `npm run build:plugins` runs first and how to run the full suite
5. out: the file preview renders the shared parser output in both palettes and at 390 px; at-file components typecheck against `@harness/agent`; e2e specs reference only current selectors; a fresh worktree integration run has no unbuilt-plugin failures

```mermaid
sequenceDiagram
    participant Preview as HarnessFilePreviewComponent
    participant Parser as parseChatMarkdown
    participant Composer as DcfChatComposerComponent
    participant Picker as HarnessAtFilePickerComponent
    participant Pkg as package.json
    participant Pipe as AgentTranslateFallbackPipe
    participant Readme as README.md
    Preview->>Parser: 1. parse file markdown text
    Parser-->>Preview: 1. ChatMarkdownBlock[]
    Composer->>Composer: 2. at-file composer binds src/ui/agent outputs
    Picker-->>Pkg: 3. e2e specs target current picker rows
    Pipe-->>Composer: 2. import AgentTranslateFallbackPipe
    Pkg->>Pkg: 4. pretest:integration runs build:plugins
    Readme->>Readme: 4. document build:plugins before test:integration
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | the file preview markdown block model becomes the shared `ChatMarkdownBlock` instead of its private `MarkdownBlock`; the moved at-file composer's inner composer becomes the `@harness/agent` `DcfChatComposerComponent` |
| stored data | none - both parsers are pure and no persisted data changes |
| readers | file preview template/theme/spec; at-file components and their specs; the four e2e suites; `README.md` test instructions and `npm run test:integration` |

Data: none - no persisted entity, schema, event payload or HTTP contract changes.

## Surface

None - no HTTP route is added or changes signature.

## Landing

None - no persisted schema, consumed contract, new dependency or new pattern; the shared parser and `@harness/agent` components already exist, and the integration step only runs an existing npm script before Jest.

- Nothing else in this change is hard to reverse

## Criteria

### S1: File preview uses the shared markdown parser (P1)

**Acceptance Criteria**

1. The file preview SHALL render markdown through `parseChatMarkdown` imported from `src/ui/agent/utils/markdown.ts`, and `harness-file-preview.component.ts` SHALL contain no private `parseMarkdown` or `tokenizeInline` parser functions.
2. WHEN a markdown file with headings, paragraphs, ordered and unordered nested lists, tables, blockquotes, fenced code and inline code/links/strong/em is previewed THEN the preview SHALL render each block type without raw markdown markers, tables SHALL scroll horizontally inside their wrapper, and nested lists SHALL keep their indentation.
3. IF an inline link in a previewed markdown file uses an unsafe scheme (`javascript:`, `data:`) THEN it SHALL render as plain text; `https:`, `mailto:` and relative links SHALL render as anchors with safe external attributes where external.
4. The delivery SHALL record a before/after browser comparison of the same sample markdown files (tables, nested lists, code block, headings) at wide width and 390 px, light and dark, with any intentional difference from the old subset parser listed in `REPORT.md`.

### S2: Moved at-file components import from `@harness/agent` (P1)

**Acceptance Criteria**

5. The four moved components (`at-file-composer`, `at-file-dock`, `at-file-picker`, `at-file-settings`) SHALL import `AgentTranslateFallbackPipe` and, for the composer, `DcfChatComposerComponent` from `@harness/agent`; `src/ui/files` SHALL contain zero references to `@decaf-ts/for-angular/agent`.
6. The at-file composer template SHALL bind the `@harness/agent` composer's inputs and outputs (`enabled`, `files`, `indexed` as applicable; `send`, `stop`, `valueChange`, `slashQuery`, `atQuery`, `atNavigate`, `atPick`, `atDismiss`) while keeping its own public outputs (`sendEvent`, `stopEvent`, `slashQueryEvent`, `openPathEvent`) unchanged.
7. The four components and their `*.spec.ts` files SHALL compile against the moved component paths under `npx tsc -p tsconfig.json --noEmit` with no library agent entry import.

### S3: E2E specs target the current composer and picker surface (P1)

**Acceptance Criteria**

8. The four e2e specs (`tests/e2e/at-file-composer.e2e.ts`, `p9v-ui-live-chat.e2e.ts`, `phase2-plugin-matrix.e2e.ts`, `saa-4622-first-open-flow.e2e.ts`) SHALL contain no `.at-file-composer`, `ngx-decaf-at-file-composer`, `.at-file-picker__row` or `.at-file-dock` selector and SHALL target the current surface (`[data-testid='chat-composer-input']`, `[data-testid='harness-at-file-picker']` and its rows) where the scenario still exists; obsolete dock-only cases SHALL be deleted and the reason listed in `REPORT.md`.
9. WHEN the at-file composer e2e spec runs against the current client THEN its picker row selection and `@` insertion steps SHALL operate on the current workspace chat composer and the spec SHALL contain no leftover old-surface assertion.

### S4: Integration suite builds plugin workspaces first (P1)

**Acceptance Criteria**

10. WHEN a developer runs `npm run test:integration` THEN the script SHALL run `npm run build:plugins` before Jest through a `pretest:integration` entry, and `README.md` SHALL document that the integration suite requires `npm run build:plugins` first (direct `npx jest` runs keep working).
11. WHEN `npm run test:integration` runs in a fresh worktree with unbuilt plugin workspaces THEN the suites that previously failed only with `PluginLoadError`/missing plugin libs SHALL pass, and any remaining provider/frontend/workflow failures SHALL be recorded as new `BUG-*.md` artifacts (or noted when already filed) with the run summary and duration in `REPORT.md`.

## Out of scope

| Excluded | Why |
| --- | --- |
| rewriting `parseChatMarkdown` or the chat markdown component's rendered output | the shared parser already covers the block types; only the file preview switches to it |
| changing the at-file components' public inputs/outputs (`sendEvent` etc.) | consumers bind those names; only the inner library imports/bindings change |
| adding new e2e coverage for the removed dock | the dock has no current equivalent; obsolete cases are deleted |
| building every plugin in `npm run build` or CI config changes | `BUG-21-12-2026-10` asks for the integration setup step and docs; CI runs the suite separately |
| fixing provider/frontend/workflow integration failures unrelated to unbuilt plugins | filed as separate `BUG-*.md` artifacts per the ticket |
| fixing `npm run lint` / frontend test runner | Group 6 handles tooling stability |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| shared parser for file preview | import `parseChatMarkdown` from `@harness/agent` utilities directly and adapt the preview template to `ChatMarkdownBlock` (including inline token arrays and nested list children) | one parser, no new module; the shared parser already returns typed blocks and safe links | n |
| e2e replacement selectors | `[data-testid='chat-composer-input']` textarea inside the workspace chat and `[data-testid='harness-at-file-picker']` rows; delete old dock assertions | the old selectors do not exist in `src/`; the picker is the current `@` surface | n |
| integration setup mechanism | `pretest:integration: npm run build:plugins` in `package.json` | npm runs it automatically before `npm run test:integration`, no custom wrapper; documented in README | n |
| file-preview output differences | accept the shared parser's table and nested-list rendering as the new truth and record any visual delta in checks `**Walked:**` / `REPORT.md` | ticket says the change alters tables/nested lists and needs a visual check | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product goals match the four tickets.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md` - frontend consumer rules for `src/ui/harness` and `src/ui/files` imports (`@harness/agent`, no stale library entries).
- `workdocs/ai/skills/decaf-angular-component/SKILL.md` - touched components keep their `theme.ts` class maps and public component contract.
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md` - test rules; frontend Vitest is red at base, so runnable proofs are Jest tests under `tests/` plus browser walks.
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md` - component input/output binding types and Jest tests.
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md` - JSDoc updates for touched symbols.
- `/home/demerson/development/saaskit/utils/ai/skills/playwright-cli/SKILL.md` - browser/e2e selector updates and preview walks.
- `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` - reviewer method.

## Sources

- `workdocs/ai/artifacts/TICKET-21-12-2026-09-deduplicate-the-chat-markdown-parser-and.md` - markdown dedupe ticket
- `workdocs/ai/artifacts/TICKET-21-12-2026-12-moved-at-file-components-use-the-library.md` - at-file library import ticket
- `workdocs/ai/artifacts/BUG-21-12-2026-11-at-file-composer-e2e-targets-a-component.md` - e2e old selector bug
- `workdocs/ai/artifacts/BUG-21-12-2026-10-full-integration-suite-fails-without-all.md` - integration setup bug
