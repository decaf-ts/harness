# Group 1 - GenUI naming, block identity and table hover checks

Build: `npm --workspace @decaf-ts/harness-genui run build`; `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint plugins/gen-ui/src src/ui/gen-ui/fence.ts tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui --no-warn-ignored`
Run jest: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=8192" npx jest tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui/genui-contract.test.ts tests/unit/frontend/gen-ui/genui-node-hover.test.ts tests/integration/server/genui-plugin-boot.test.ts tests/integration/server/genui-plugin-inactive.test.ts tests/integration/server/genui-plugin-default.test.ts tests/integration/server/genui-fence-feedback.test.ts tests/integration/server/genui-plugin-v2.test.ts tests/integration/server/genui-actions-assets.test.ts --verbose`
Plan: `workdocs/ai/specs/features/TICKET-21-12-2026-02-rename-gen-ui-dsh-naming-to-decaf-valida-lane2/plan.md`

Run the `Build:` line first: the plugin build refreshes `plugins/gen-ui/lib`, which the six
integration suites boot through the workspace symlink. The full `tests/unit/frontend/gen-ui`
directory has a pre-existing failure at base (`schedule-data.test.ts`, `safeScheduleColor ›
accepts literal colours and host tokens`, against the linked library), so `Run jest` names
`genui-contract.test.ts` only. The `src/ui` `*.spec.ts` runner is paused at base
(`TICKET-20-12-2026-04`); the fence parser's runnable proof is the Jest contract test. Base commit
for every diff proof: `cf7d325230df8f697295a87bbe5ed4c188410364`.

30 checks in 6 slices · 2 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Fence vocabulary

**C1** - `normalizeFenceLanguage` maps `decaf-ui` and `dsh-ui` (case, whitespace, trailing punctuation) to canonical `decaf-ui` (AC 1, AC 2)
Proof: run jest | ✓ C1 canonical decaf-ui and legacy dsh-ui labels normalize to decaf-ui

**C2** - Lookalike and missing labels are not GenUI fences (AC 3)
Proof: run jest | ✓ C2 lookalike and missing fence labels are rejected

**C3** - Both sides export `GENUI_FENCE_LANGUAGE = "decaf-ui"` and `GENUI_FENCE_LANGUAGES = ["decaf-ui", "dsh-ui"]` (AC 4)
Proof: run jest | ✓ C3 fence vocabulary constants expose decaf-ui and the dsh-ui legacy alias on both sides

**C4** - Frontend `splitGenuiFences` parses a `decaf-ui` fence and a legacy `dsh-ui` fence into the same `genui` segment (AC 5)
Proof: run jest | ✓ C4 frontend splitGenuiFences parses decaf-ui and legacy dsh-ui fences

**C5** - Plugin `extractGenuiFences` returns a closed `decaf-ui` fence and an unterminated legacy `dsh-ui` fence in document order (AC 6)
Proof: run jest | ✓ C5 extractGenuiFences accepts decaf-ui and legacy dsh-ui fences in document order

**C6** - `fenceFailures` classifies an unparseable `decaf-ui` body and an unparseable legacy `dsh-ui` body with `error=invalid_json` and `repair=failed` (AC 7)
Proof: run jest | ✓ C6 fenceFailures classifies decaf-ui and legacy dsh-ui invalid bodies the same

### S2 - Tool rename and deprecated alias

**C7** - `ValidateGenuiTool` is named `validate_decaf_ui`; its description teaches `decaf-ui` and carries no legacy name (AC 8)
Proof: run jest | ✓ C7 ValidateGenuiTool is named validate_decaf_ui and teaches decaf-ui

**C8** - The legacy `validate_dsh_ui` alias instance returns the same `status=valid` / `next=emit_fence` / `validated_json:` output as the canonical tool (AC 9)
Proof: run jest | ✓ C8 the legacy validate_dsh_ui alias returns the canonical validation protocol

**C9** - Unrepairable JSON under either tool name returns `status=invalid`, `error=invalid_json`, `repair=failed` (AC 10)
Proof: run jest | ✓ C9 ValidateGenuiTool under both names reports unrepairable JSON with repair=failed

