# Group 1 - GenUI naming, block identity and table hover

**Approved**: 2026-12-21 - user: "there is no \"dsh ui\" here, it is the harness UI; the tool must be called `validate_decaf_ui` and the naming has to change", "usa spec lean", and "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" (team mode: plan review waived; verification is the team reviewer's)

## Problem

The GenUI channel in this harness presents itself under the upstream name `dsh` everywhere the
model and the user read it, although this product has no "dsh ui". The model is taught to write
```dsh-ui fences and call `validate_dsh_ui`: the full and minimal fence prompt texts and the
quick reference name both (`plugins/gen-ui/src/backend/prompts.ts:42-106`), the bundled `genui`
skill names both 32 times (`plugins/gen-ui/skills/genui/SKILL.md:3-431`), the two model tool
descriptions name the fence (`plugins/gen-ui/src/backend/tools/genui.tools.ts:232,280,300`), and
the tool itself is registered as `validate_dsh_ui` (`genui.tools.ts:386`). Product copy repeats
the old name: 20 template/action/error keys in each GenUI translation dictionary
(`plugins/gen-ui/src/shared/genui/i18n/en.ts` and `zh.ts`), the frontend plugin descriptions
(`src/frontend/src/assets/i18n/en.json:696`, `pt.json:696`), the marketplace catalog
(`plugins/extensions-marketplace/src/catalog.ts:85`), the READMEs, the plugin workdocs and the
user guide. The owner's words are in the ticket: there is no "dsh ui" here, it is the harness
UI; the tool must be called `validate_decaf_ui` and the naming has to change.

Persisted conversations already contain ```dsh-ui fences, and old session logs carry `tool/call`
rows named `validate_dsh_ui`. Dropping the old names would turn those messages into raw JSON
code blocks and make replayed tool calls fail with `ToolNotFoundError`.

Who pays: every user who opens the plugin catalog, settings or docs sees a name that does not
belong to this product; the model is instructed under a foreign vocabulary. In the same GenUI
renderer, two `decaf-ui` fences in one assistant text part share the single `GenuiRenderContext`
built per part (`src/ui/agent/components/chat-message/chat-message.component.ts:367-373`);
measured in the browser as `data-genui-block`/`data-genui-spec` `[["text:6","text:6:inline"],["text:6","text:6:inline"]]`.
Both blocks therefore read and write the same persisted interaction state and relay the same
block/spec identity to `POST /genui/actions` (`src/ui/gen-ui/components/genui-block/genui-block.component.ts:101-119`).
Separately, a GenUI table row has no hover feedback in either palette: `TABLE_CELL_BASE` and
the table template carry no `hover:` utility, so a hovered row stays transparent
(`src/ui/gen-ui/components/genui-node/theme.ts:397-398, 545-553`, `genui-node.component.html:274-277`).

When this ships, the prompt, the skill, the tool schema and the UI copy teach and use
```decaf-ui and `validate_decaf_ui`, while a session written before the rename still renders its
`dsh-ui` fence and still resolves a `validate_dsh_ui` call; each fence of one part has its own
block/spec identity (a single-fence part keeps the existing one), and hovering a GenUI table row
paints a token-based hover background in light and dark.

## Shape

This reuses the existing fence-language normalizers on both sides (`fence-language.ts` server,
`fence.ts` renderer), the existing `ValidateGenuiTool` and the existing `ToolRegistry`
registration seam; no new component, route or parser is introduced. The rules that change an
outcome - which fence labels count as GenUI and under which tool name the validator resolves -
live in pure constants and functions in `plugins/gen-ui/src/shared/fence-language.ts`,
`src/ui/gen-ui/fence.ts` and `plugins/gen-ui/src/backend/tools/genui.tools.ts`, reached by Jest
(`tests/unit` and `tests/integration/server`).

1. assistant reply text or persisted message -> `splitGenuiFences` (exists) and
   `extractGenuiFences` (exists) - read the fence label through `fence-language.ts` (door 1) on
   the server and `src/ui/gen-ui/fence.ts` (door 1) in the renderer; the accepted list is
   `decaf-ui` canonical plus the legacy `dsh-ui` alias (door 1)
2. prompt assembly -> `genuiBundle` (exists) registers the `genui:fence` and `genui:reference`
   texts from `prompts.ts` (exists), the bundled skill from `GenuiSkillProvider` (exists) and
   the validator tool from `ValidateGenuiTool` (exists) under `genui.tools.validate`; the
   canonical name is `validate_decaf_ui` and the legacy `validate_dsh_ui` alias is registered
   alongside it for one release (door 2)
3. model tool call -> `ToolRegistry` (exists) resolves `validate_decaf_ui` or the legacy
   `validate_dsh_ui` by name to `ValidateGenuiTool` (exists) - both return the unchanged
   `[genui-validation]` protocol block
4. out: the assembled system prompt, the loaded `genui` skill, the tool descriptions and the
   UI copy teach only `decaf-ui` and `validate_decaf_ui`; old `dsh-ui` fences and old
   `validate_dsh_ui` calls still resolve through the two aliases (door 1, door 2)

```mermaid
sequenceDiagram
    participant M as assistant reply text
    participant S as splitGenuiFences
    participant E as extractGenuiFences
    participant FL as fence-language.ts
    participant FT as fence.ts
    participant B as genuiBundle
    participant P as prompts.ts
    participant G as GenuiSkillProvider
    participant T as ToolRegistry
    participant V as ValidateGenuiTool
    M->>S: 1. text with a decaf-ui or legacy dsh-ui fence
    S->>FT: 1. normalizeFenceLanguage(label)
    M->>E: 1. fence extraction for the repair loop
    E->>FL: 1. normalizeFenceLanguage(label)
    B->>P: 2. register genui:fence and genui:reference
    B->>G: 2. register the genui skill
    B->>V: 2. register validate_decaf_ui and legacy validate_dsh_ui
    B->>T: 2. tool registration
    T->>V: 3. resolve validate_decaf_ui or validate_dsh_ui by name
    V-->>T: 3. [genui-validation] protocol block
    T-->>M: 4. tool result copied into the next assistant turn
```

The block identity and the table hover are presentation rules in the existing fence renderer
(`src/ui/gen-ui/components/genui-fence/genui-fence.component.ts`, exists), the chat message
(`src/ui/agent/components/chat-message/chat-message.component.ts`, exists, already on the rename
path) and the GenUI node theme/template (`src/ui/gen-ui/components/genui-node/theme.ts` and
`genui-node.component.html`, exist): no new component or persistence schema is added; the
single-fence context keeps the existing localStorage key so previously saved interaction state
still rehydrates.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | the GenUI fence label was `dsh-ui` only, now `decaf-ui` is canonical and `dsh-ui` is a legacy alias - branched on by `src/ui/gen-ui/fence.ts:17-36`, `src/ui/agent/components/chat-message/chat-message.component.ts:306-314`, `plugins/gen-ui/src/shared/fence-language.ts:5-29` and the repair loop `plugins/gen-ui/src/backend/fences/feedback.ts:68-155` |
| domain | the model tool `validate_dsh_ui` is renamed `validate_decaf_ui`; the old name stays registered as a deprecated alias for one release - branched on by `plugins/gen-ui/src/backend/bundle.ts:100-104` and `ToolRegistry` name lookup `src/core/tools/ToolRegistry.ts:364-370,462` |
| stored data | nothing to migrate: persisted assistant messages keep `dsh-ui` fences and historical `tool/call` rows keep `validate_dsh_ui`; both are read through the aliases |
| readers | chat message `hasGenui`, `GenuiFenceComponent`, `GenuiFenceFeedbackService`, the system prompt sections, the bundled `genui` skill, frontend i18n plugin descriptions, marketplace catalog, plugin workdocs and user guide |
| domain | two GenUI fences of one text part had one `GenuiRenderContext`; each fence segment now gets its own block/spec identity (single-fence parts unchanged) - branched on by `GenuiBlockComponent` persisted state (`localStorage` key `sessionId:blockId:specId`) and the relayed action identity |
| readers | GenUI table rows (`genui-node` template and theme) now paint the hover token background in both palettes |

Data: none - no persisted entity, schema or event payload changes; only model-output and copy
strings change.

## Surface

None - no HTTP route or external API change; the model-facing naming contracts are Landing
doors 1 and 2.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| Fence language contract | `GENUI_FENCE_LANGUAGE = 'decaf-ui'` and `GENUI_FENCE_LANGUAGES = ['decaf-ui', 'dsh-ui'] as const` in `plugins/gen-ui/src/shared/fence-language.ts` and mirrored as `GENUI_FENCE_LANGUAGE = 'decaf-ui'` / `GENUI_FENCE_LANGUAGES = ['decaf-ui', 'dsh-ui'] as const` in `src/ui/gen-ui/fence.ts`; `normalizeFenceLanguage` maps both labels (case-insensitive, trailing punctuation stripped) to `decaf-ui` | drop `dsh-ui` support: persisted conversations would render raw JSON code blocks; share one constant module: the UI renderer would take a runtime dependency on the plugin package and the repo deliberately keeps the two copies |
| Tool name contract | `GENUI_VALIDATE_TOOL_NAME = 'validate_decaf_ui'`; `GENUI_VALIDATE_TOOL_LEGACY_NAME = 'validate_dsh_ui'`; the bundle registers both `new ValidateGenuiTool(fenceEnabled)` and `new ValidateGenuiTool(fenceEnabled, GENUI_VALIDATE_TOOL_LEGACY_NAME)`, whose description starts with `Deprecated alias of validate_decaf_ui; kept for one release.` | a core `ToolRegistry` alias API: a new shared contract for one consumer living one release; dropping the old name: old sessions replaying `validate_dsh_ui` calls would fail with `ToolNotFoundError` |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Fence vocabulary - `decaf-ui` canonical, `dsh-ui` legacy alias (P1)

Both parsers accept the canonical label and the legacy alias, and each side exposes one constant.

**Acceptance Criteria**

1. WHEN `normalizeFenceLanguage` in `plugins/gen-ui/src/shared/fence-language.ts` receives `decaf-ui`, `  DECAF-UI  `, or a trailing-punctuation form (`decaf-ui>`, `decaf-ui\``, `decaf-ui.`, `decaf-ui,`, `decaf-ui:`, `decaf-ui;`, `decaf-ui)`, `decaf-ui」`) THEN it SHALL return `decaf-ui`.
2. WHEN the same function receives `dsh-ui`, `  DSH-UI  `, `dsh-ui>` or `dsh-ui.` THEN it SHALL return `decaf-ui`.
3. IF a fence label is `decaf-ui-something`, `dsh-ui-something`, `decafui`, `dshui`, `ds-ui`, `json`, `null` or `undefined` THEN `isGenuiFenceLanguage` in both `fence-language.ts` and `src/ui/gen-ui/fence.ts` SHALL return `false`.
4. The files `plugins/gen-ui/src/shared/fence-language.ts` and `src/ui/gen-ui/fence.ts` SHALL each export `GENUI_FENCE_LANGUAGE` equal to `"decaf-ui"` and `GENUI_FENCE_LANGUAGES` equal to `["decaf-ui", "dsh-ui"]`.
5. WHEN frontend `splitGenuiFences` receives a closed fence labeled `decaf-ui` with a valid spec THEN it SHALL return a `genui` segment with the parsed spec, and a closed fence labeled legacy `dsh-ui` SHALL return the same segment.
6. WHEN plugin `extractGenuiFences` receives an assistant reply with a closed `decaf-ui` fence and an unterminated legacy `dsh-ui` fence THEN it SHALL return 2 fences in document order with `closed` equal to `true` and `false`.
7. WHEN `fenceFailures` receives an unparseable body in a `decaf-ui` fence or in a legacy `dsh-ui` fence THEN it SHALL report one failure with `error=invalid_json` and `repair=failed` for each.

