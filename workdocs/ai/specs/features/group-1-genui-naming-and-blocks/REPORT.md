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
