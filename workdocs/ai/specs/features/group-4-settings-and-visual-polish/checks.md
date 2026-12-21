# Group 4 - Settings pages and global visual polish checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Plan: `workdocs/ai/specs/features/group-4-settings-and-visual-polish/plan.md`

The frontend `*.spec.ts` runner is red at base (`BUG-17-12-2026-05`, `TICKET-20-12-2026-04`) and
`src/frontend` lint crashes on the missing `angular-eslint` (`BUG-20-12-2026-02`), so the proofs
are browser walks with measured values plus one structural diff check. `workspace-settings-branding`
is in review: its files (`plugin-settings.registry.ts`, `settings-menu.component.ts`,
`main.component.*`, `page.service.ts`, `en.json`/`pt.json`) may still change; re-read them before
editing. Real model only for live runs (`custom` provider env loaded into the API process only,
model `pdm`; never the mock, never print the key). Processes stopped by PID; `environment.ts`
restored; no screenshots committed.

11 checks in 2 slices · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Settings workflow fields, Providers section and not-found/error states

**C1** - `/settings/workflow` renders translated labels for all workflow preference fields including the four previously raw keys in `en` and `pt`, with no raw `harness.workflow.preferences.*` text in the DOM (AC 1)
Proof: walk - open `/settings/workflow` in en and pt: read every rendered label text for the preference rows (restrictSubagentModels, checkpointContextPercent, checkpointTriggerTurns, checkpointRepeatTurns and the existing fields) and search the page text for `harness.workflow.preferences`; record the labels and the match count (0)
  **Walked:** `/settings/workflow` en labels: Poteto default, Budget, Restrict subagent models, Checkpoint context percent, Checkpoint trigger turns, Checkpoint repeat turns, Updated at; pt labels: Poteto predefinido, Orçamento, Restringir modelos de subagente, Percentagem de contexto do checkpoint, Turnos de acionamento do checkpoint, Turnos de repetição do checkpoint, Atualizado em; `harness.workflow.preferences` DOM matches 0 in both locales (`evidence/group4-walk.json` c1).

**C2** - The workflow form displays the values from `GET /workflow/settings`: `restrictSubagentModels` and the nested `checkpoint.contextPercent`/`triggerTurns`/`repeatTurns` (AC 2)
Proof: walk - `PUT /workflow/settings` with distinct values (`restrictSubagentModels: true`, `checkpoint: {contextPercent: 42, triggerTurns: 5, repeatTurns: 2}`), reload `/settings/workflow`, read the four control values and compare with the GET snapshot; record both
  **Walked:** `PUT /workflow/settings` 200 `{restrictSubagentModels:true, checkpoint:{contextPercent:42,triggerTurns:5,repeatTurns:2}}`; `GET /workflow/settings` snapshot `{potetoDefault:true, restrictSubagentModels:true, checkpoint:{contextPercent:42,triggerTurns:5,repeatTurns:2}, budget:'walk-budget', updatedAt:1797849944519}`; form read `restrictSubagentModels=true`, `checkpointContextPercent=42`, `checkpointTriggerTurns=5`, `checkpointRepeatTurns=2` (match true).

**C3** - Saving the four fields sends `PUT /workflow/settings` with `restrictSubagentModels` boolean and nested `checkpoint` numbers plus `potetoDefault`/`budget`, and reopening shows the saved values (AC 3)
Proof: walk - change the four fields in `/settings/workflow` and save: read the `PUT /workflow/settings` request body and response, reload and read the four values again; record the body and values
  **Walked:** changed restrictSubagentModels=false, potetoDefault=false, checkpoint 55/7/3, budget `walk-budget`; `PUT /workflow/settings` body `{"potetoDefault":false,"budget":"walk-budget","restrictSubagentModels":false,"checkpoint":{"contextPercent":55,"triggerTurns":7,"repeatTurns":3}}` -> 200 and reload reads restrictSubagentModels=false, checkpoint 55/7/3, potetoDefault=false, budget `walk-budget`.