### S2: `validate_decaf_ui` tool and deprecated `validate_dsh_ui` alias (P1)

The canonical tool name changes, the old name stays callable for one release, and both share one
implementation.

**Acceptance Criteria**

8. WHEN `new ValidateGenuiTool()` is constructed with defaults THEN its `name` SHALL be `validate_decaf_ui`, its description SHALL contain `decaf-ui` and SHALL NOT contain `dsh-ui` or `validate_dsh_ui`.
9. WHEN `new ValidateGenuiTool(true, GENUI_VALIDATE_TOOL_LEGACY_NAME)` executes a valid spec THEN the output SHALL contain `status=valid`, `next=emit_fence` and the same `validated_json:` JSON as the canonical tool.
10. WHEN `ValidateGenuiTool` under either name executes unrepairable JSON THEN the output SHALL contain `status=invalid`, `error=invalid_json` and `repair=failed`.
11. WHEN `genuiBundle` registers the plugin with `genui.tools.validate` true THEN `ToolRegistry` SHALL hold `validate_decaf_ui` and `validate_dsh_ui`, each with `requiresApproval === false` and a `spec` parameter, and the `validate_dsh_ui` description SHALL start with `Deprecated alias of validate_decaf_ui; kept for one release.`
12. IF `genui.tools.validate` is false or the genui plugin is disabled THEN neither `validate_decaf_ui` nor `validate_dsh_ui` SHALL be registered in `ToolRegistry` or listed in the plugin contribution catalogue.
13. WHEN `GET /plugins/@decaf-ts%2Fharness-genui/detail` answers with the plugin enabled THEN its catalogue SHALL list the 2 `surface: "tool"` ids `validate_decaf_ui` and `validate_dsh_ui`, and the fixture row `PLUG-gen-ui-49` SHALL name `validate_decaf_ui`.
14. WHEN `ToolRegistry.execute` runs a `validate_dsh_ui` call and a `validate_decaf_ui` call with the same valid spec THEN both SHALL return `isError: false`, `status=valid` and identical `validated_json:` content.