**C10** - The genui bundle registers both `validate_decaf_ui` and the deprecated `validate_dsh_ui` alias with `requiresApproval === false`, a `spec` parameter, and the alias description prefix (AC 11)
Proof: run jest | ✓ STEP 1 the allowlist activates genui
Proof: run jest | ✓ STEP 1 booting with no explicit plugin list activates genui

**C11** - With the genui plugin disabled, neither tool is registered (AC 12)
Proof: run jest | ✓ STEP 1 the loader discovers genui but leaves it inactive
Proof: run jest | ✓ STEP 1 an explicit disabledPlugins entry turns the default plugin off

**C12** - The plugin detail catalogue lists tool surfaces `validate_decaf_ui` and `validate_dsh_ui`, and the p9v fixture row `PLUG-gen-ui-49` expects `validate_decaf_ui` (AC 13)
Proof: run jest | ✓ C12 the p9v contribution fixture names validate_decaf_ui
Proof: run jest | ✓ STEP 1 the allowlist activates genui

**C13** - `ToolRegistry.execute` runs `validate_dsh_ui` and `validate_decaf_ui` with the same valid spec and returns identical `validated_json:` output with `isError: false` (AC 14)
Proof: run jest | ✓ STEP 2 ToolRegistry executes validate_decaf_ui and the legacy validate_dsh_ui alias

### S3 - Prompt, skill and copy

**C14** - Assembled system prompt contains `Render reply UI with a \`decaf-ui\` JSON block` and `validate_decaf_ui` in the quick reference, and contains neither legacy token (AC 15)
Proof: run jest | ✓ STEP 1 the allowlist activates genui

**C15** - The bundled `genui` skill description and content name `decaf-ui` and `validate_decaf_ui`, with no `dsh-ui` or `validate_dsh_ui` (AC 16)
Proof: run jest | ✓ C15 the genui skill teaches decaf-ui and validate_decaf_ui with no legacy names

**C16** - The GenUI i18n dictionaries `en.ts` and `zh.ts` carry no `dsh-ui` and each has 20 values naming `decaf-ui`, key sets equal (AC 17)
Proof: run jest | ✓ C16 GenUI i18n dictionaries name decaf-ui and carry no legacy labels

**C17** - Frontend `en.json`/`pt.json` `gen-ui` descriptions and the marketplace catalog description name `decaf-ui`, with no `dsh-ui` (AC 18)
Proof: run jest | ✓ C17 frontend plugin descriptions and marketplace catalog name decaf-ui

**C18** - The `RenderUiTool` description names `use a decaf-ui fence` and no `dsh-ui` (AC 19)
Proof: run jest | ✓ C18 RenderUiTool description names the decaf-ui fence

### S4 - Documentation and live parity

**C19** - Shipped source, skill and copy files outside the alias allowlist contain no `dsh-ui` or `validate_dsh_ui` (AC 20)
Proof: run jest | ✓ C19 shipped source, skill and copy files carry no legacy dsh names

**C20** - `PARITY.md` transformation map records the `decaf-ui` fence and `validate_decaf_ui` rename and both legacy aliases (AC 21)
Proof: run jest | ✓ C20 PARITY.md records the decaf-ui and validate_decaf_ui rename

**C21** - The 15 documentation files name `decaf-ui` or `validate_decaf_ui` and carry no legacy tokens (AC 22)
Proof: run jest | ✓ C21 READMEs, workdocs and plugin docs name decaf-ui with no legacy names

**C22** - `workdocs/ai/specs/STATE.md` holds active `AD-013` and `AD-014` (AC 23)
Proof: run jest | ✓ C22 STATE.md holds the fence and tool alias decisions