**C4** - `/settings/providers` renders a Providers settings section with the provider catalogue from `GET /ai/providers` via `HarnessProvidersPage`, and the menu lists Workspace, Branding, Providers before plugin entries with translated labels (AC 4)
Proof: walk - open `/settings`, read the menu item labels/order in en and pt, navigate to `/settings/providers` and read the rendered catalogue rows/provider cards (from `GET /ai/providers`) and the title; record them
  **Walked:** en menu order: Back to main menu, Workspace, Branding, Providers, Browser, Files, Gen UI, Memory, Modlens, Terminal, Workflow; pt: Voltar ao menu principal, Workspace, Marca, Fornecedores, Browser, Files, Gen UI, Memory, Modlens, Terminal, Workflow; `/settings/providers` title Providers (pt Fornecedores), 4 cards from `GET /ai/providers`: provider-deepseek, provider-mock, provider-custom, provider-openai; manager component count 0 (`providerManagement=false`).

**C5** - An unknown `/settings/<x>` shows the translated not-found state (`settings.notFound` + `settings.notFoundHint`) and no loading spinner (AC 5)
Proof: walk - open `/settings/does-not-exist`, read the visible text (`Plugin not found` / `No installed plugin matches this id.` in en and pt equivalents) and the loading spinner count (0); record them
  **Walked:** `/settings/does-not-exist` en: `Plugin not found` / `No installed plugin matches this id.`; pt: `Plugin não encontrado` / `Nenhum plugin instalado corresponde a este id.`; main-loading count 0 in both.

**C6** - A failing settings load shows the translated error state (`settings.loadError`) with a Retry button (`settings.retry`) that re-runs the load; pending load shows the loading spinner (AC 6)
Proof: walk - intercept a settings load (`GET /workflow/settings` or `/settings`) to answer 500 once: read the loading state while pending, then the error text and Retry button; click Retry with the route restored and read the loaded form; record all states
  **Walked:** GET `/workflow/settings` delayed 1.5 s then 500: pending `main-loading` count 1 (`Loading…`); failure main-loading 0, error text `Could not load the installed plugins.` + `[HarnessHttpError][500] Harness REST GET /workflow/settings failed: walk injected failure (HTTP 500)`, Retry button (`settings-retry`); Retry with route restored loads the form (checkpointContextPercent=55, error count 0).

### S2 - Tokenized visual polish and state-bound sidebar aria-label

**C7** - Start Session, Sign In and Update primary solids paint `--dcf-harness-color-primary` fill with `--dcf-harness-color-primary-contrast` text and measured contrast at least 4.5:1 in light and `.dcf-palette-dark` (AC 7)
Proof: walk - measure computed `background-color` and `color` of the Start Session button (home workspaces list), the Sign In submit button (login) and the Update button (`/settings/workspace`) in light and `.dcf-palette-dark`; compute and record the contrast ratios
  **Walked:** light: Start Session bg `oklch(0.24 0 0)` / text `oklch(0.97 0 0)` 15.12:1; Sign In 15.12:1; Update 15.12:1; dark `.dcf-palette-dark`: Start Session bg `oklch(0.9 0.002 250)` / text `oklch(0.21 0.002 250)` 13.17:1; Sign In 13.17:1; Update 13.17:1.

**C8** - Settings switches draw track and knob with `--dcf-harness-*` tokens and knob-to-track contrast at least 3:1 in on and off states in both palettes (AC 8)
Proof: walk - on `/settings/memory` read computed background colors of the switch track and knob for a checked and an unchecked switch in light and `.dcf-palette-dark`; compute and record the four contrast ratios
  **Walked:** light on (workingEnabled): track `oklch(0.24 0 0)` rgb(31,31,31), knob `oklch(0.97 0 0)` rgb(245,245,245) 15.12:1; light off (enabled): track `oklch(0.48 0 0)` rgb(93,93,93), knob rgb(245,245,245) 6.04:1; dark on: track `oklch(0.9 0.002 250)` rgb(221,222,223), knob `oklch(0.21 0.002 250)` rgb(24,24,25) 13.17:1; dark off: track `oklch(0.72 0.002 250)` rgb(164,165,166), knob rgb(24,24,25) 7.19:1.