### S3: Prompt, skill and copy teach only `decaf-ui` and `validate_decaf_ui` (P1)

Every text the model and the user read names the new vocabulary and no legacy name.

**Acceptance Criteria**

15. WHEN `SystemPromptService.assemble` runs with genui enabled THEN `system` SHALL contain ``Render reply UI with a `decaf-ui` JSON block`` and `validate_decaf_ui`, the `genui:reference` section SHALL contain `validate_decaf_ui`, and `system` SHALL NOT contain `dsh-ui` or `validate_dsh_ui`.
16. WHEN the bundled `genui` skill is discovered and loaded THEN its description and content SHALL contain `decaf-ui` and `validate_decaf_ui` and SHALL NOT contain `dsh-ui` or `validate_dsh_ui`.
17. WHEN the GenUI dictionaries `plugins/gen-ui/src/shared/genui/i18n/en.ts` and `zh.ts` are scanned THEN no string SHALL contain `dsh-ui`, each dictionary SHALL contain `decaf-ui` on its 20 fence-naming template/action/error lines, and both SHALL keep the same key set.
18. WHEN the frontend plugin descriptions `src/frontend/src/assets/i18n/en.json:696`, `pt.json:696` key `gen-ui`, and `plugins/extensions-marketplace/src/catalog.ts:85` are read THEN each SHALL contain `decaf-ui` and SHALL NOT contain `dsh-ui`.
19. WHEN the `RenderUiTool` description is read THEN it SHALL contain `use a decaf-ui fence` and SHALL NOT contain `dsh-ui`.