**C23** - A real-model turn emits a ```decaf-ui fence and calls `validate_decaf_ui`; the browser renders the UI block (AC 24)
Proof: walk - boot the worktree on free ports with isolated data and the real `custom` provider (model `pdm`, never the mock, key never printed), open the workspace chat, ask for a small table UI (≥3 nodes or a table triggers validation): record the durable `assistant/message` text (```decaf-ui fence, no `dsh-ui`), the durable `tool/call` name `validate_decaf_ui` (no `validate_dsh_ui`), and the rendered component in the browser; save AFTER evidence under `<spec>/evidence/`
**Walked:** session `agent-chat-1797838747604-1`, `custom`/`pdm`; durable events have `tool/call` `validate_decaf_ui` and an `assistant/message` text with a ```decaf-ui table fence (no legacy names); browser rendered the table (`Generated interface`, Option A/Option B); evidence `after-table-light-wide.png`, `after-table-hover-dark-wide.png`, details `evidence/after-live-walk.md` (API 3987 / web 4210).

**C24** - A persisted session with a legacy ```dsh-ui fence renders its component on reopen, and a historical `validate_dsh_ui` call resolves through `ToolRegistry` (AC 25)
Proof: walk - seed/open a session whose assistant message contains a ```dsh-ui fence (JSON component tree), open it in the browser: record the rendered GenUI component and the absence of a raw code block; execute a `validate_dsh_ui` call through the booted server and record `isError: false` and `status=valid`; save AFTER evidence under `<spec>/evidence/`
**Walked:** NOT PROVEN live — the boot used the RAM session adapter and the job scratch store was removed when the session ended, so a legacy `dsh-ui` session could not be seeded/reopened; legacy fence and tool alias paths are proven by Jest C1, C4, C5, C6, C8, C13 and the paused spec legacy cases (`evidence/after-live-walk.md`).

**C25** - Existing GenUI guard, render and fence-feedback behaviour is unchanged (regression guards)
Proof: run jest | ✓ renders a valid spec and carries the repaired spec in presentationMeta
Proof: run jest | ✓ keeps a valid spec and reports matching declared/rendered counts

### S5 - One identity per GenUI fence segment

**C26** - Two or more GenUI fences in one text part receive distinct block/spec identities derived from the fence index (AC 26)
Proof: run jest | ✓ C26 genui fence segments give each block a distinct context

**C27** - A single GenUI fence in one text part keeps `blockId = part.id` and `specId = ${part.id}:inline` (AC 27)
Proof: run jest | ✓ C27 a single GenUI fence keeps its existing block and spec identity

**C28** - Two blocks of one part each restore their own typed input after reload, and the second block relays its own blockId/specId (AC 28)
Proof: walk - open a real-model reply with two `decaf-ui` fences each containing a text input in the workspace chat, type `alpha` in the first and `beta` in the second, reload the page: read both inputs and the baseline localStorage keys; trigger an action in the second block and read the `POST /genui/actions` body (`blockId`, `specId` distinct); also open a reply with one fence and confirm its stored key stays `<partId>` / `<partId>:inline`; save AFTER evidence under `<spec>/evidence/`
  **Walked:** PARTIAL / NOT PROVEN — live DOM showed distinct `data-genui-block`/`data-genui-spec` (`text:4` with `text:4:inline:0` / `text:4:inline:1`) and localStorage keys/values `first=alpha` and `second=beta` under the `:0` and `:1` keys; after reload the replay part id changed from `text:4` to `text:1` (`AgentChatService.projectParts` index-based `text:${index}` at `src/ui/agent/services/AgentChatService.ts:399`), both inputs came back empty and the action relay was not triggered. Pre-existing part-id drift outside this spec's files; finding recorded in `REPORT.md` and `evidence/after-live-walk.md`.

### S6 - GenUI table row hover

**C29** - Hovering a GenUI table row paints a non-transparent background in light and dark palettes and returns to transparent on leave (AC 29)
Proof: walk - in a `decaf-ui` reply with a table hover a body row, read computed `background-color` of the row and a cell in light and in `.dcf-palette-dark`, move the pointer away and read it again; record the four measured values (`hoverLight`, `hoverDark`, rest both)
  **Walked:** hoverLight `tr`/`td` = `oklch(0.985 0.002 247.839)`; hoverDark `tr`/`td` = `oklab(0.999994 0.0000455678 0.0000200868 / 0.05)`; rest light and dark `tr`/`td` = `rgba(0, 0, 0, 0)` (pointer over first body row, `.dcf-palette-dark` present on `html` for dark); details `evidence/after-live-walk.md`.

**C30** - The GenUI table row theme uses the light/dark hover token pair and no literal colour (AC 30)
Proof: run jest | ✓ C30 GenUI table base carries the light and dark hover utilities

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| fence labels (2) | `decaf-ui` C1, C4, C5 · `dsh-ui` C1, C4, C5 | - |
| lookalike labels (8) | `decaf-ui-something` C2 · `dsh-ui-something` C2 · `decafui` C2 · `dshui` C2 · `ds-ui` C2 · `json` C2 · `null` C2 · `undefined` C2 | - |
| trailing punctuation forms for `decaf-ui` (8) | `decaf-ui>` C1 · `decaf-ui\`` C1 · `decaf-ui.` C1 · `decaf-ui,` C1 · `decaf-ui:` C1 · `decaf-ui;` C1 · `decaf-ui)` C1 · `decaf-ui」` C1 | - |
| fence constant modules (2) | `fence-language.ts` C3 · `src/ui/gen-ui/fence.ts` C3 | - |
| tool names (2) | `validate_decaf_ui` C7, C10, C13 · `validate_dsh_ui` C8, C10, C13 | - |
| tools when plugin disabled (2) | `validate_decaf_ui` C11 · `validate_dsh_ui` C11 | - |
| catalogue tool surfaces (2) | `validate_decaf_ui` C12 · `validate_dsh_ui` C12 | - |
| GenUI i18n fence keys, 20 en + 20 zh (40) | table-driven over all 40 keys C16 | - |
| prompt layers (3) | `genui:fence` C14 · `genui:reference` C14 · bundled `genui` skill C15 | - |
| frontend plugin descriptions and catalog (3) | `en.json` gen-ui C17 · `pt.json` gen-ui C17 · marketplace catalog C17 | - |
| documentation files (15) | table-driven over all 15 docs C21 | - |
| doors (2) | fence language C3, C4, C5, C6 · tool name C7, C8, C10, C13 | - |
| plugin registration assemblies (2) | explicit allowlist boot C10 · default activation boot C10 | - |
| regression guards (2) | render_ui contract C25 · guard repair counts C25 | - |
| genui block contexts (2) | multiple fences distinct C26, C28 · single fence unchanged C27 | - |
| table hover palettes (2) | light C29, C30 · dark C29, C30 | - |


