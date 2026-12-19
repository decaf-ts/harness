# Harness chat pixel parity

**Approved**: 2026-12-19 - user: "começar a refazer o componente do chat ... quero em paridade de pixel. se precisar consultar o css, vai a [...] para css, se precisar criar tokens, tem que usar nosso prefixo --dcf-harness-, nunca cite [...] nos comentarios ou em nada aqui. como voce vai alterar a caixa do chat, o botão de anexar o arquivo, ta jogando o resultado fora do chat, deve ficar dentro." (team mode: plan review waived; verification is the team reviewer's; `[...]` marks the reference app's path and name, omitted by the owner's own rule)

> Hard rule for every file this spec produces: the reference app is never named and its path is never
> written in any file, comment, token, commit or report of this repository. Say "the reference app".
> Its location is given to the implementer outside the repository (dispatch prompt, git-ignored).

## Problem

The workspace chat composer (`HarnessWorkspaceChatComponent`, route `/workspace/:workspaceId`) does
not look like the composer the owner validated in six prints of the reference app: a 16 px-radius
bordered card with 40 px square buttons, two icon-only selector buttons, a three-mode approval menu,
no context readout, no microphone, and the picked file rendered ABOVE the card instead of inside it
(live: preview y 485..551, card y 559..752 at 1280x800, `form.contains(preview) === false`). Every
user of the workspace chat pays for it: the attached file reads as detached from the message, the
model and effort in use are hidden behind two glyphs, and nothing says how full the context is.

When this ships, the composer card, its toolbar, the attachment pill, the model dropdown (search,
provider tray, model list, Effort, Fast mode, Auto-compact), the permission dropdown and the context
tooltip match the prints in the dark palette, follow the reference CSS in the light palette, and the
attached file sits inside the card above the text.

Evidence: the six owner prints (git-ignored, never committed) at
`workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png`,
`02-model-dropdown.png`, `03-context-tooltip.png`, `04-attachment-inside.png`,
`05-permission-dropdown.png`, `06-model-dropdown-fast-mode.png`; the BEFORE screenshots in
`workdocs/ai/reports/harness-chat-pixel-parity-shots/evidence/before-*.png`; the per-piece survey
with `file:line` in `evidence/SURVEY.md`; the three shapes in `evidence/PROPOSALS.md`.

## Shape

It reuses the shared `src/ui/agent` chat components (composer, attachment preview and input, model
selector), the workspace approval selector, the library `ngx-decaf-dropdown`, `[ngx-decaf-tooltip]`,
`ngx-decaf-icon`/`ngx-decaf-image`, the existing `--dcf-harness-*` tokens and the pure
`projectSessionEvents` fold of `@decaf-ts/harness/shared` instead of new primitives. The rules that
change an outcome (which rows the model dropdown shows, the fast-mode carry-over, the context
fraction and its colour threshold, the permission modes) run in `WorkspaceService` and in the
component classes, the layer the Angular unit specs of `src/ui/**` reach (tests are written in the
later regression round, not now).

Decision P2 (`REPORT.md` `## Decision`): the shared components adopt the library theme-input
contract (`theme = input<Partial<IXTheme>>()` + `resolvedTheme = computed(() => mergeTheme(xTheme, this.theme()))`)
and gain opt-in slots/inputs whose defaults render today's output (one owner-decided exception: the
composer card's default background becomes `none`, AC 43), so `agent-chat` and `agent-composer-shell`
keep every other slot; the workspace chat passes the pixel-parity theme overrides
from its own `theme.ts`.

1. user picks a file with `+` -> `DcfChatAttachmentInputComponent` (exists) emits `filesSelected` -> `HarnessWorkspaceChatComponent` (exists) stages it and projects `ngx-decaf-chat-attachment-preview` into the new `[chatComposerTop]` slot of `DcfChatComposerComponent` (exists), rendered inside the `<form>` card before the textarea
2. `WorkspaceService` (exists) loads `/ai/providers` (`LlmProviderDescriptor`, door 1) into `AgentChatModel[]` with `supportsFast`; `DcfChatModelSelectorComponent` (exists) renders trigger and dropdown from it
3. `WorkspaceService` (exists) reads `history(sessionId)` (`GET /sessions/:id/events`, exists) and folds it with `projectSessionEvents` (exists, `src/shared/session/projections.ts:531`) into a context reading; `DcfChatContextMeterComponent` (new) draws the ring and tooltip
4. `HarnessWorkspaceApprovalSelectorComponent` (exists) writes `WorkspaceService.approvalMode` (door 2); `HarnessWorkspaceInspectorComponent` (exists) reads it
5. the Auto-compact segment writes the session setting `autoCompact` through `POST /sessions/:id/settings` (exists, `sessions.controller.ts:141`) via a new `HARNESS_WORKSPACE_API` method (door 3)
6. `DcfChatMicButtonComponent` (new) renders disabled and emits nothing while disabled
7. out: Send -> `WorkspaceService.sendMessage` (exists) posts the message with `modelSelection` (`fastMode: true` only when on and supported) through the chat transport (exists)
8. `SessionsApiService.setSettings` (exists) validates `settings.autoCompact`; `CompactionService` (exists) reads the session's `autoCompact` and derives its threshold from it (door 6)
9. a custom provider connection's `/models` listing -> `ProvidersService` (exists, providers plugin) records the models whose entry advertises a fast service tier as `fastModels` on the stored provider row (door 7) -> `LlmSelector.providers()` (exists) returns them in the descriptor

```mermaid
flowchart LR
    U[user] -->|1. picks a file| AI[DcfChatAttachmentInputComponent exists]
    AI -->|1. filesSelected| WC[HarnessWorkspaceChatComponent exists]
    WC -->|1. chatComposerTop slot| CC[DcfChatComposerComponent exists]
    API[GET /ai/providers exists, door 1] -->|2. descriptors| WS[WorkspaceService exists]
    WS -->|2. models| MS[DcfChatModelSelectorComponent exists]
    EV[GET /sessions/:id/events exists] -->|3. events| WS
    WS -->|3. projectSessionEvents| CM[DcfChatContextMeterComponent new]
    AP[HarnessWorkspaceApprovalSelectorComponent exists] -->|4. approvalMode door 2| WS
    WS -->|4. approvalMode| IN[HarnessWorkspaceInspectorComponent exists]
    MS -->|5. autoCompact door 3| ST[POST /sessions/:id/settings exists]
    MIC[DcfChatMicButtonComponent new] -.->|6. disabled| WC
    CC -->|7. send| WS
    WS -->|7. modelSelection| TR[chat transport exists]
    ST -->|8. autoCompact| SA[SessionsApiService exists]
    SA -->|8. session settings| CS[CompactionService exists]
    PS[ProvidersService exists] -->|9. fastModels door 7| LS[LlmSelector exists]
    LS -->|9. descriptors| API
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `WorkspaceApprovalMode` meant `'ask' \| 'edits' \| 'full'`, now `'agent' \| 'edits' \| 'auto' \| 'full'` - read by the approval selector, `harness-workspace-inspector.component.ts:87,134` and exported at `src/ui/harness/public-api.ts:313` |
| domain | `LlmProviderDescriptor` gains optional `fastModels?: string[]`; `AgentChatModel` gains optional `supportsFast?: boolean`; `AgentChatModelSelection` gains optional `fastMode?: boolean` |
| stored data | nothing to migrate: `approvalMode` is page state only (`workspace.service.ts:179`); `autoCompact` is a new optional key in the existing session `settings` record |
| domain | `Session.settings.autoCompact` (`'auto' \| '200k' \| '1m'`) now changes when `CompactionService` compacts that session - read by `CompactionService.decisionFor` (`src/core/session/CompactionService.ts:517-545`) |
| domain | the composer `<form>` gets a `background` input, default `'none'` (transparent): `agent-chat` and `agent-composer-shell` lose their white card fill unless they pass a background (owner decision) |
| readers | the approval selector and the workspace inspector show the new mode labels; the chat transport body carries `fastMode` when on; `agent-chat` reads the same shared components and must render unchanged |

```mermaid
erDiagram
    LlmProviderDescriptor ||--o{ AgentChatModel : "lists"
    Session ||--o| SessionSettings : "has"
    Session ||--o{ SessionEvent : "logs"
```

New: `LlmProviderDescriptor.fastModels`, `SessionSettings.autoCompact` (an optional key, no schema),
`ProviderSettings.fastModels` (optional column of the providers plugin row), model favourites in
`localStorage` key `dcf-harness.chat.model-favorites`. One-way constraints: the `autoCompact` values
(door 6) and the stored `fastModels` column (door 7).

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Typed : user types
    Empty --> Attached : user picks a file
    Typed --> Attached : user picks a file
    Attached --> Typed : user removes the last pill
    Typed --> Running : Send
    Attached --> Running : Send
    Running --> Empty : turn ends
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /sessions/:id/settings` (exists, now called by the client) | `settings`: the session's current settings merged with `autoCompact` (one of auto, 200k, 1m) | the updated session | `200` ok, `400` invalid `autoCompact`, `404` unknown session | the workspace page client; same auth as every other session route |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. provider catalogue field for fast tier | `LlmProviderDescriptor.fastModels?: string[]` in `src/shared/llm/decorators.ts`; a model id listed there has a faster tier | a per-model object array (`models: {id, supportsFast}[]`) - breaks every `@llmProvider` plugin that declares `models: string[]` |
| 2. approval-mode ids | `export type WorkspaceApprovalMode = 'agent' \| 'edits' \| 'auto' \| 'full'`, display order `['agent','edits','auto','full']`, default stays `'edits'` | keeping `'ask'` with a new label - its meaning ("ask before acting") is not "follow the agent's own settings" |
| 3. client method for session settings | `HarnessWorkspaceApi.setSessionSettings(sessionId: string, settings: Record<string, unknown>): Promise<void>` posting to `POST /sessions/:id/settings` | a page-local signal only - the choice would be lost on reload |
| 4. theme-input contract on the shared agent components | `readonly theme = input<Partial<I<X>Theme>>()` + `protected readonly resolvedTheme = computed(() => mergeTheme(<x>Theme, this.theme()))`; templates read `resolvedTheme().<slot>` | descendant-selector overrides from the workspace chat (P1) - tied to another component's internal markup |
| 5. harness icon assets folder | `src/ui/harness/assets/icons/` (copied icon files only, the only images this task may commit), served at `assets/harness/icons/` through one `angular.json` asset entry | the for-angular Tabler sprite only - its glyphs differ from the prints |

| 6. per-session auto-compact setting | `settings.autoCompact: 'auto' \| '200k' \| '1m'` (absent = `'auto'`); `'200k'` -> threshold `min(200_000, contextWindow)`, `'1m'` -> `min(1_000_000, contextWindow)`, `'auto'` -> today's rule (`config.thresholdTokens ?? floor(thresholdOccupancy x contextWindow)`) | a global config switch - the owner wants it per session |
| 7. stored fast-tier models of a custom provider | optional `fastModels: string[]` on the providers plugin row (`plugins/providers/src/models/provider.model.ts`), filled from the connection's `/models` listing, copied to `LlmProviderDescriptor.fastModels` | detecting by vendor name ("only OpenAI") - the reference and the providers it was ported from read the catalogue entry, never the vendor |

- Nothing else in this change is hard to reverse

## Criteria

All measured values come from the prints at 1x (the empty card is 768 px wide) and from the
reference CSS; dark values are the prints, light values the reference CSS. Window widths: 1920x1080
(card reaches its 768 px cap), 1280x800 (chat region about 590 px), 390x800.

### S1: the composer card holds the attachment (P1)

The card matches the print and the picked file sits inside it, above the text.

**Acceptance Criteria**

1. WHEN a user opens `/workspace/:workspaceId` in the dark palette THEN the system SHALL show the composer card in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png`: fill `--dcf-harness-color-bg-secondary` (`oklch(0.25 0.002 250)`, set through the composer's `background` input, AC 43), no border, radius `--dcf-harness-radius-chat-composer` (20 px), 12 px padding, 6 px row gap, editor text 16 px, toolbar row 28 px high, empty height 130 px
2. The composer card SHALL be `min(768px, chat region width - 32px)` wide and centred under the transcript column
3. WHEN a user picks one or more files with `+` THEN the system SHALL render one pill per file inside the card's `<form>`, as its first row above the textarea, as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/04-attachment-inside.png`: pill 26 px high, radius 8 px, fill `--dcf-harness-interactive-hover` over the card, 24x24 thumbnail (radius 6 px; image preview, else a file glyph), name 12 px muted truncated at 120 px, and a 12 px `x`
4. WHEN a user activates a pill's `x` THEN the system SHALL remove that file from the staged list and the pill row SHALL disappear when the list is empty, returning the card to 130 px
5. WHERE the palette is light the composer card SHALL use `--dcf-harness-color-bg-elevated` with a 1 px hairline of the foreground at 8% and the reference's two soft drop shadows (token `--dcf-harness-shadow-chat-composer`)
6. IF the attachment preview is rendered THEN it SHALL be a DOM descendant of the composer `<form>` and come before the textarea in tab order

43. The composer SHALL take a `background` input typed `ChatComposerBackground = ElementColor | 'none'` (`ElementColor` from `@decaf-ts/for-angular`, the union the library card's `color` input uses, `for-angular/src/lib/components/card/card.component.ts:328`, `theme.ts:34-49`), default `'none'` = transparent, each value mapped to a class string in the composer `theme.ts` `background` record; the workspace chat SHALL pass `'default'` with a `theme` override of `background.default` that carries the harness fill of AC 1 and AC 5
44. The area behind the card (the workspace chat root and its composer wrapper) SHALL have no background of its own (transparent), so the page's main block shows through, in both palettes
45. The composer SHALL take a `placeholder` input whose default value is the i18n key `component.agent.composer.promptPlaceholder`; the workspace chat SHALL pass `harness.workspace.composer.placeholder`; WHEN the user switches the application language in Settings THEN the placeholder SHALL show the new language's text without a reload
   - en -> "Type your prompt here..."; pt -> the pt catalog text; an input value that is not a key -> rendered as given

### S2: the toolbar (P1)

**Acceptance Criteria**

7. The toolbar SHALL show, left to right, `+`, the context ring, the model trigger, then on the right the permission trigger, the microphone and Send, as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png`
8. The `+` button SHALL be a 28x28 ghost circle with a 14 px plus glyph in the muted colour, the hover pill fill `--dcf-harness-interactive-hover`, a translated `aria-label` and a tooltip; the paste hint paragraph SHALL not render in the workspace chat
9. WHEN a session with at least one assistant turn is open THEN the context ring SHALL draw a 20 px ring (r 9, stroke 3) in a 28x28 focusable box whose arc length is `occupancy x 100%` of the circle (minimum visible arc 8% when occupancy > 0) over a track at 22% opacity, with `role="progressbar"`, `aria-valuenow` = rounded percent and `aria-valuetext` = "<used> / <window> tokens (<n>%)"
   - occupancy 0.093 -> arc 9.3%, text "24.1K / 258.4K tokens (9%)"; occupancy 0.001 -> arc 8%; occupancy 0 -> track only
10. WHILE occupancy is below 0.7 the arc SHALL use `--dcf-harness-color-brand-logo`; WHILE it is from 0.7 to below 0.9 the warning colour; WHILE it is 0.9 or more the danger colour
11. WHEN a user hovers or focuses the context ring THEN the system SHALL show the tooltip in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/03-context-tooltip.png`: line 1 "Context window" (medium), line 2 "<used> / <window> tokens (<n>%)" with K/M compact numbers and tabular figures
12. IF no session is open or no context reading exists THEN the context ring SHALL not render
13. WHEN a turn ends THEN the system SHALL refresh the context reading from `GET /sessions/:id/events`
14. The model trigger SHALL show the provider mark (16 px), the model name in the foreground colour and the effort label in the muted colour, 13 px, in a 28 px-high ghost pill, as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png`; the trigger's accessible name SHALL include model and effort
15. WHILE a response is running the `+`, model and permission triggers SHALL be disabled and Send SHALL become Stop

### S3: the model dropdown (P1)

**Acceptance Criteria**

16. WHEN a user activates the model trigger THEN the system SHALL open one panel as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/02-model-dropdown.png`: 256 px wide, popover surface, radius 10 px, overlay hairline, `--dcf-harness-shadow-popover`; a search field (placeholder "Search agents and models") focused on open; a provider tray; the model list of the active provider (32 px rows, 13 px, the provider's default model tagged "Default"); a divider; the Effort row; the Fast mode row when the rule of AC 20 holds; the Auto-compact row
17. WHEN a user types in the search field THEN the list SHALL show only models whose name or provider contains the text, case-insensitive, across all providers; IF nothing matches THEN it SHALL show the existing no-match message
18. WHEN a user activates a provider mark in the tray THEN the list SHALL show that provider's models and the mark SHALL sit on the 28x28 active square; the tray SHALL list one mark per provider in catalogue order
19. WHEN a user picks a model row THEN the system SHALL select it, close the panel, reset the effort to the model's default and show the new model in the trigger
20. Fast mode rule: the Fast mode row SHALL show IF AND ONLY IF the selected model (else the provider's default model, else the first model) has `supportsFast === true`, which is true exactly when its id is listed in its provider's `LlmProviderDescriptor.fastModels` (filled by AC 53-55)
   - selected model id listed in `fastModels` -> row shown, toggle off by default; not listed -> row hidden; provider without `fastModels` -> row hidden; nothing selected and the default model listed -> row shown
21. WHEN a user toggles Fast mode THEN `WorkspaceService.fastMode` SHALL flip, the switch SHALL show the new state, and the next send SHALL carry `fastMode: true` in `modelSelection` only while it is on; off sends no `fastMode` key
22. WHEN a user picks another model THEN Fast mode SHALL stay on only if the new model also has `supportsFast`; otherwise it SHALL reset to off
23. WHEN a user activates the Effort row THEN the system SHALL show the model's effort choices with the current one checked, and picking one SHALL set it and show it as the row value and in the trigger; IF the model has no efforts THEN the Effort row SHALL show "Default" and be disabled
24. WHEN a user picks Auto, 200k or 1M in the Auto-compact row THEN the segment SHALL take the active fill and the client SHALL post `{ settings: { autoCompact: 'auto' | '200k' | '1m' } }` to `POST /sessions/:id/settings`; WHEN the session is reopened THEN the row SHALL show the stored value (default `auto`)
25. IF the Auto-compact post fails THEN the segment SHALL return to the previous value and the chat error line SHALL show the translated failure message
26. WHEN a user presses Escape in the panel THEN it SHALL close and focus SHALL return to the model trigger; ArrowUp/ArrowDown SHALL move through rows

46. The provider tray and the model trigger SHALL show, per provider: `deepseek` -> the copied DeepSeek mark; `mock` -> no mark (the trigger shows the name only, the tray keeps an empty 28x28 slot with the provider label as tooltip); `custom` and any other provider -> the mark of AC 47
47. WHEN a provider descriptor carries a `baseUrl` THEN its mark SHALL be chosen by the base URL's host (exact host or a subdomain of it): `api.openai.com`, `chatgpt.com` -> OpenAI/Codex mark; `api.anthropic.com`, `claude.ai` -> Claude mark; `api.githubcopilot.com` -> Copilot mark; `api.x.ai` -> Grok mark; `generativelanguage.googleapis.com` -> Gemini mark; `api.deepseek.com` -> DeepSeek mark
   - host api.openai.com (path /v1) -> OpenAI; host eu.api.openai.com -> OpenAI; host openai.example.com -> AC 48; no `baseUrl` -> AC 48
48. IF a non-mock provider's host matches none of AC 47 THEN its mark SHALL be the Tabler `cloud-code` icon of the library sprite (`ngx-decaf-icon name="cloud-code"`, sprite id `tabler-cloud-code`)
49. WHEN a user hovers or focuses a model row THEN an outline star SHALL appear at its right; WHEN the user activates the star THEN the model SHALL become a favourite (filled star in the warning colour) without being selected, and activating a filled star SHALL remove it
50. The model list of the active provider SHALL show its favourite models first, in the order they were starred, each with a filled star, then the remaining models in catalogue order, as in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/06-model-dropdown-fast-mode.png`
51. Favourites SHALL persist in `localStorage` under `dcf-harness.chat.model-favorites` as `[{ provider, model }]`; WHEN the page reloads THEN the same stars SHALL show; IF the stored value is not a valid array THEN the list SHALL start empty
52. WHEN a user activates the sliders button at the right of the provider tray THEN the panel SHALL close and the app SHALL navigate to `/settings/providers` (the providers settings page); the button SHALL have the translated name and tooltip "Manage providers"
53. Fast-tier source, route 1: WHERE a built-in or plugin provider declares `fastModels` in its `@llmProvider` descriptor, `GET /ai/providers` SHALL return that list unchanged
54. Fast-tier source, route 2: WHEN a custom provider connection lists its models (`/models` under its base URL, the providers plugin) THEN `fastModels` SHALL hold every model id whose entry has a `service_tiers` item with id `priority` or a name equal to `fast` (case-insensitive), or an `additional_speed_tiers` array containing `fast`; the list SHALL be stored on the provider row and returned in its descriptor
   - `{id:"m1", service_tiers:[{id:"priority",name:"Fast"}]}` -> listed; `{id:"m2", additional_speed_tiers:["fast"]}` -> listed; `{id:"m3", service_tiers:[{id:"default"}]}` -> not listed; no tier fields -> not listed
55. IF the model listing fails or returns no tier fields THEN `fastModels` SHALL be empty for that provider and the Fast mode row SHALL stay hidden; a provider is never treated as fast-capable by its vendor name

### S4: the permission dropdown (P1)

**Acceptance Criteria**

27. WHEN a user activates the permission trigger THEN the system SHALL open the panel in `workdocs/ai/reports/harness-chat-pixel-parity-shots/prints/05-permission-dropdown.png`: 320 px wide, four rows in this order with icon 16 px, title 12 px and description 11 px muted - "Use agent permissions" / "Follows the agent's own permission settings" (hand); "Accept edits" / "File edits apply without asking" (pencil-line); "Auto-approve" / "Approves routine actions and asks about risky ones" (shield-check); "Bypass permissions" / "Never asks before acting" (shield-alert)
28. The active row SHALL carry the `--dcf-harness-interactive-active` fill and a 14 px check at the right, with `aria-checked="true"` on a `menuitemradio`
29. The Bypass permissions row SHALL render its icon, title and description in the warning red of the print (`--dcf-harness-color-status-needs-you`), in both palettes, with contrast of at least 4.5:1 on the panel
30. WHEN a user picks a mode THEN `WorkspaceService.approvalMode` SHALL take it, the panel SHALL close, the trigger SHALL show a shield glyph and the mode title in the muted colour plus a chevron, and the workspace inspector SHALL show the same mode
31. WHEN the workspace page opens THEN the approval mode SHALL be `edits` (Accept edits), as today

### S5: microphone and send (P1)

**Acceptance Criteria**

32. The microphone button SHALL render between the permission trigger and Send as a 28x28 ghost circle with a 14 px microphone glyph, `disabled` by default (input `disabled`, default `true`), at 50% opacity with `cursor: not-allowed`
33. WHILE the microphone button is disabled it SHALL keep a translated accessible name "Voice input (coming soon)", show the same text as a tooltip on hover and keyboard focus, and emit no `toggleEvent`
34. WHERE `disabled` is `false` the microphone button SHALL emit `toggleEvent` on activation (the hook for the future capture API) and expose `aria-pressed` bound to its `recording` input
35. Send SHALL be a 28x28 circle with the primary fill (`oklch(0.9 0.002 250)` dark), a 14 px arrow-up glyph, 50% opacity while the draft is empty and no file is staged, and a translated accessible name
36. WHEN a user activates Send with text or a staged file THEN the system SHALL post the message with the selected model, effort, fast mode and attachments and clear the draft and the pills

### S6: contract, tokens, icons, dark mode (P1)

**Acceptance Criteria**

37. The changed and new components SHALL each expose `theme = input<Partial<I<X>Theme>>()` merged with `mergeTheme` from `@decaf-ts/for-angular`, keep its `theme.ts` class map, `@Dynamic()`, OnPush, signals and the `dcf-` prefix, and its default theme SHALL render the same classes it rendered before this change
38. WHEN `agent-chat` renders the shared composer, attachment preview, attachment input and model selector THEN their DOM classes SHALL equal the pre-change output (default theme, no new slot used) - except the composer card background, which follows AC 43
39. The changed and new components SHALL take every colour, radius, size and shadow from a `--dcf-harness-*` token or a Tailwind palette class with its `dark:` pair; a value no token carries SHALL get a new `--dcf-harness-*` token in `src/ui/harness/styles/tokens.css` (light on `:root`, dark on `.dcf-palette-dark`) and a row in `DESIGN.md`
40. WHEN the palette switches between light and dark (`.dcf-palette-dark`) THEN every piece of S1-S5 SHALL switch with it, never through `prefers-color-scheme`
41. The provider marks and UI glyphs SHALL load from `src/ui/harness/assets/icons/` (copied icon files only), and no file, comment, token, class or string added by this change SHALL name the reference app or its path
42. The app catalogs SHALL hold every new or changed user-visible string, `aria-label` and tooltip in `src/frontend/src/assets/i18n/en.json` and `pt.json`

### S7: backend honours auto-compact per session (P1)

The setting the Auto-compact row writes changes when the session compacts.

**Acceptance Criteria**

56. IF `POST /sessions/:id/settings` receives `settings.autoCompact` other than `auto`, `200k` or `1m` THEN it SHALL answer `400` `ValidationError` and store nothing
57. WHEN `CompactionService` decides for a session THEN its threshold SHALL be: `autoCompact` absent or `auto` -> today's rule (`config.thresholdTokens ?? floor(thresholdOccupancy x contextWindow)`, `CompactionService.ts:523-525`); `200k` -> `min(200000, contextWindow)`; `1m` -> `min(1000000, contextWindow)`
   - window 1,048,576, `200k`, projected 210,000 -> compacts; window 1,048,576, `1m`, projected 900,000 -> does not compact; window 128,000, `1m`, projected 120,000 -> threshold 128,000, does not compact; `auto` -> unchanged decision
58. WHEN the client posts `autoCompact` THEN it SHALL send the session's current settings merged with the new key, because the route replaces the whole settings object (`SessionLogService.ts:143-144`), so other stored keys survive

## Out of scope

| Excluded | Why |
| --- | --- |
| Writing or changing tests (`*.spec.ts`, `tests/**`) | owner: specs, code review and a regression round come afterwards; the checks below are the proofs that round turns into tests |
| Audio capture, recording states, transcription | owner: the mic ships disabled until an audio API exists; future ticket |
| The server acting on `fastMode` (sending the provider's fast tier, e.g. `service_tier: "priority"`) | the chat route does not read `modelSelection` server-side today (`reasoningEffort` is ignored too); open question Q7, future ticket |
| Unavailable (greyed) model rows (print 06) | the catalogue carries no availability reason |
| The `agent-chat` and `agent-composer-shell` look beyond the new transparent default background | they keep every other default slot (C38) |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Mic position | permission selector, then mic, then Send | owner, relayed by the orchestrator on 2026-12-19 | y |
| Mic behaviour | disabled by default, visual only, `toggleEvent` output for the future API | owner, relayed by the orchestrator on 2026-12-19 | y |
| Trigger label of the permission selector | the selected mode's title ("Auto-approve" in print 05); print 01's "Approve for me" is another agent's label for the same mode | prints 04/05 show the title; one label per mode | n |
| Placeholder of the empty editor | keep it, as an input with an i18n-key default that follows the active locale | owner answer Q4, 2026-12-19 | y |
| Fast-mode carry-over | on only when the new model also supports it | the reference rule | n |
| Context reading source | client fold of `GET /sessions/:id/events` with `projectSessionEvents` (no new route) | the fold is pure and already shared; zero backend change | n |
| Provider marks | AC 46-48 (mock none; custom by base-URL host, else `cloud-code`) | owner answer Q3, 2026-12-19; host table derived from `src/core/llm/LlmService.ts:404-408` and the subscription providers' API hosts | y |
| Fast-tier source | AC 53-55 (declared list, or the catalogue entry's service tier) | owner answer Q1, 2026-12-19; rule read in the reference app and in the subscription providers | y |
| Auto-compact backend | in scope, slice S7 | owner answer Q2, 2026-12-19 | y |
| Favourites and sliders | in scope; favourites in `localStorage`, sliders opens `/settings/providers` | owner answer Q5, 2026-12-19; storage follows the workspace pins (`harness-workspaces-list.component.ts:150`); the reference button opens agent management | y |
| Canvas behind the card | transparent, inheriting the page's main block; card background is a `background` input, default `none` | owner answer Q6, 2026-12-19 | y |
| New strings' home | `harness.workspace.composer.*` in the app catalogs, not the library `component.agent.*` catalogs | the library is read-only here | n |
| Card width | 768 px cap, centred | print 01 | n |

**Open questions:**
- Q7 (open) Should the server act on `fastMode` (send the provider's fast tier on the request)? Today the chat route ignores `modelSelection` server-side; the UI sends the flag and the row works, the provider call does not change.

## Differences from the source

None - the product matches the source within this component; what the prints draw outside it is in
`## Out of scope`.

## Sources

- ![01-composer-empty](../../../reports/harness-chat-pixel-parity-shots/prints/01-composer-empty.png) - binding - empty composer, toolbar order and sizes
- ![02-model-dropdown](../../../reports/harness-chat-pixel-parity-shots/prints/02-model-dropdown.png) - binding - model dropdown with search, tray, Effort, Auto-compact
- ![03-context-tooltip](../../../reports/harness-chat-pixel-parity-shots/prints/03-context-tooltip.png) - binding - context ring tooltip
- ![04-attachment-inside](../../../reports/harness-chat-pixel-parity-shots/prints/04-attachment-inside.png) - binding - attachment pill inside the card
- ![05-permission-dropdown](../../../reports/harness-chat-pixel-parity-shots/prints/05-permission-dropdown.png) - binding - four permission modes
- ![06-model-dropdown-fast-mode](../../../reports/harness-chat-pixel-parity-shots/prints/06-model-dropdown-fast-mode.png) - binding - Fast mode row
- The reference app's CSS and markup (read-only, owner-supplied path, never written here) - binding for the light palette and for the values the prints cannot show
- Owner request and relayed decisions of 2026-12-19 (mic position, mic disabled, no committed images, fast-mode rule)