### S4: Documentation, naming gate and live parity (P1)

The shipped docs and READMEs describe the new naming; a naming test guards them; a real-model turn
and an old session are proven on the real surface.

**Acceptance Criteria**

20. WHEN a naming scan reads the shipped non-test files in this change (the source and doc paths of `## Files to change`, excluding the two fence parser files, `genui.tools.ts` and `PARITY.md`) THEN none SHALL contain `dsh-ui` or `validate_dsh_ui`.
21. The `PARITY.md` gen-ui transformation map SHALL record the rename: `validate_decaf_ui` replaces upstream `validate_dsh_ui` with the old name kept as a one-release deprecated alias, and `decaf-ui` replaces the upstream `dsh-ui` fence with the old label read as a legacy alias forever.
22. WHEN the documentation files (`README.md`, `AGENTS.md`, `plugins/gen-ui/README.md`, `plugins/gen-ui/AGENTS.md`, `plugins/gen-ui/package.json`, `plugins/gen-ui/workdocs/1-Header.md`, `plugins/gen-ui/workdocs/4-Description.md`, `plugins/gen-ui/workdocs/jsdocs.json`, `workdocs/5-HowToUse.md`, `workdocs/plugin-catalog.md`, `workdocs/user-guide/storyboard.scenario.ts`, `workdocs/ui-ux-proposal/mockups/extensions.html`, `src/ui/agent/README.md`, `src/ui/gen-ui/README.md`, `src/ui/gen-ui/components/genui-fence/README.md`) are read THEN each piece of copy naming the fence or validate tool SHALL name `decaf-ui` or `validate_decaf_ui` and SHALL NOT contain `dsh-ui` or `validate_dsh_ui`.
23. The file `workdocs/ai/specs/STATE.md` SHALL hold active decisions `AD-013` (fence label contract, door 1) and `AD-014` (`validate_decaf_ui` with the `validate_dsh_ui` deprecated alias, door 2).
24. WHEN a real-model turn is asked through the chat to render a table or any UI of 3 or more nodes (live scenario) THEN the durable session events SHALL contain an assistant message with a ```decaf-ui fence and a `tool/call` named `validate_decaf_ui`, the browser SHALL render the UI block, and the turn text SHALL contain no `dsh-ui` fence and no `validate_dsh_ui` call.
25. WHEN a persisted session whose assistant message contains a legacy ```dsh-ui fence is reopened in the browser THEN the chat SHALL render the GenUI component (not a raw code block), and a historical `validate_dsh_ui` tool call SHALL still resolve through `ToolRegistry` with `status=valid`.

