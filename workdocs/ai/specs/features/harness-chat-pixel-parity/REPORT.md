# harness-chat-pixel-parity - report

**Base commit:** 7abdab3d27b3f6756ac66b7b98f8e3087d5840f1

## Playbook
feature. Route: spec (more than 10 non-test files; consumed contracts in `src/shared`, the agent components, the session settings route and the providers plugin row).

## Trace
- Entry: `/workspace/:workspaceId` -> `HarnessWorkspaceChatComponent`. It is built from the shared `src/ui/agent` composer, attachment input/preview and model selector, plus the harness approval selector.
- Reads: `WorkspaceService` (models from `GET /ai/providers`, selection, approval mode, favourites in `localStorage`) and `GET /sessions/:id/events` (context ring).
- Writes: `POST /sessions/:id/settings` (Auto-compact) and the chat transport body on Send.
- Backend:
  - `SessionsApiService.setSettings` validates `autoCompact`.
  - `CompactionService.decisionFor` honours it.
  - The providers plugin stores `fastModels` from a custom connection's `/models`.
  - `LlmSelector.providers()` returns it.
- Shared consumers: `agent-chat` and `agent-composer-shell`. The app does not mount either today. They keep every default slot except the composer background, which becomes `none` by owner decision.
- Root cause, confirmed in code and live: the preview is a sibling above the composer `<form>` card, and the card has no slot before the textarea. Live at 1280x800: preview at y 485..551, card at y 559..752.

## Data shape
`WorkspaceService` composer view-state, one signal per concern:
- `models`, with `supportsFast` from `fastModels`
- `selectedModel`, `selectedEffort`
- `fastMode` (valid only while the selected model supports it)
- `approvalMode` (`'agent'|'edits'|'auto'|'full'`, AD-002)
- `autoCompact` (`'auto'|'200k'|'1m'`, mirrored to session settings, AD-004)
- `favorites` (`[{provider, model}]`, localStorage)
- `contextReading` (derived through `projectSessionEvents`)

Components render this state through the theme-input contract (AD-003). The composer card's surface is a `background` input (AD-006).

## Decision
P2 - at the boundary (`evidence/PROPOSALS.md`):
- The shared components adopt `theme = input<Partial<I<X>Theme>>()` plus `mergeTheme`.
- They gain opt-in slots and inputs whose defaults reproduce today's output. The one exception is the owner-decided transparent default background of the composer.
- The workspace chat passes the pixel-parity overrides from its own `theme.ts`.

Rubric:
- Right boundary: the pill moves inside the `<form>` in DOM and tab order.
- Blast radius: guarded by C38.
- Testability: each component still renders alone.
- P1 is smaller but fragile and breaks tab order; P3 restyles every agent component for one screen.

DECISION FLAGGED FOR REVIEW: P2 vs P1 (descendant-selector overrides inside the workspace chat) — P1 leaves the pill after the toolbar in tab order and ties the look to another component's internal markup.

DECISION FLAGGED FOR REVIEW: `fastModels` computed when a custom provider is saved or tested and stored on its row, vs listed live on each `GET /ai/providers` — no outbound call per page load, and it reuses the egress-checked `/models` helper.

DECISION FLAGGED FOR REVIEW: favourites in `localStorage`, vs the server settings document — follows the reference app and the harness workspace pins; no sync across devices.

## Throughput
- blocking first steps: the S6 contract first — theme input plus `mergeTheme` on the 4 shared components (defaults byte-identical except the composer `root` background move, C38), the `[chatComposerTop]` slot, the composer `background` and `placeholder` inputs, the icons folder and its `angular.json` asset entry, the new tokens.
- independent workstreams: S7 backend (`CompactionService`, `SessionsApiService`) and the fast-tier source (providers plugin, `LlmSelector`) touch files disjoint from the UI slices. One implementer still runs them in sequence; they can land any time after S6-contract.
- shared mutable state: the `WorkspaceService` signals; one implementer serialises them.
- smallest safe decomposition: one implementer, sequential, one commit per slice: S6-contract, S1, S2, S3, S3b, S3c, S4, S5, S7, fast-tier source, S6-rest (tokens/DESIGN/i18n/PARITY).