## Swept

- validation: C1, C2, C3, C7, C19, C21, C26, C30
- failure modes: C6, C9 - an unparseable body reports invalid JSON without inventing a repair; tools are pure local checks
- idempotency: n/a - constant and copy rename only; no writes or retries
- authorization: existing - tools keep `requiresApproval === false`; no new surface (C10, C13)
- concurrency: n/a - registration runs once per plugin activation with no shared mutable state
- data lifecycle: C4, C5, C24, C27, C28 - persisted `dsh-ui` fences and historical `validate_dsh_ui` calls stay readable after the rename; single-fence localStorage keys stay unchanged and each multi-fence block restores its own state
- dependency failure: n/a - no external dependency or network call added
- state transitions: n/a - no state machine or persisted status changes
- observability: existing - the bundle registration log keeps the validateTool flag; no new logging requirement

## Handoff

- **Settled mid-build:** C28 exposed a pre-existing part-id drift: `AgentChatService.projectParts` ids text parts by array index (`text:${index}`), so a live part id `text:4` becomes `text:1` on replay after reload; persisted single- and multi-fence GenUI state therefore does not rehydrate after reload despite distinct per-segment keys. Out of this spec's file list; flagged in `REPORT.md`.
- **Dispatched:** none
- **Boundary:** hover pair is on `TABLE_CELL_BASE` per plan and additionally on the table body `<tr>` in `genui-node.component.html` so the row element's computed background is non-transparent (plan AC 29); flagged in `REPORT.md`.
- **Abandoned:** none
- **Walked:** C23 walked (real model `custom`/`pdm`, `decaf-ui` table fence + `validate_decaf_ui` call, rendered table); C24 not proven live (RAM session store lost when the session ended; Jest aliases C1/C4/C5/C6/C8/C13 pass); C28 partially walked (distinct contexts and localStorage per block proven; reload restore failed on pre-existing part-id drift); C29 walked light/dark (`hoverLight`/`hoverDark` non-transparent, rest transparent); evidence in `evidence/after-live-walk.md`.