### S5: One identity per GenUI fence segment (P1)

Each GenUI block of a text part restores and relays its own state; a single-fence part keeps its
existing key.

**Acceptance Criteria**

26. WHEN an assistant text part contains two or more GenUI fences THEN each rendered `ngx-decaf-genui-block` SHALL carry a distinct `GenuiRenderContext` with a `blockId` or `specId` that includes the fence segment index, so `data-genui-block`/`data-genui-spec` differ between blocks.
27. WHEN an assistant text part contains exactly one GenUI fence THEN its context SHALL keep `blockId = part.id` and `specId = ${part.id}:inline` unchanged, so previously persisted interaction state rehydrates.
28. WHEN two blocks of one text part each have an input with different values and the page reloads THEN each block SHALL restore its own value, and an action relayed from the second block SHALL carry its own `blockId`/`specId` in the `POST /genui/actions` body.

### S6: GenUI table row hover in both palettes (P1)

**Acceptance Criteria**

29. WHEN the pointer hovers a GenUI table body row THEN the row and cells SHALL paint a token-based hover background (`hover:bg-gray-50 dark:hover:bg-white/5`) whose computed `background-color` is not `rgba(0, 0, 0, 0)` in both light and dark palettes.
30. WHEN the pointer leaves the row THEN its background SHALL return to transparent, and the change SHALL use existing Tailwind palette tokens with no hex/rgb literal and no new component.

## Skills

