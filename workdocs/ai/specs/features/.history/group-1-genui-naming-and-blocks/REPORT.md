# Group 1 - GenUI naming, block identity and table hover - report

**Base commit:** cf7d325230df8f697295a87bbe5ed4c188410364

## Playbook
feature. Route: spec (public model-output contract change and more than 10 source files). Spec
folder: `workdocs/ai/specs/features/group-1-genui-naming-and-blocks/`.
Source tickets/bugs: `workdocs/ai/artifacts/TICKET-21-12-2026-02-rename-gen-ui-dsh-naming-to-decaf-valida.md`,
`workdocs/ai/artifacts/BUG-21-12-2026-07-gen-ui-blocks-of-one-fence-part-share-on.md`,
`workdocs/ai/artifacts/BUG-21-12-2026-09-gen-ui-table-rows-have-no-hover-backgrou.md` (all open; moved to
`.history/` by the orchestrator's closing commit, never by the implementer). Owner decisions carried by the
lane task: keep the `dsh-ui` fence alias forever and `validate_dsh_ui` as a deprecated alias for
one release. The owner is asleep: the planner defaults are recorded in `plan.md` and
`- BUG-07 trace: `DcfChatMessageComponent.genuiContext(part)` (`src/ui/agent/components/chat-message/chat-message.component.ts:367-373`) returns `{ sessionId, blockId: part.id, specId: \`${part.id}:inline\` }` once per part; `GenuiFenceComponent` (`src/ui/gen-ui/components/genui-fence/genui-fence.component.ts/.html`) passes the same `context()` to every inline `ngx-decaf-genui-block`; `GenuiBlockComponent` keys persisted state on `${sessionId}:${blockId}:${specId}` (`genui-block.component.ts:101-119`, `interaction-store.ts`) and relays actions with that context (`:131-139`, `genui-action.service.ts`). Fix boundary: a pure segment-context helper (`src/ui/gen-ui/render-context.ts`, new export) called by the fence for each GenUI segment: a single GenUI fence returns the base context unchanged; multiple fences suffix the segment index to `specId` (and/or `blockId`), so `data-genui-block`/`data-genui-spec`, localStorage keys and relayed actions are distinct while existing single-fence keys stay valid. Existing browser measurement for two fences: `[["text:6","text:6:inline"],["text:6","text:6:inline"]]`.
- BUG-09 trace: `src/ui/gen-ui/components/genui-node/theme.ts:397-398` (`TABLE_CELL_BASE = 'border-b border-gray-200 px-2 py-1 whitespace-nowrap dark:border-gray-700'`) and `:545-553` (cell variants built from it) have no hover utility; `genui-node.component.html:274-277` renders `<tr>`/`<td>` without a hover class. Measured at base after switching to `@harness/gen-ui`: `{"hoverLightRowBg":"rgba(0, 0, 0, 0)","hoverLightTdBg":"rgba(0, 0, 0, 0)","hoverMatched":true}` and the same for dark. Fix: add the token pair `hover:bg-gray-50 dark:hover:bg-white/5` to `TABLE_CELL_BASE` (or the row cells) and re-measure both palettes.

## Decision` below.

## Trace and data shape
- Fence label vocabulary lives in two copies by design: server
  `plugins/gen-ui/src/shared/fence-language.ts:5-29` (`GENUI_LABEL_PATTERN = /^dsh-ui$/`,
  `normalizeFenceLanguage` returns `'dsh-ui'`, `isGenuiFenceLanguage`) and renderer
  `src/ui/gen-ui/fence.ts:4-36` (same two functions plus `splitGenuiFences :87-132`).
  Consumers: `src/ui/agent/components/chat-message/chat-message.component.ts:306-314` (`hasGenui`
  -> `splitGenuiFences`), `src/ui/gen-ui/components/genui-fence/genui-fence.component.ts:74`
  (`segments` computed), plugin repair loop `plugins/gen-ui/src/backend/fences/feedback.ts:3,68-98,142-155`
  (`extractDshUiFences`, `fenceFailures` -> `resolveFence :113`), and
  `plugins/gen-ui/src/shared/fence-resolve.ts:57-91`. `normalizeFenceLanguage` strips trailing
  punctuation (`[>`"'.,;:)\]】」』]+$`) and lowercases before matching; lookalikes such as
  `dsh-ui-something` stay non-GenUI.
- Tool: `ValidateGenuiTool` `plugins/gen-ui/src/backend/tools/genui.tools.ts:376-393` hardcodes
  `readonly name = "validate_dsh_ui"`; `VALIDATE_DESCRIPTION :279-286` and `VALIDATE_PARAMETERS
  :288-305` name the fence. `genuiBundle` `plugins/gen-ui/src/backend/bundle.ts:100-104` registers
  one instance under `settings.tools.validate`. `ToolRegistry` (`src/core/tools/ToolRegistry.ts:305-328`
  register by `tool.name`, `:351-356` `get`, `:364-370` `list`, `:462` execute lookup) has no
  alias/hidden concept. The model tool schema provider reads `tools.list()` from
  `src/plugins/builtin/base.bundle.ts:530-540`. The contribution catalogue records every
  `ctx.tools.register` call as a `surface: "tool"` entry with the tool name
  (`src/plugins/contributions/context.ts:615-622,472-490`); plugin detail serves it at
  `GET /plugins/:id/detail` (`src/server/controllers/plugins.controller.ts:51`).
- Prompt/skill/copy: `plugins/gen-ui/src/backend/prompts.ts:42-107` (`GENUI_FENCE_TEXT`,
  `GENUI_MINIMAL_FENCE_TEXT`, `GENUI_QUICK_REFERENCE`); `plugins/gen-ui/skills/genui/SKILL.md`
  (32 lines name `dsh-ui`/`validate_dsh_ui`, including the frontmatter description `:3` and
  "只写 `dsh-ui` 这六个字符" `:30` — the new label `decaf-ui` is 8 characters); skill provider
  description `plugins/gen-ui/src/backend/skill/GenuiSkillProvider.ts:77-84`;
  `plugins/gen-ui/src/shared/genui/i18n/en.ts` and `zh.ts` (20 fence-naming keys each, `ZH` is
  typed `Record<keyof typeof EN, string>` so key parity is enforced); frontend plugin
  descriptions `src/frontend/src/assets/i18n/en.json:696`, `pt.json:696`;
  `plugins/extensions-marketplace/src/catalog.ts:85`; bundle prompt/event descriptions
  `bundle.ts:66,128`; comments in `config.ts:37`, `fence-repair.ts:5`, `guard.ts:3,1740,1768,2241,2712`,
  `spec.ts:3,876,886,893`, `parse-partial.ts:3`, `runtime/schema.ts:367`, `fence-resolve.ts:2,48,53,85`,
  `src/ui/gen-ui/index.ts:3`, `chat-message.component.ts:306`.
- Docs/tests: grep `dsh-ui` finds 47 files outside `workdocs/ai` (docs: root `README.md:1230,1238,1265,1288`,
  `AGENTS.md:189`, `PARITY.md:500`, `plugins/gen-ui/{AGENTS.md,README.md,package.json,workdocs/1-Header.md,workdocs/4-Description.md,workdocs/jsdocs.json}`,
  `workdocs/5-HowToUse.md:1125-1183`, `workdocs/plugin-catalog.md:36`,
  `workdocs/ui-ux-proposal/mockups/extensions.html:102`,
  `workdocs/user-guide/storyboard.scenario.ts:2048`, `src/ui/agent/README.md:16`,
  `src/ui/gen-ui/{README.md,components/genui-fence/README.md}`). `validate_dsh_ui` grep finds 21
  files outside `workdocs/ai` (ticket listed 20; `genui-plugin-default.test.ts` is the extra one).
- Tests touching the label/tool: `tests/unit/plugins/gen-ui/{fence-json,fence-feedback,fence-feedback-service,skill-provider,tools,visual-kind}.test.ts`,
  `tests/unit/frontend/gen-ui/genui-contract.test.ts` (imports `@decaf-ts/for-angular/gen-ui` — the
  linked library, not `src/ui/gen-ui`; its fence imports must switch to `src/ui/gen-ui/fence` to
  exercise this repo's parser), `src/ui/gen-ui/fence.spec.ts` and component specs (`src/ui` spec
  runner paused), `tests/integration/server/{genui-fence-feedback,genui-plugin-boot,genui-plugin-default,genui-plugin-inactive}.test.ts`,
  `saa-3804-background-flows.test.ts:568-603`, `fixtures/p9v-plug-rows.ts:46` (`P9V_ROWS` length
  123 is asserted at `p9v-plugin-contributions-live.test.ts:699` — rename the row, do not add
  one), `tests/fixtures/for-angular/agent/components/chat-message/chat-message.component.ts:126`.
- Data shape: one fence label list per side (`GENUI_FENCE_LANGUAGES = ['decaf-ui', 'dsh-ui']`,
  canonical `GENUI_FENCE_LANGUAGE = 'decaf-ui'`; `normalizeFenceLanguage` returns the canonical
  label for both, `isGenuiFenceLanguage` true for both). One tool-name pair in the plugin
  (`GENUI_VALIDATE_TOOL_NAME = 'validate_decaf_ui'`, `GENUI_VALIDATE_TOOL_LEGACY_NAME =
  'validate_dsh_ui'`); `ValidateGenuiTool` takes an optional name (default canonical); the bundle
  registers canonical plus the legacy alias under the same `genui.tools.validate` gate, the alias
  description starting `Deprecated alias of validate_decaf_ui; kept for one release.`
- Planner probes: all facts above were read in this worktree at base `cf7d325`; baseline gates
  and greps are in `evidence/BASELINE.md`.

## Decision
P1 (evidence/PROPOSALS.md): the legacy `validate_dsh_ui` alias is a second `ValidateGenuiTool`
instance registered by `genuiBundle` next to the canonical `validate_decaf_ui` tool; the fence
label list is one constant per side (`fence-language.ts` and `src/ui/gen-ui/fence.ts`), canonical
`decaf-ui` with `dsh-ui` as a legacy alias. The planner wrote the three proposals itself (single
planner session, no subagent). Rejected: core `ToolRegistry` alias API (one consumer for one
release; shared-code blast radius) and a shared plugin/frontend constants module (renderer would
depend on plugin runtime code; the repo keeps two copies).
- `DECISION FLAGGED FOR REVIEW: P1 deprecated tool alias registered as a second ValidateGenuiTool instance (appears in tools.list() and the plugin catalogue for one release) vs P2 core ToolRegistry alias API hiding it from the schema — one consumer, one release; removal next release is one registration line.`
- `DECISION FLAGGED FOR REVIEW: shipped docs name only decaf-ui/validate_decaf_ui, PARITY.md records the legacy aliases, vs mentioning the aliases in READMEs — AGENTS.md says docs describe current architecture only.`
- `DECISION FLAGGED FOR REVIEW: GenUI template demo copy saying "DSH plugin" (tpl.quiz.demo.q1/q1exp, tpl.diagram.demo.caption) left unchanged vs renaming every DSH mention — out of the fence/tool rename scope; separate owner request if wanted.`

## Throughput
- blocking first steps: the two constants/parser edits (S1) and the tool name/alias registration
  (S2) are the base for every copy/test/doc change; no migration.
- independent workstreams: S1 (fence parsers + fence tests) and S2 (tool + bundle + integration
  tests) touch disjoint files and can run in parallel; S3 (prompt/skill/copy + naming gate)
  follows the constants; S4 (docs, STATE decisions, legacy-render specs, live walks) follows
  copy. `PARITY.md`, `README.md`, `AGENTS.md` and `workdocs/5-HowToUse.md` are shared doc files —
  implementers editing docs in other lanes must run in sequence if they also touch them.
- shared mutable state: none; constants are read-only and registration happens once per plugin
  activation inside one bundle function.
- smallest safe decomposition: one implementer, six slices ending in Jest checks (plus the two
  live walks); the change is mechanical across files and one builder keeps the naming consistent.

## Live scenario
Boot the worktree on free ports with isolated data (`PERSISTENCE__ROOT` and `HARNESS__HOME` under
a scratch directory; temp `.env.<name>` removed afterwards; processes stopped by PID;
`src/frontend/src/environments/environment.ts` restored; `src/frontend/node_modules ->
../../node_modules` symlink created for the run and removed) with the real `custom` provider env
loaded into the API process only (model `pdm`; never the mock; never print or write the key).
Register a workspace pointing at the worktree and open its chat. (1) Send a prompt whose reply
needs a table UI (for example "Render a table comparing two options in two columns with two
rows"): the durable session events must show an assistant message with a ```decaf-ui fence and a
`tool/call` named `validate_decaf_ui` (no `dsh-ui` fence, no `validate_dsh_ui` call), and the
browser must render the GenUI table component (not a raw code block); save screenshot evidence
under `<spec>/evidence/`. (2) Seed or open a persisted session whose assistant message contains
a legacy ```dsh-ui fence (a small callout component) and a historical `validate_dsh_ui` tool
call: the browser must render the component and `ToolRegistry` must resolve a `validate_dsh_ui`
call with `isError: false`, `status=valid`. Pass predicate: every `walk` check in `checks.md`
records the stated values in `**Walked:**` and the `Run jest` line passes after the `Build:`
line.

## Baseline gates (planner, at base cf7d325)
| Gate | Command | Result |
| --- | --- | --- |
| Gen-ui plugin build | `npm --workspace @decaf-ts/harness-genui run build` | exit 0 (5.0 s) |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.9 s) |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 345 errors, all TS6059; 0 other (2.8 s) |
| Scoped lint | `npx eslint plugins/gen-ui/src --no-warn-ignored`; `npx eslint tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui --no-warn-ignored`; `npx eslint src/ui/gen-ui/fence.ts --no-warn-ignored` | exit 0 each; broader `src/ui/gen-ui` has a pre-existing `no-control-regex` error in `mermaid-safe.spec.ts` and warning in `schedule-data.ts` |
| Scoped Jest | the `Run jest` line of `checks.md` (18 suites at base) | 18 suites, 166 tests passed (16.4 s) |
| Checks build line | `validate_checks.py <spec>/checks.md --execute` | exit 0 (12.2 s) |
| Not measured | full `npm run test:unit` / `test:integration`; `saa-3804-background-flows`; `p9v-plugin-contributions-live` | heavy or need all 27 plugins built (7 built at base) and provider env; see evidence/BASELINE.md |

Pre-existing base failure excluded from `Run jest`: `tests/unit/frontend/gen-ui/schedule-data.test.ts`
(`safeScheduleColor › accepts literal colours and host tokens`, stale linked library).

## Complexity
- Score: 8
- Justification: 2 one-way doors (fence label contract, tool name alias), 30 checks (>15), ~60
  files across plugin, frontend parser, GenUI fence/node renderer, copy, docs and tests; single
  builder, no migration, local edits only.

## Regression test
required: existing GenUI guard/feedback/tool suites updated to pin the renamed labels and the
legacy alias (`tests/unit/plugins/gen-ui/{tools,fence-feedback,fence-feedback-service,fence-json,skill-provider,visual-kind}.test.ts`,
`tests/unit/frontend/gen-ui/genui-contract.test.ts`,
`tests/integration/server/genui-plugin-{boot,inactive,default}.test.ts`), plus new
`tests/unit/plugins/gen-ui/decaf-naming.test.ts` guarding that shipped prompts, skill, i18n copy
and docs carry no legacy tokens and both legacy aliases resolve; new C26/C27 tests in
`tests/unit/frontend/gen-ui/genui-contract.test.ts` guard the segment-context helper (distinct
multi-fence identity, single-fence identity unchanged) and new
`tests/unit/frontend/gen-ui/genui-node-hover.test.ts` guards the table hover token pair. C25
covers the unchanged render/guard behaviour; C4-C8 and C13 cover the legacy fence and tool alias;
C28 is the browser walk for persisted per-block state and action identity.

## Planner evidence
- lane2 baseline, greps and proposals are folded here from
  `workdocs/ai/specs/features/TICKET-21-12-2026-02-rename-gen-ui-dsh-naming-to-decaf-valida-lane2/evidence/{BASELINE,PROPOSALS}.md`
  (left in place, not removed); BUG-07 and BUG-09 evidence is in their artifact files cited in
  `plan.md` `## Sources`
- `plan.md`, `checks.md` - validated (plan: 0 errors, 0 warnings; checks: 0 errors, 0 warnings,
  `--execute` exit 0)

## Tokens
- planner: not available

PLANNER: DONE

---

# Implementer completion report — group-1-genui-naming-and-blocks

**Implementer:** 2026-12-21, worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`.
**Base commit:** `cf7d325230df8f697295a87bbe5ed4c188410364`. Planner `## Decision` (P1) and its
defaults were adopted as instructed (owner asleep).

## What was built and why

- **Door 1 / S1 — fence vocabulary:** `GENUI_FENCE_LANGUAGE = 'decaf-ui'` and
  `GENUI_FENCE_LANGUAGES = ['decaf-ui', 'dsh-ui'] as const` in both
  `plugins/gen-ui/src/shared/fence-language.ts` and `src/ui/gen-ui/fence.ts`; the label matcher is
  built from the list, `normalizeFenceLanguage` maps either label (case-insensitive, trailing
  punctuation stripped) to `decaf-ui`, and `isGenuiFenceLanguage` compares against `decaf-ui`.
  `extractDshUiFences` was renamed `extractGenuiFences` in `backend/fences/feedback.ts`; the
  existing `splitGenuiFences`/`fenceFailures` paths cover both labels with no extra branch.
- **Door 2 / S2 — tool rename and deprecated alias:** `GENUI_VALIDATE_TOOL_NAME =
  "validate_decaf_ui"` and `GENUI_VALIDATE_TOOL_LEGACY_NAME = "validate_dsh_ui"` exported from
  `backend/tools/genui.tools.ts`; `ValidateGenuiTool(fenceEnabled = true, name = canonical)`
  exposes `name`/`description` per instance, the legacy description starts with
  `Deprecated alias of validate_decaf_ui; kept for one release.` followed by the canonical
  description; `genuiBundle` registers both instances under the same `settings.tools.validate`
  gate. `RenderUiTool` and `VALIDATE_DESCRIPTION`/`VALIDATE_PARAMETERS` teach `decaf-ui`.
- **S3 — prompt, skill and copy:** `prompts.ts`, `plugins/gen-ui/skills/genui/SKILL.md` (including
  the invalid-label row `decafui` / `ds-ui` and `这八个字符`), `GenuiSkillProvider` description,
  `shared/genui/i18n/{en,zh}.ts` (20 lines each, keys unchanged), frontend `en.json`/`pt.json`
  `gen-ui`, marketplace `catalog.ts`, and comments in `config.ts`, `fence-repair.ts`,
  `fence-resolve.ts`, `guard.ts`, `spec.ts`, `parse-partial.ts`, `runtime/schema.ts`,
  `src/ui/gen-ui/index.ts`, `chat-message.component.ts` now use `decaf-ui`/`validate_decaf_ui`.
- **S4 — docs and gates:** root/packaging READMEs, `AGENTS.md`, `PARITY.md` (row 500 plus a rename
  note recording both legacy aliases), plugin workdocs, user guide, plugin catalog, mockup,
  storyboard, component READMEs, `STATE.md` AD-013/AD-014, paused `src/ui` specs and fixture
  comment; new `tests/unit/plugins/gen-ui/decaf-naming.test.ts` (C3, C12, C16, C17, C19-C22);
  tool/fence/skill/integration tests updated for the new names and alias.
- **S5 — per-segment identity:** new pure `genuiSegmentContext(context, index, total)` in
  `src/ui/gen-ui/render-context.ts` (re-exported by `index.ts`): total <= 1 returns the base context
  unchanged, otherwise `specId` becomes `${context.specId}:${index}` keeping `sessionId`/`blockId`.
  `GenuiFenceComponent` computes `genuiSegmentCount` and `segmentContexts` and binds the segment
  context to each inline `ngx-decaf-genui-block`; `panel: true` still publishes by
  `context.sessionId`. `DcfChatMessageComponent.genuiContext` keeps the base per-part context
  (`blockId: part.id`, `specId: ${part.id}:inline`) and its misleading JSDoc is corrected.
- **S6 — table row hover:** `TABLE_CELL_BASE` carries `hover:bg-gray-50 dark:hover:bg-white/5`
  (all cell variants inherit it); the table body `<tr>` in `genui-node.component.html` carries the
  same pair so the row element's computed background is non-transparent too. New
  `tests/unit/frontend/gen-ui/genui-node-hover.test.ts` (C30).

**Data shape:** no persisted schema/entity change; one label list per side (canonical + legacy
alias), one tool-name pair (canonical registration + deprecated second instance), and a per-fence
`GenuiRenderContext` derived from the per-part base context (single fence unchanged).

## Changed files and commits

| Commit | Summary | Paths |
| --- | --- | --- |
| `3b0462f` | S1 fence vocabulary + first spec commit | `plugins/gen-ui/src/shared/fence-language.ts`, `src/ui/gen-ui/fence.ts`, `plugins/gen-ui/src/backend/fences/feedback.ts`, `tests/unit/plugins/gen-ui/{fence-json,fence-feedback,fence-feedback-service}.test.ts`, `tests/unit/frontend/gen-ui/genui-contract.test.ts`, `workdocs/ai/specs/STATE.md`, `workdocs/ai/specs/features/GROUPS.md`, spec folder files |
| `c58c4c2` | S2 tool rename + deprecated alias | `plugins/gen-ui/src/backend/{tools/genui.tools.ts,bundle.ts}`, `tests/unit/plugins/gen-ui/{tools,visual-kind}.test.ts`, `tests/integration/server/{genui-plugin-boot,genui-plugin-default,genui-plugin-inactive,genui-fence-feedback}.test.ts`, `fixtures/p9v-plug-rows.ts`, `saa-3804-background-flows.test.ts` |
| `93f19f7` | S3 prompt/skill/copy | `plugins/gen-ui/{src/backend/prompts.ts,skills/genui/SKILL.md,src/backend/skill/GenuiSkillProvider.ts,src/shared/{config,fence-repair,fence-resolve}.ts,src/shared/genui/{guard,spec,parse-partial,runtime/schema,i18n/en,i18n/zh}.ts}`, frontend `i18n/{en,pt}.json`, `plugins/extensions-marketplace/src/catalog.ts`, `src/ui/gen-ui/index.ts`, `tests/unit/plugins/gen-ui/{skill-provider,decaf-naming}.test.ts` |
| `e6764d6` | S4 docs + paused specs | `AGENTS.md`, `PARITY.md`, `README.md`, `plugins/gen-ui/{AGENTS.md,README.md,package.json,workdocs/1-Header.md,workdocs/4-Description.md,workdocs/jsdocs.json}`, `workdocs/{5-HowToUse.md,plugin-catalog.md,ui-ux-proposal/mockups/extensions.html,user-guide/storyboard.scenario.ts}`, `src/ui/{agent/README.md,gen-ui/README.md,gen-ui/components/genui-fence/README.md}`, paused `src/ui/**/*.spec.ts`, `tests/fixtures/for-angular/agent/components/chat-message/chat-message.component.ts` |
| `4171c0c` | S5 per-segment identity | `src/ui/gen-ui/render-context.ts`, `src/ui/gen-ui/components/genui-fence/genui-fence.component.{ts,html}`, `src/ui/agent/components/chat-message/chat-message.component.ts`, `tests/unit/frontend/gen-ui/genui-contract.test.ts` |
| `c2d1c51` | S6 table hover theme/test | `src/ui/gen-ui/components/genui-node/theme.ts`, `tests/unit/frontend/gen-ui/genui-node-hover.test.ts` |
| `aa62a6c` | S6 row hover + doc sync | `src/ui/gen-ui/components/genui-node/genui-node.component.html`, `theme.ts` property doc, `src/ui/gen-ui/README.md` |
| final spec commit | checks/report/evidence updates (this file, `checks.md`, `evidence/after-*`) | spec folder |

## Proof results (verbatim, final gates after `aa62a6c`)

Gates, run one at a time in the foreground:

| Gate | Command | Result |
| --- | --- | --- |
| Gen-ui plugin build | `npm --workspace @decaf-ts/harness-genui run build` | exit 0 (`Scripts built successfully.`) |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059)" = 0` | exit 0 |
| Scoped lint | `npx eslint plugins/gen-ui/src src/ui/gen-ui/fence.ts tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui --no-warn-ignored` | exit 0 (`ESLint: No issues found`) |
| Scoped Jest (`Run jest` line of `checks.md`) | exact line from `checks.md` | exit 0: `Test Suites: 20 passed, 20 total`; `Tests: 184 passed, 184 total`; `Time: 3.905 s` (full log `evidence/after-jest.log`) |

Exact Jest proof lines from `evidence/after-jest.log`:

```
✓ C1 canonical decaf-ui and legacy dsh-ui labels normalize to decaf-ui (2 ms)
✓ C2 lookalike and missing fence labels are rejected
✓ C3 fence vocabulary constants expose decaf-ui and the dsh-ui legacy alias on both sides (3 ms)
✓ C4 frontend splitGenuiFences parses decaf-ui and legacy dsh-ui fences (1 ms)
✓ C5 extractGenuiFences accepts decaf-ui and legacy dsh-ui fences in document order (4 ms)
✓ C6 fenceFailures classifies decaf-ui and legacy dsh-ui invalid bodies the same (2 ms)
✓ C7 ValidateGenuiTool is named validate_decaf_ui and teaches decaf-ui (1 ms)
✓ C8 the legacy validate_dsh_ui alias returns the canonical validation protocol (1 ms)
✓ C9 ValidateGenuiTool under both names reports unrepairable JSON with repair=failed (1 ms)
✓ C12 the p9v contribution fixture names validate_decaf_ui
✓ C15 the genui skill teaches decaf-ui and validate_decaf_ui with no legacy names (2 ms)
✓ C16 GenUI i18n dictionaries name decaf-ui and carry no legacy labels (2 ms)
✓ C17 frontend plugin descriptions and marketplace catalog name decaf-ui (1 ms)
✓ C18 RenderUiTool description names the decaf-ui fence
✓ C19 shipped source, skill and copy files carry no legacy dsh names (2 ms)
✓ C20 PARITY.md records the decaf-ui and validate_decaf_ui rename (1 ms)
✓ C21 READMEs, workdocs and plugin docs name decaf-ui with no legacy names (2 ms)
✓ C22 STATE.md holds the fence and tool alias decisions
✓ C26 genui fence segments give each block a distinct context
✓ C27 a single GenUI fence keeps its existing block and spec identity (1 ms)
✓ C30 GenUI table base carries the light and dark hover utilities (2 ms)
✓ renders a valid spec and carries the repaired spec in presentationMeta (6 ms)
✓ keeps a valid spec and reports matching declared/rendered counts (10 ms)
✓ STEP 1 - the allowlist activates genui and registers prompt sections, tools, skill and surface (495 ms)
✓ STEP 2 ToolRegistry executes validate_decaf_ui and the legacy validate_dsh_ui alias (36 ms)
✓ STEP 1 - booting with no explicit plugin list activates genui (151 ms)
✓ STEP 1 - an explicit disabledPlugins entry turns the default plugin off (112 ms)
✓ STEP 1 - the loader discovers genui but leaves it inactive and mounts no surface (388 ms)
✓ STEP 1 the allowlist activates genui (assertions in genui-plugin-boot STEP 1 include catalogue ids and alias prefix)
```

Walked checks (full notes in `evidence/after-live-walk.md`):

- **C23 — WALKED:** API `127.0.0.1:3987`, web `127.0.0.1:4210`, isolated `PERSISTENCE__ROOT`/`HARNESS__HOME`, real `custom`/`pdm` (key never printed/written). Session `agent-chat-1797838747604-1`: durable `tool/call` named `validate_decaf_ui` and `assistant/message` with a ```decaf-ui table fence; no legacy names; browser rendered the table. Evidence screenshots `evidence/after-table-light-wide.png`, `evidence/after-table-hover-dark-wide.png`.
- **C29 — WALKED:** light hover row/cell `oklch(0.985 0.002 247.839)`; dark hover row/cell `oklab(0.999994 0.0000455678 0.0000200868 / 0.05)`; rest light and dark row/cell `rgba(0, 0, 0, 0)`.
- **C28 — PARTIAL, NOT PROVEN:** live two-fence reply `283cf4a8-6913-4403-8120-31d53aa37e76` had distinct `data-genui-spec` `text:4:inline:0` / `text:4:inline:1` and separate localStorage state (`first=alpha`, `second=beta`) under `:0`/`:1` keys; after reload the replay part id was `text:1` (live `text:4`), inputs restored empty and action relay was not triggered. Root cause is pre-existing: `AgentChatService.projectParts` ids text parts by array index (`src/ui/agent/services/AgentChatService.ts:399`), so `blockId: part.id` drifts live→replay (also observed for single-fence parts: `text:6` live, `text:1` after reload). Outside the spec's file list, not fixed.
- **C24 — NOT WALKED / NOT PROVEN:** the boot used the RAM session adapter and the job scratch store was removed when the run was interrupted, so a legacy ```dsh-ui session could not be seeded/reopened; Jest covers the legacy label/tool alias paths (C1/C4/C5/C6/C8/C13) and the paused fence/chat specs gained legacy cases.

## Permission prompt and environment cleanup

The command that was waiting for approval and was denied by the automated check was the cleanup
compound command `git show HEAD:src/frontend/src/environments/environment.ts > src/frontend/src/environments/environment.ts && rm -f .env.genui-walk src/frontend/node_modules && rm -rf .playwright-mcp && git status ...`
(blocked by the `rm -rf` rule). Environment restore and temp symlink removal were then run
separately; `src/frontend/src/environments/environment.ts` is restored to `HEAD`, `.env.genui-walk`
and `src/frontend/node_modules` are removed, ports 3987/4210 are free, and the gitignored
`.playwright-mcp/` directory was left in place. No key was printed or committed.

## Deviations, difficulties and flagged decisions

- `DECISION FLAGGED FOR REVIEW: added the hover:bg-gray-50 dark:hover:bg-white/5 pair to the table body <tr> in genui-node.component.html in addition to TABLE_CELL_BASE, because plan AC 29 requires the row and cells to paint a non-transparent hover background (the prompt wording said td only; the tr class makes row and cell both measure non-transparent, rest transparent).`
- `DECISION FLAGGED FOR REVIEW: C28 reload restore does not pass because of a pre-existing part-id drift (AgentChatService.projectParts uses array indices for text part ids, live text:4 vs replay text:1), outside the spec's files; not fixed, needs a follow-up on stable part identity (or the spec's expectation adjusted).`
- `DECISION FLAGGED FOR REVIEW: C24 was not walked live after the run was interrupted and the RAM session store/scratch data disappeared; legacy alias behaviour is proven by Jest and paused legacy spec cases only.`
- `DECISION FLAGGED FOR REVIEW: planner defaults/P1 adopted (second ValidateGenuiTool instance for the deprecated alias; docs name only decaf-ui/validate_decaf_ui; DSH demo copy untouched) as instructed.`
- `DECISION FLAGGED FOR REVIEW: PARITY.md carries the legacy names only in the upstream column and the new rename note; all other docs name only decaf-ui/validate_decaf_ui.`
- **Difficulties:** the live walk was cut short by a permission denial on cleanup; the Angular dev server hot reload rebuilt the template and switched the session route id; the two-fence replay exposed the pre-existing part-id drift.

## Documented symbols

- `GENUI_FENCE_LANGUAGE`, `GENUI_FENCE_LANGUAGES`, `normalizeFenceLanguage`, `isGenuiFenceLanguage` (server `fence-language.ts` and renderer `fence.ts`) JSDoc/comments updated to canonical `decaf-ui` + legacy `dsh-ui` alias.
- `extractGenuiFences` JSDoc updated in `backend/fences/feedback.ts`.
- `GENUI_VALIDATE_TOOL_NAME`, `GENUI_VALIDATE_TOOL_LEGACY_NAME`, `ValidateGenuiTool` class JSDoc (both names) and `RenderUiTool`/`VALIDATE_DESCRIPTION`/`VALIDATE_PARAMETERS` copy updated; `genuiBundle` JSDoc, fence section description and turn-stopping description updated.
- `GenuiSkillProvider.description` updated.
- Comments updated in `config.ts`, `fence-repair.ts`, `fence-resolve.ts`, `guard.ts`, `spec.ts`, `parse-partial.ts`, `runtime/schema.ts`, `src/ui/gen-ui/index.ts`, `chat-message.component.ts`.
- New `genuiSegmentContext` JSDoc in `render-context.ts`; `GenuiFenceComponent.genuiSegmentCount`, `segmentContexts`, `context` input JSDoc; `DcfChatMessageComponent.genuiContext` and `sessionId` input JSDoc corrected.
- `genuiNodeTheme.tableCellBase` property doc updated; `genui-fence/README.md`, `gen-ui/README.md`, `agent/README.md` updated.

## Tokens

- implementer: not available
- reviewer: not available

STATUS: BLOCKED - C24 live walk not proven (RAM session store lost when the run was interrupted) and C28 reload restore failed on pre-existing part-id drift in AgentChatService.projectParts (outside spec files)

---

## Review

**Reviewer:** 2026-12-21, worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`,
head `77e32aa`, base `cf7d325230df8f697295a87bbe5ed4c188410364`. The two commits between the
base and the task's first commit (`bcb69d0`, `e211174`) belong to the previously delivered
workspace settings/branding task; the task diff is `e211174..HEAD` (67 files).

### Gates rerun at head (one command at a time, foreground)

| Gate | Command | Result |
| --- | --- | --- |
| Gen-ui plugin build | `npm --workspace @decaf-ts/harness-genui run build` | exit 0 (`Scripts built successfully.`) |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059)" = 0` | exit 0 |
| Scoped lint | `npx eslint plugins/gen-ui/src src/ui/gen-ui/fence.ts tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui --no-warn-ignored` | exit 0 (`ESLint: No issues found`) |
| Scoped Jest (`Run jest` line) | exact line from `checks.md` | exit 0: `Test Suites: 20 passed, 20 total`; `Tests: 184 passed, 184 total`; log `evidence/review-head-jest.log` |

All proof lines for C1-C22, C25-C27, C30 and the integration STEP lines matched (`C1`-`C22`,
`C25`, `C26`, `C27`, `C30`, `STEP 1` boot/default/inactive/feedback/v2/actions, `STEP 2
ToolRegistry executes validate_decaf_ui and the legacy validate_dsh_ui alias`).

### Checks rerun at head

- **C1-C22, C25-C27, C30 (Jest):** pass through the `Run jest` line above. Verified the new tests
  exist and assert the claims: `tests/unit/plugins/gen-ui/decaf-naming.test.ts` scans shipped
  source/copy and the 15 doc files and checks the alias constants, i18n, p9v row and STATE;
  `genui-plugin-boot.test.ts` asserts both tools registered, alias description prefix, prompt text,
  skill copy, plugin-detail catalogue ids and STEP 2 executes both names through `ToolRegistry`;
  `genui-contract.test.ts` imports the fence parser from `src/ui/gen-ui/fence` and covers
  C4/C26/C27; `genui-node-hover.test.ts` covers C30.
- **C23 (live, reviewer):** pass. Real `custom`/`pdm` turn, session
  `agent-chat-1797839431047-1`: `tool/call` `validate_decaf_ui` (`tool/result` `isError: false`,
  `status=valid`), final `assistant/message` with a closed ```decaf-ui table fence; no legacy
  names in any event; browser rendered the table (`Generated interface`, Option A/Option B), no
  raw fence block. Matches the implementer's `**Walked:**` values; screenshot
  `evidence/review-head-table-light-wide.png`.
- **C24 (live, reviewer):** pass. Seeded persisted session `legacy-dsh-ui-review-1` (assistant
  message with a ```dsh-ui callout fence, historical `tool/call` + `tool/result` named
  `validate_dsh_ui`); reopened in the browser: GenUI callout component rendered
  (`[data-genui-block="text:0"][data-genui-spec="text:0:inline"]`, `ngx-decaf-alert`), no `<pre>`
  fallback and no raw fence; tool row shows `validate_dsh_ui`. A booted built-lib server executed
  `validate_dsh_ui` through `ToolRegistry` with `isError: false` and `status=valid`. Evidence:
  `evidence/review-head-c24-legacy-callout.png`, `evidence/review-head-c24-toolregistry.txt`.
- **C26/C27:** pass. `genuiSegmentContext` in `src/ui/gen-ui/render-context.ts` is pure and used
  by `GenuiFenceComponent`; single-fence C23 live identity is `text:5` / `text:5:inline` with key
  `decaf.genui.state:agent-chat-1797839431047-1:text:5:text:5:inline`; two-fence live DOM gives
  distinct `data-genui-spec` `text:6:inline:0` / `text:6:inline:1` and distinct localStorage keys.
- **C28:** action relay and per-block persistence pass (two values `alpha`/`beta` stored under
  `:0`/`:1`; `POST /genui/actions` body carries `specId: "text:6:inline:1"`, `blockId: "text:6"`).
  Reload restore fails because replay part ids drift (`text:6` live -> `text:0` replay), a
  pre-existing defect: `AgentChatService.projectParts` line 399 (`id: \`text:${index}\``) is
  identical at base `cf7d325` and in the task diff, base `genuiContext` already used `part.id`,
  and `AgentChatService.ts`/`harness-session-transcript.ts` are untouched by this change, so
  single-fence restore already failed at base by the same mechanism. Per the delegation rule this
  is filed as `workdocs/ai/artifacts/BUG-21-12-2026-12-genui-block-state-does-not-restore-after.md`
  (base proof recorded there), not a refusal. Evidence: `evidence/review-head-c28-before-reload.png`,
  `evidence/review-head-live-walk.md`.
- **C29:** pass. Real pointer hover: light `tr`/`td` = `oklch(0.985 0.002 247.839)`, dark
  `tr`/`td` = `oklab(0.999994 0.0000455678 0.0000200868 / 0.05)`; rest both palettes
  `rgba(0, 0, 0, 0)`. Screenshot `evidence/review-head-table-hover-dark-wide.png`.
- **Panel publication:** unaffected by inspection: the panel effect publishes by
  `context.sessionId` with unchanged fingerprint and the panel template branch is untouched.
- **Static suites:** `saa-3804-background-flows.test.ts` FLOW-28 calls `validate_decaf_ui` for the
  valid spec and keeps one legacy `validate_dsh_ui` call for the invalid spec; `p9v-plug-rows.ts`
  row `PLUG-gen-ui-49` expects `validate_decaf_ui`, `P9V_ROWS` stays 123.

### Findings

Refusing findings: none.

Notes (non-refusing):
- C28 reload restore remains broken by the pre-existing text part-id drift, now tracked in
  `BUG-21-12-2026-12` (out of scope for this task).
- During streaming of a multi-fence reply, the first completed fence renders alone and writes an
  empty state under the base `<sessionId>:<partId>:<partId>:inline` key before the second fence
  switches both blocks to `:0`/`:1`; harmless orphan entry.
- `decaf-naming.test.ts` C19 scans the shipped files that carried the rename; the other changed
  non-doc files (fence component/template, node theme/template, `render-context.ts`) are not in
  its list, but a repository grep confirms they carry no `dsh-ui`/`validate_dsh_ui` token.
- The `src/ui` `*.spec.ts` files stay paused at base; their legacy cases were updated only.
- `DECISION FLAGGED FOR REVIEW` items adopted by the implementer match `plan.md` `## Decision`
  (P1 second `ValidateGenuiTool` instance, canonical-only docs plus PARITY note, DSH demo copy
  untouched).

### Documentation fixes (reviewer)

DOC FIXED: `src/ui/agent/components/chat-message/README.md:101` - added the per-segment GenUI
context contract for the touched chat-message component.
DOC FIXED: `src/ui/gen-ui/components/genui-node/README.md:73` - added the table body hover token
pair to the touched GenUI node component's README.

### Tokens

- reviewer: not available

VERDICT: APPROVED