**C9** - The "Custom skill root" label aligns with sibling switcher labels within 1 px (left inset and text baseline) and matches their colour with contrast at least 4.5:1 in both palettes (AC 9)
Proof: walk - on `/settings/memory` measure `getBoundingClientRect().left/top` and computed `color`/`font-size`/`line-height` of the Custom skill root label and two sibling switcher labels in light and dark; compute deltas and contrast; record them
  **Walked:** light: Custom skill root label left 113/text left 121, color `oklch(0.373 0.034 259.733)`, 14px/20px; enabled and workingEnabled labels left 113/text left 121; label-left, text-left and text-top(relative content) deltas 0 px, same colour, contrast vs body `oklch(0.985 0 0)` 9.87:1. dark: label colour `oklch(0.872 0.01 258.338)`, same 0 px deltas, contrast vs body `oklch(0.21 0.002 250)` 12.05:1.

**C10** - At narrow width with the sidebar closed the header menu toggle reads translated Expand sidebar (pt) with `aria-expanded="false"`; after opening it reads Collapse sidebar (pt) with `aria-expanded="true"` (AC 10)
Proof: walk - at 390 px width on a workspace page read the header menu toggle `aria-label`/`aria-expanded` in en and pt while closed, click it, read them again when open, and close it; record the four labels/states
  **Walked:** 390x844 /home: en closed `Expand sidebar`/`aria-expanded=false`, open `Collapse sidebar`/`true`, closed again `Expand sidebar`/`false`; pt closed `Expandir barra lateral`/`false`, open `Recolher barra lateral`/`true`, closed again `Expandir barra lateral`/`false`.

**C11** - The visual rules use token utilities/`var(--dcf-harness-*)` with dark pairs, add no hex/rgb literal or `style` attribute, and do not edit `@decaf-ts/for-angular` library sources (AC 11)
Proof: `bash -c '! git diff cf7d325230df8f697295a87bbe5ed4c188410364..HEAD -- src/frontend/src/global.scss src/frontend/src/app/components/shell/header src/frontend/src/app/components/main src/frontend/src/app/components/settings-menu src/frontend/src/app/pages/settings | grep -E "^\+.*(#[0-9a-fA-F]{3,8}|rgb\\(|rgba\\(|style=)" ; ! git diff --name-only cf7d325230df8f697295a87bbe5ed4c188410364..HEAD | grep -q -e "node_modules/@decaf-ts/for-angular" -e "angular-lib"'`
  **Walked:** ran the C11 command at HEAD `679a3d1` -> exit 0: no added hex/rgb/rgba/style= line in the audited diffs and no `node_modules/@decaf-ts/for-angular` or `angular-lib` file changed from base `cf7d325`.

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| workflow fields (4) | `restrictSubagentModels` C1, C2, C3 · `checkpointContextPercent` C1, C2, C3 · `checkpointTriggerTurns` C1, C2, C3 · `checkpointRepeatTurns` C1, C2, C3 | - |
| settings sections (3) | workflow C1, C2, C3 · providers C4 · unknown C5, C6 | - |
| settings states (3) | loading C6 · not found C5 · error with Retry C6 | - |
| primary buttons (3) | Start Session C7 · Sign In C7 · Update C7 | - |
| switch states (4) | light on C8 · light off C8 · dark on C8 · dark off C8 | - |
| header toggle states (4) | en closed C10 · en open C10 · pt closed C10 · pt open C10 | - |
| translated keys (4) | en workflow labels C1 · pt workflow labels C1 · providers menu label C4 · not-found and error keys C5, C6 | - |
| visual token rules (2) | no hex/rgb literal C11 · no library source edit C11 | - |

## Swept

- validation: C5, C6
- failure modes: C5, C6
- idempotency: C2, C3, C5
- authorization: existing - existing settings routes keep the host guard and auth rules; no access change
- concurrency: C6
- data lifecycle: C2, C3, C8
- dependency failure: C6
- state transitions: C5, C6, C10
- observability: C6

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none yet
- **Abandoned:** none
- **Walked:** C1-C11 recorded in `checks.md`; C1-C10 evidence in `evidence/group4-walk.json` (en/pt, light/dark), C11 diff audit exit 0 at `679a3d1`.