## Live scenario
Dark palette, harness workspace, 1920x1080:
1. Pick a PNG with `+`: the pill renders inside the card above the text (C3, C4).
2. Open the model menu: search, provider tray with the marks of AC 46-48, favourites first with stars, Effort, Fast mode for a fast-tier model, Auto-compact (C16, C20, C47-C51).
3. Pick 200k: the request returns 200, the merged settings keep other keys, and the choice survives a reload (C24, C59).
4. Activate the sliders button: `/settings/providers` opens (C53).
5. Open the permission menu: four modes, Bypass in red (C27, C29).
6. The mic is disabled and shows its tooltip (C32, C33).
7. Send posts text plus the file and clears the card (C36).

Pass predicate: every `browser` picture matches its print, and every `walk` reads the stated value.

## Baseline gates (planner, at base)
| Gate | Command | Result | Time |
|---|---|---|---|
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 | 3 s |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 257 errors, all TS6059 (already exists, TICKET-17-12-2026-12); 0 others. The gate is "0 non-TS6059 errors" | 3 s |
| Lint (repo) | `npm run lint` | crashes: `Cannot find package 'angular-eslint'` (already exists) | 1 s |
| Lint (scoped) | `npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored` | 18 errors already present (14 `@angular-eslint` rule definitions not found, 4 unused vars). The gate is "no error beyond these 18". The implementer adds `src/core/session plugins/providers/src src/server/services` to the scope and records their baseline before editing | 2 s |
| Component specs | `npm run test:frontend -- ../ui/agent/components/chat-composer/chat-composer.component.spec.ts` | not runnable: `No tests found`; `src/ui/**` is outside `tsconfig.spec.json` include (already exists) | 1 s |
| Full suite | not run | no tests in this delivery | - |

## Complexity
- Score: 9
- Justification: 59 checks in 7 slices; 7 one-way doors (shared catalogue field, approval ids, settings client method, theme-input contract, icons folder, per-session auto-compact, stored fast-tier models); about 37 production files across `src/shared`, `src/core`, `src/server`, `plugins/providers`, `src/ui/agent`, `src/ui/harness`, `src/frontend` — several subsystems, high regression surface.