- `workdocs/ai/skills/harness-plugin/SKILL.md` - the gen-ui tool registration, prompt sections and plugin contribution catalogue live in this plugin.
- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md` - frontend consumer rules for `src/ui/gen-ui` and the i18n catalogues.
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md` - spec conventions; the runner is paused at base, so runnable proofs are Jest tests under `tests/`.
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md` - the change spans plugin and frontend TypeScript modules.
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md` - documentation comments must match the renamed constants and tool name.
- Reviewer: `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md`.

## Out of scope

| Excluded | Why |
| --- | --- |
| renaming the upstream attribution `@changfenhuang/dsh-genui`, `dsh-go`, `dsh-mnemon`, or the plugin id `genui` | upstream provenance and the stable plugin identifier; the ticket names the tool and the fence |
| GenUI template demo copy `DSH plugin` (`tpl.quiz.demo.q1`, `tpl.quiz.demo.q1exp`, `tpl.diagram.demo.caption` in `en.ts`/`zh.ts`) | it is demo content, not the fence label or tool name; a separate owner request |
| changing the `[genui-validation]` protocol, the section names `genui:fence`/`genui:reference`, or the fence JSON schema | not requested; existing behaviour stays |
| removing the legacy `dsh-ui` fence alias or the deprecated `validate_dsh_ui` alias | owner decision: fence alias forever, tool alias for one release; removal later is a separate task |
| touching `@decaf-ts/for-angular/gen-ui` sources | read-only sibling library; `src/ui/gen-ui` is the only copy here |
| new components, screens or layout | no UI component or layout changes; the existing fence renderer is reused |
| panel-routed `panel: true` fence identity | panel specs publish to `GenuiPanelService` by session only; the shared-identity bug is the inline fence blocks of one text part |
| changing existing persisted single-fence localStorage keys | single-fence parts keep `blockId = part.id`, `specId = ${part.id}:inline`; only multi-fence parts get suffixed identities |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| deprecated tool alias mechanism | a second `ValidateGenuiTool` instance registered in `genuiBundle` under `validate_dsh_ui` with a deprecated description, visible in `tools.list()` and the catalogue for one release | no core `ToolRegistry` alias API for one consumer living one release; removal is one registration line | n |
| legacy names in shipped docs | docs name only `decaf-ui` and `validate_decaf_ui`; `PARITY.md` records the legacy aliases | repository rule: docs describe current architecture only; the alias contract lives in `PARITY.md` and the source constants | n |
| frontend fence constants | duplicated constants in `src/ui/gen-ui/fence.ts` mirroring the plugin's `fence-language.ts` | the renderer has no runtime dependency on the plugin package; the ticket asks one constant per side | n |
| GenUI i18n dictionaries | update the same 20 fence-naming keys in `en.ts` and `zh.ts`, keeping key parity | only the label string changes; the Chinese dictionary is a full translation of the English key set | n |
| template demo copy naming `DSH` | left unchanged | out of the fence/tool rename scope; listed in Out of scope | n |
| multi-fence identity shape | suffix the segment index to `specId` (for example `${context.specId}:<index>`) while leaving a single GenUI fence untouched | keeps every existing persisted single-fence key valid and makes each block/spec unique | n |
| table hover utility | `hover:bg-gray-50 dark:hover:bg-white/5` on the body row cells (`TABLE_CELL_BASE`) | matches existing light/dark Tailwind palette pairs in the GenUI theme | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- `workdocs/ai/artifacts/TICKET-21-12-2026-02-rename-gen-ui-dsh-naming-to-decaf-valida.md` - task ticket; settled the rename scope and the alias requirement (fence alias forever, tool alias one release)
- planner baseline probes (2026-12-21, base `cf7d325`) - see `REPORT.md` `## Baseline gates`
- `workdocs/ai/artifacts/BUG-21-12-2026-07-gen-ui-blocks-of-one-fence-part-share-on.md` - task bug; settled the shared block/spec identity defect and the single-fence key constraint
- `workdocs/ai/artifacts/BUG-21-12-2026-09-gen-ui-table-rows-have-no-hover-backgrou.md` - task bug; settled the missing table row hover background in both palettes