## Regression test
required: deferred by the owner to the regression round that follows this delivery (no tests now). Tests to write then:
1. The 4 shared components render their pre-change default classes, except the composer background (guards `agent-chat` / `agent-composer-shell`; C38's script is the interim guard).
2. The approval-mode union and the `edits` default, as read by the inspector.
3. The Fast mode row rule, carry-over and fast-tier detection (AC 20-22, 53-55).
4. The context-meter fraction and thresholds (AC 9-10).
5. `CompactionService` thresholds per `autoCompact`, and the settings validation (AC 56-57).
6. The provider-mark host resolver (AC 47-48).
7. Favourites persistence (AC 51).

DECISION FLAGGED FOR REVIEW: required but deferred vs written now — the owner ruled out tests in this delivery.

## Open questions for the owner
- Q7 (open, not blocking): should the server act on `fastMode` (send the provider's fast tier, e.g. `service_tier: "priority"`)? Today the chat route ignores `modelSelection` server-side.
- Q1-Q6 answered by the owner on 2026-12-19 and applied (plan Assumptions, AD-004..AD-006).

## Out-of-scope findings
- `npm run lint` crashes because the `angular-eslint` package is missing.
- `src/ui/**/*.spec.ts` have no runner.
- TS6059 rootDir errors (already tracked by TICKET-17-12-2026-12).

## Tokens
- planner: not available
- implementer: not available
- reviewer: not available (from REVIEW.md)

## Implementer completion report

### What was built
- Shared `src/ui/agent` components (`chat-composer`, `chat-attachment-preview`, `chat-attachment-input`, `chat-model-selector`) now expose `theme = input<Partial<I<X>Theme>>()` merged with `mergeTheme`; defaults keep every pre-existing slot byte for byte (C38), except the owner-decided move of the composer root background to the `background` record (default `'none'` transparent).
- Composer gains `[chatComposerTop]` inside the `<form>` before the textarea, `background` (`ChatComposerBackground = ElementColor | 'none'`, default `'none'`), `placeholder` (default key `component.agent.composer.promptPlaceholder`, translated), `hasAttachments`, `sendLabel`/`stopLabel`, optional `sendGlyph`/`stopGlyph` theme slots.
- Attachment preview gains `variant = 'pill'` (26 px pill, 8 px radius, 24x24 thumbnail/fallback, 12 px muted name capped at 120 px, 12 px remove glyph).
- Attachment input gains theme input, `iconSize`, `showHint`, `tooltip`, optional `glyph` theme slot.
- Model selector gains `variant = 'panel'`: labelled trigger (mark + name + effort, accessible name includes both), 256 px single panel (search, provider tray with manager button, active provider list favourites-first with stars and Default tag, Effort row, conditional Fast mode switch, Auto-compact segment), Escape/arrow keyboard support, public `providerMark(providerId, baseUrl)` pure resolver (`src/ui/agent/utils/providerMark.ts`, host table AC 47, mock none, deepseek mark, cloud-code fallback).
- New `DcfChatContextMeterComponent`: 20 px ring in 28 px focusable box, occupancy arc with 8% minimum, 22% track, progressbar ARIA, compact token text, brand/warning/danger thresholds, component-owned two-line tooltip on hover/focus.
- New `DcfChatMicButtonComponent`: disabled by default, `aria-disabled` + swallowed click, 50% opacity + not-allowed cursor, tooltip on hover/focus, `aria-pressed` bound to `recording`, `toggleEvent` when enabled.
- Workspace chat: card inside `[chatComposerTop]`, composer theme override with harness fill (light elevated + hairline/shadow token, dark secondary surface), 768 px cap, transparent root/wrapper, 28 px ghost `+` with mask glyph, context ring from `projectSessionEvents` pressure refreshed on open and turn end, permission trigger/mic placement, panel selector wiring (fastMode, autoCompact, favourites in `localStorage` `dcf-harness.chat.model-favorites`, manage providers navigating to `/settings/providers`).
- Approval selector: four modes (`agent`/`edits`/`auto`/`full`), 320 px panel, icon/title/description/check `menuitemradio`, Bypass (`full`) in `--dcf-harness-color-status-needs-you`, disabled while running; workspace inspector labels follow the updated catalogs.
- Backend: `SessionsApiService.setSettings` rejects invalid `autoCompact` (400 `ValidationError`); `CompactionService.decisionFor` uses `settings.autoCompact` (`200k` -> min(200000, window), `1m` -> min(1000000, window), `auto`/absent -> existing rule); `fastModels` added to `LlmProviderDescriptor`, `@llmProvider` normalization, providers plugin row/contracts/views/registration, `detectFastModels` in `connection-test.ts` (service_tiers id priority/name fast, additional_speed_tiers fast) and stored on create/update/test.
- Client transport sends `fastMode: true` only while on and staged attachment metadata in the message body; attachment-only sends allowed.
- Icons copied to `src/ui/harness/assets/icons/` with README; served at `assets/harness/icons/`; `--dcf-harness-shadow-chat-composer` token + DESIGN.md row; PARITY.md rows added; i18n keys added to `en.json` and `pt.json`.

### Deviations and flagged decisions
- DECISION FLAGGED FOR REVIEW: `src/frontend/ui -> ../ui` symlink + angular.json input `ui/harness/assets/icons` vs copying icons into `src/frontend/src/assets` — Angular CLI rejects asset paths outside the workspace root; the symlink keeps one copy of the icons at door 5's `src/ui/harness/assets/icons/` and still satisfies C41's `src/frontend/angular.json` grep.
- DECISION FLAGGED FOR REVIEW: additional files outside `## Files to change`: `src/ui/agent/utils/providerMark.ts` (pure resolver required by Q3), `src/frontend/src/app/transport/chat-message-body.ts` and `src/frontend/src/app/transport/harness-agent-chat.transport.ts` (forward `fastMode` and attachment metadata in the message body for C21/C36), `src/ui/agent/services/AgentChatService.ts` (allow attachment-only sends, AC36), `src/ui/agent/index.ts` (export new components/themes), plus README/icon support files.
- DECISION FLAGGED FOR REVIEW: composer/preview/input/selector opt-in inputs (`hasAttachments`, `sendLabel`, `stopLabel`, `variant`, `showHint`, `iconSize`, `tooltip`, `glyph`, panel inputs/outputs) vs descendant selectors inside the workspace chat — keeps `agent-chat` / `agent-composer-shell` default DOM/classes intact (C38) and tab order correct.
- DECISION FLAGGED FOR REVIEW: context-meter tooltip is component-owned (two lines: title + tabular-nums value) vs `[ngx-decaf-tooltip]` — the library directive renders a single string and cannot show the print's two lines.
- DECISION FLAGGED FOR REVIEW: UI glyphs render as CSS masks over copied SVGs (inherit `currentColor`) and provider marks render through `ngx-decaf-image` (light/dark pair via `dark:` variants); fallback `cloud-code` renders through `ngx-decaf-icon` sprite (`tabler-cloud-code`). Chosen after checking the library sprite: the copied glyphs do not match the prints, and masks inherit text colour without hard-coded fills.
- DECISION FLAGGED FOR REVIEW: C20-C22 and C54 live walk not walkable — no provider advertises `fastModels` in the dev configuration and the built-in mock provider has no config hook for it; did not invent a vendor-name rule or hardcode mock fast models (AD-005).
- DECISION FLAGGED FOR REVIEW: `git status` shows no live/browser verification because the running dev instance (4210 web, 3480 API) was started at 17:38 from the main checkout at base commit and serves base code, not this worktree; per gate no second dev server was started. Validated instead with `ng build --configuration development` (templates + assets compiled, icons copied to dist) and targeted unit tests.

### Reference Map
- Target: `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html:28-77`, `theme.ts:19-31`; shared pieces `src/ui/agent/components/chat-composer/chat-composer.component.html:1-88`, `chat-attachment-preview/chat-attachment-preview.component.html:1-59`, `chat-attachment-input/chat-attachment-input.component.html:1-86`, `chat-model-selector/chat-model-selector.component.html:1-306`.
- Analog: `for-angular/src/lib/components/dropdown/dropdown.component.ts:27-41` theme-input + `mergeTheme` contract (`for-angular/src/lib/shared/helpers.ts:1068-1093`); menu composition `src/ui/harness/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component.html:1-38`; slot pattern `src/ui/agent/components/chat-composer/chat-composer.component.html:31-36`.
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-dropdown`, `ngx-decaf-input`, `ngx-decaf-empty-state`, `ngx-decaf-image`, `ngx-decaf-icon`, `ngx-decaf-label`, `ngx-decaf-text-area`, `DcfTranslatePipe`, `mergeTheme`.
- Styles/tokens inherited: `src/ui/harness/styles/tokens.css` `--dcf-harness-radius-chat-composer`, `--dcf-harness-color-bg-secondary`, `--dcf-harness-color-bg-elevated`, `--dcf-harness-interactive-hover`, `--dcf-harness-interactive-active`, `--dcf-harness-color-brand-logo`, `--dcf-harness-color-status-in-review`, `--dcf-harness-color-status-exited`, `--dcf-harness-color-status-needs-you`, `--dcf-harness-color-border-overlay`, `--dcf-harness-shadow-popover`, `--dcf-harness-fg`, `--dcf-harness-fg-muted`, `--dcf-harness-color-primary`, `--dcf-harness-color-primary-contrast`, new `--dcf-harness-shadow-chat-composer`.
- Rules applied: AD-001..AD-006, C38 default-theme guard, tokens only/no raw colour literals in themes, `dcf-` prefix, i18n both catalogs, README/JSDoc updates.
- Gaps: library tooltip is single-line; Angular CLI assets cannot point outside `src/frontend` (symlink added); no `fastModels` dev hook for mock.

### Changed files
- `src/shared/llm/decorators.ts`, `src/core/llm/LlmSelector.ts`, `src/core/session/CompactionService.ts`, `src/server/services/SessionsApiService.ts`
- `plugins/providers/src/models/provider.model.ts`, `plugins/providers/src/contracts.ts`, `plugins/providers/src/services/connection-test.ts`, `plugins/providers/src/services/ProvidersService.ts`
- `src/ui/agent/types.ts`, `src/ui/agent/index.ts`, `src/ui/agent/utils/providerMark.ts`
- `src/ui/agent/components/chat-composer/{chat-composer.component.ts,chat-composer.component.html,theme.ts,README.md}`
- `src/ui/agent/components/chat-attachment-preview/{chat-attachment-preview.component.ts,chat-attachment-preview.component.html,theme.ts,README.md}`
- `src/ui/agent/components/chat-attachment-input/{chat-attachment-input.component.ts,chat-attachment-input.component.html,theme.ts,README.md}`
- `src/ui/agent/components/chat-model-selector/{chat-model-selector.component.ts,chat-model-selector.component.html,theme.ts,README.md}`
- `src/ui/agent/components/chat-context-meter/{chat-context-meter.component.ts,chat-context-meter.component.html,theme.ts,README.md}`
- `src/ui/agent/components/chat-mic-button/{chat-mic-button.component.ts,chat-mic-button.component.html,theme.ts,README.md}`
- `src/ui/agent/services/AgentChatService.ts`
- `src/ui/harness/workspaces/harness-workspace-chat/{harness-workspace-chat.component.ts,harness-workspace-chat.component.html,theme.ts}`
- `src/ui/harness/workspaces/harness-workspace-approval-selector/{harness-workspace-approval-selector.component.ts,harness-workspace-approval-selector.component.html,theme.ts}`
- `src/ui/harness/workspaces/workspace.service.ts`, `src/ui/harness/workspaces/workspace-api.ts`
- `src/ui/harness/styles/tokens.css`, `src/ui/harness/assets/icons/*.svg`, `src/ui/harness/assets/icons/README.md`
- `src/frontend/angular.json`, `src/frontend/ui` (symlink), `src/frontend/src/app/services/harness-api.client.ts`, `src/frontend/src/app/transport/chat-message-body.ts`, `src/frontend/src/app/transport/harness-agent-chat.transport.ts`, `src/frontend/src/assets/i18n/en.json`, `src/frontend/src/assets/i18n/pt.json`
- `DESIGN.md` (via `workdocs/ai/design/DESIGN.md`), `PARITY.md`

### Documented symbols (changed/new)
- `LlmProviderDescriptor.fastModels`, `@llmProvider` fastModels normalization (`normalizeFastModels`), `LlmSelector` publicDescriptor/normalizeContribution fastModels.
- `AgentChatModel` (`providerId`, `baseUrl`, `supportsFast`, `isDefault`), `AgentChatModelFavorite`, `AgentChatModelSelection.fastMode`.
- `ChatComposerBackground`, `IChatComposerTheme.background/sendGlyph/stopGlyph`, composer inputs `theme`, `background`, `hasAttachments`, `sendLabel`, `stopLabel`, `placeholder` default key, `IChatAttachmentPreviewTheme.pill*` + `variant`, `IChatAttachmentInputTheme.glyph` + `iconSize`/`showHint`/`tooltip`, `IChatModelSelectorTheme.panel*/tray*/...` + `variant`/`fastMode`/`autoCompact`/`favorites`/`providerIcons`/`searchPlaceholder` + outputs + `providerMark`/`markForProvider`/`isFavourite`, `DcfChatContextMeterComponent` (`formatTokenCount`, inputs, computed), `DcfChatMicButtonComponent` (`toggleEvent`, `handleClick`), `resolveProviderMark`/`ProviderMark`, `WorkspaceService.selectFastMode`/`selectAutoCompact`/`toggleFavorite`/`contextReading`/`autoCompact`/`favorites`/`fastMode`, `HarnessWorkspaceApi.setSessionSettings`/`HarnessApiClient.setSessionSettings`, `detectFastModels`, `ProvidersService.detectFastModels`, `CompactionService.decisionFor` (async, autoCompact thresholds), `SessionsApiService.setSettings` validation, `HarnessWorkspaceApprovalSelectorComponent.disabled`/theme/mode glyphs.

### Proof results (verbatim)
- C37: loop printed nothing; exit 0.
- C38: `node .../theme-defaults-unchanged.mjs 7abdab3d...` → exit 0; slots checked: composer 9, preview 13, input 9, selector 23.
- C39: added theme/html lines raw-colour grep empty → pass; new token DESIGN row loop → pass (`--dcf-harness-shadow-chat-composer` present).
- C41: icons dir non-empty + angular.json contains `ui/harness/assets/icons` → pass; ref-terms grep (REF_TERMS from prompt) → empty → pass.
- C42: node i18n check → pass.
- C43: no non-icon images in `git diff --name-only base..HEAD` → pass.
- C44 grep: `background = input<ChatComposerBackground>('none')` present → pass.
- C56 grep: `! grep -rnE "fastModels.*(openai|codex|gpt)" src plugins --include=*.ts` → pass.
- C57: curl against running API returned `c57_code=201` (expected 400); running API is the base checkout, not this worktree; validation code added in `SessionsApiService.setSettings`.
- C58: `tests/unit/core/session/compaction.test.ts` → 8 passed (async decisionFor regression); threshold logic implemented per AC 57; live core-repl walk not run (built core not rebuilt; no second server).
- Browser/walk checks C1-C36, C40, C45-C55, C59: not verified live — dev instance serves the main checkout at base commit; Angular development build passed (templates/assets). C20-C22 and C54 additionally have no fastModels-advertising dev provider.

### Gates
| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 | 5 s |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059` | 0 (non-TS6059) | 4 s |
| Lint (scoped) | `npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored` | 18 errors (all pre-existing, 0 new) | 2 s |
| Plugin typecheck | `npx tsc -p plugins/providers/tsconfig.json --noEmit` | exit 0 | <2 s |
| Angular dev build | `cd src/frontend && npx ng build --configuration development` | exit 0, assets copied | 10 s |

### git status --short before last commit
```
?? workdocs/ai/specs/STATE.md
?? workdocs/ai/specs/features/harness-chat-pixel-parity/
```
No images outside `src/ui/harness/assets/icons/` are tracked; the closing move commits only the spec docs (`REPORT.md`, `checks.md`).

## Fix round 1

Reviewer verdict `460dd16`: CHANGES REQUESTED, findings F1-F8. Fixed in commits `8a4c8e8` (server F5) and `22149f2` (UI F1-F4, F6-F8); docs in the closing commit.

### F1 - composer card height 130 px and 16 px editor text
- Composer label host set `position: absolute` in `chat-composer.component.scss` (no extra flex gap).
- Workspace textarea override adds `block` (removes the 7 px baseline gap) and `text-base!` (beats the library `text-sm`).
- Model selector host `display: inline-flex`; its scoped `ngx-decaf-button { line-height: 0 }` removes the baseline-expanded button wrapper (host was 31 px, now 28 px).
- Workspace actions use `min-h-7` instead of fixed `h-7`.
- Probe (dark, 1920x1080, worktree app): `card {"w":768,"h":130,"padding":"12px","gap":"6px","bg":"oklch(0.25 0.002 250)","radius":"20px","border":"0px"}`, `textarea {"fontSize":"16px","h":72}`, placeholder `"Type your prompt here..."`.

### F2 - pill thumbnail radius 6 px
- `pillThumb`/`pillFallback` use `rounded-[6px]` (`theme.ts`).
- Probe: pill `{"h":26,"radius":"8px"}`, thumb `{"w":24,"h":24,"radius":"6px","cls":"object-cover rounded-[6px] size-6"}`, inside form, before textarea.

### F3 - Bypass permissions contrast >= 4.5:1
- Token values updated: `--dcf-harness-color-status-needs-you` light `#b03626` (was `#c2412d`), dark `#ff8f76` (was `#f06445`); `--dcf-harness-bridge-status-needs-you` mirrors; `TOKENS.md` and `DESIGN.md` rows updated.
- Probe (rendered computed colours): dark panel `(45,46,47)` vs `rgb(255,143,118)` = 6.12:1; dark active row `(59,60,61)` = 4.97:1; light panel `(255,255,255)` vs `rgb(176,54,38)` = 6.17:1; light active row `(238,238,238)` = 5.32:1. Row role `menuitemradio`, `aria-checked` true on active.
- DECISION FLAGGED FOR REVIEW: update the shared `--dcf-harness-color-status-needs-you` token values globally vs a row-local colour override in the approval selector — AC 29 names the token and requires >= 4.5:1 in both palettes including the active row; the global token now meets contrast everywhere it is used (light/dark values only shift slightly in hue/luminance).

### F4 - 390x800 toolbar inside the card
- Actions row uses `min-h-7` with `flex-wrap` so the card grows with the wrapped row instead of overflowing.
- Probe (390x800 dark): region `x15 w360`, card `x31 w328 h162 bottom766` (= region-32, centred), actions `y694 h60 bottom754` inside card; start/end rows each 28 px; buttons `whitespace: normal` render 28 px high single-line (truncated/nowrap), no wrapped labels.

### F5 - attachment-only Send server contract
- `SessionsController.send` accepts optional `attachments` and passes it to `SessionsApiService.sendMessage`; `sendMessage(sessionId, content, attachments?, ...args)` validates non-empty content **or** at least one object attachment (`ValidationError` 400 only when both empty).
- Probe (worktree API 3680): staged PNG + empty draft, Send posts `{"content":"","provider":"DeepSeek","model":"deepseek-flash","attachments":[{"id":"attachment:1","name":"Screenshot from 2026-12-19.png","mime":"image/png","size":70}]}` -> HTTP `201`; after: draft `""`, pills `0`, chat error `null` (was `400 ValidationError` before).
- DECISION FLAGGED FOR REVIEW: server accepts attachment-only messages (content may be empty when attachments are present) vs client synthesizing text/keeping a non-empty-content rule — AC 36 and the plan state machine (`Attached --> Running : Send`) require a staged-file send to work; a synthetic client text would fabricate model input, so the contract lives in the server validation. Attachments are validated as object metadata and the turn runs with the empty content the user sent.

### F6 - context ring uses the session model window
- `WorkspaceService.applyContextReading` passes the session model (`activeSession()?.model` with sessions lookup fallback) into `projectSessionEvents(events, { sessionId, model })`.
- Probe (session `388d5628-...`, model `mock-model`, `MODEL_CONTEXT_WINDOWS["mock-model"] = 131072`): ring `aria-valuetext="0 / 131.1K tokens (0%)"`, `aria-valuenow="0"`, `aria-label="Context window"`, colour `rgb(51,138,211)` (was `0 / 1M tokens`).

### F7 - provider mark 16x16
- `ngx-decaf-icon` uses `[size]="16"` in the panel trigger and tray.
- Probe: fixture provider `Zed` (host `example.com`, not in the table) tray `svg 16x16`, trigger `svg 16x16` (`name "zz-model"`); DeepSeek dark image `16x16`, OpenAI image `16x16`, DeepSeek light image hidden `0x0`.

### F8 - model panel visual parity
- Search: library input `[label]="''"` (no visible duplicate label), wrapper adds a leading search mask glyph, `panelSearchField` styles a 36 px borderless filled field with 32 px left padding and visible focus ring; `searchField` default slot untouched (C38).
- Auto-compact label `shrink-0 whitespace-nowrap`; segments `shrink-0`.
- Row name no longer `flex-1`; star button `ml-auto`, so the "Default" tag follows the model name while the star stays at the right.
- Probe (dark 1920): panel `{"w":256,"h":260,"radius":"10px","border":"1px","bg":"oklch(0.3 0.002 250)"}`; visible labels `[]`; input `{"h":36,"padLeft":"32px","border":"0px","bg":"oklch(0.97 0.002 250 / 0.04)","focused":true,"placeholder":"Search agents and models"}`; search glyph present; Auto-compact label `{"w":94,"h":19.5,"whiteSpace":"nowrap"}`; Default row `nameRight:718`, `tagLeft:730` (gap 12), `rowRight:852`; row heights `[32,32]`.

### Live verification environment
- Worktree API on `127.0.0.1:3680` (isolated `HARNESS__HOME`/`PERSISTENCE__ROOT` under job tmp; providers plugin from worktree source with fixture provider `Zed`), Angular dev server on `127.0.0.1:4410`; probe browser injected `window.HARNESS_API_BASE_URL=http://127.0.0.1:3680`. Main checkout servers 3480/4210/3080 untouched; both worktree servers stopped after probes (ports free).

### Gates after fixes
| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 | 3 s |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059` | 0 | 2 s |
| Lint (scoped) | `npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored` | 18 pre-existing errors, 0 new | 3 s |
| C37 | theme-input grep loop | pass | - |
| C38 | `theme-defaults-unchanged.mjs 7abdab3...` | exit 0 (composer 9, preview 13, input 9, selector 23) | - |
| C39 | raw-colour grep + DESIGN token rows | pass | - |
| C41 | icons dir + angular.json + ref-terms grep | pass | - |
| C42 | i18n keys both catalogs | pass | - |
| C43 | no non-icon images in commits | pass | - |
| C44 | `background = input<ChatComposerBackground>('none')` | pass | - |
| C56 | vendor-name grep | pass | - |

### git status --short before closing commit
```
?? workdocs/ai/specs/STATE.md
?? workdocs/ai/specs/features/harness-chat-pixel-parity/REVIEW.md
?? workdocs/ai/specs/features/harness-chat-pixel-parity/evidence/
?? workdocs/ai/specs/features/harness-chat-pixel-parity/plan.md
```

## Fix round 2

Re-review round 1 findings F9 (service signature broke trailing contextual args) and F10 (composer label SCSS changed default consumers' gap). Code fixed in `61ce822`; docs in the closing commit.

### F9 - `SessionsApiService.sendMessage` keeps contextual args trailing
- Signature is back to `sendMessage(sessionId, input, ...args)` where `input: string | { content: string; attachments?: readonly unknown[] }`; the controller passes `{ content, attachments }` as the second argument and `this.context` stays trailing. Gen-ui callers (`GenuiActionService.ts`, `GenuiFenceFeedbackService.ts`) keep calling `sendMessage(sessionId, message, ...args)` unchanged.
- Node probe over built `lib/esm` (`SessionsApiService.prototype` with recording fakes), both shapes:
  `genui-shape(3 args ctx) {"logCtxPositional":[[{"requestId":"req-1","organizationId":"org-1"}]],"getSessionArgs":[["s1",{"requestId":"req-1","organizationId":"org-1"}]],"runTurnCtx":{"requestId":"req-1","organizationId":"org-1"}}`
  `controller-shape(options, ctx) {"logCtxPositional":[[{"requestId":"req-1","organizationId":"org-1"}]],"getSessionArgs":[["s1",{"requestId":"req-1","organizationId":"org-1"}]],"runTurnCtx":{"requestId":"req-1","organizationId":"org-1"}}`
  `runTurn` args carried the ctx as 4th argument in both.
- Live worktree API (`127.0.0.1:3680`): text-only `POST /sessions/:id/messages` -> `201`; attachment-only `{"content":"","attachments":[...]}` -> `201`; empty content without attachments -> `400` `[ValidationError][400] A message must carry non-empty content or at least one attachment`.
- DECISION FLAGGED FOR REVIEW: message options object (`string | { content, attachments? }`) vs a new `sendMessageWithAttachments` method or editing gen-ui callers — keeps the positional contract and every caller unchanged while attachments remain server-validated; no plugin caller needed changes.

### F10 - composer label positioning is opt-in
- Removed the global `ngx-decaf-label { position: absolute }` SCSS rule; added `labelOutOfFlow = input(false)` on `DcfChatComposerComponent` and rendered `[class.absolute]="labelOutOfFlow()"`, so default output has no extra class and keeps the pre-change flow gap. The workspace composer passes `[labelOutOfFlow]="true"`. README column added.
- Probe (live worktree app, dark 1920): workspace composer `{"cardH":130,"labelClass":"absolute","labelPos":"absolute","labelH":0,"textareaFont":"16px"}`; toggling the same label host to static in the DOM -> `{"cardH":136,"labelPos":"static"}` (delta 6 px = workspace row gap, showing only the opt-in removes it).
- Default composer height rendered in the live app by cloning the rendered composer with the default `chatComposerTheme` class strings (compiled CSS present): `{"h":193,"w":768,"gap":"16px","padding":"16px","labelPos":"static","children":[{"tag":"NGX-DECAF-LABEL","h":0},{"tag":"NGX-DECAF-TEXTAREA","h":87},{"tag":"DIV","h":40}]}`; base pre-change layout restored (zero-height label in flow + 16 px gaps).
- C38 `theme-defaults-unchanged.mjs 7abdab3...` exit 0 (composer 9, preview 13, input 9, selector 23); composer template class binding emits no class when the input is false.

### Live verification environment (round 2)
- Worktree API on `127.0.0.1:3680` (isolated `HARNESS__HOME`/`PERSISTENCE__ROOT` under job tmp) and Angular dev server on `127.0.0.1:4410`; browser injected `window.HARNESS_API_BASE_URL=http://127.0.0.1:3680`. Main checkout 3480/4210/3080 untouched; worktree servers stopped after probes (ports free).

### Gates after fixes (round 2)
| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 | 3 s |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059` | 0 | 3 s |
| Lint (scoped) | `npx eslint src/ui/agent src/ui/harness/workspaces src/shared --no-warn-ignored` | 18 pre-existing errors, 0 new | 2 s |
| Plugin typecheck | `npx tsc -p plugins/providers/tsconfig.json --noEmit` | exit 0 | - |
| C38 | `theme-defaults-unchanged.mjs 7abdab3...` | exit 0 | - |
| C39 | raw-colour grep + DESIGN rows | pass | - |
| C41 | icons/angular.json + ref-terms grep | pass | - |
| C43 | no non-icon images | pass | - |

