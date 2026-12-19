# Survey - what exists per composer piece (planner, 2026-12-19)

Every line is a `file:line` opened in the planner run. Library = `/home/demerson/development/pdm/decaf/for-angular` (read-only).

## Composition today

- `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html:46-48` - `ngx-decaf-chat-attachment-preview` is a sibling rendered BEFORE `ngx-decaf-chat-composer` (`:49`), inside `[data-testid=workspace-composer]` (`:28-33`).
- `src/ui/agent/components/chat-composer/chat-composer.component.html:1` - the composer `<form>` IS the visible card (root class `chatComposerTheme.root`, `src/ui/agent/components/chat-composer/theme.ts:15`). Children: label `:9`, textarea `:14`, actions row `:31`, start slot `[chatComposerStart]` `:33`, end slot `[chatComposerEnd]` `:36`, send/stop `:44-84`, default slot `:87` (after the actions row). There is no slot above the textarea.
- Root cause of the defect: the preview is projected outside the `<form>` card, and the card offers no slot before the textarea. Live proof: preview box y 485..551, card y 559..752, `form.contains(preview) === false`, parent `workspace-composer` (`before-attachment-outside-*.png`).
- `src/ui/harness/workspaces/harness-workspace-chat/theme.ts:26-28` - composer wrapper and card width `max-w-[calc(clamp(680px,64cqw,880px)_+_2rem)]`; prints draw a 768 px card.

## Pieces

| Piece | Exists | Where | Gap |
| --- | --- | --- | --- |
| Card shell | yes | `chat-composer.component.html:1`, `theme.ts:15` | look differs (16px radius, border, white/3% dark); no top slot |
| Attachment pill | yes (wrong place, wrong look) | `chat-attachment-preview.component.html:1-58` | renders size+mime chips and a 66px card; print draws a 26px pill |
| `+` attach | yes | `chat-attachment-input.component.html:5-26` | 40px bordered square; print draws a 28px ghost circle; a hint paragraph `:44-46` |
| Context ring | no UI | data: `src/shared/session/projections.ts:531` `projectSessionEvents` (pure, in `@decaf-ts/harness/shared`) gives `pressure` (`:64-69` `pressureTokens`, `contextWindow`, `occupancy`); events read: `src/ui/harness/workspaces/workspace-api.ts:128` `history(sessionId)` -> `GET /sessions/:id/events` (`src/server/controllers/sessions.controller.ts:171`) | new component + client fold |
| Model trigger | yes (compact = two icon buttons) | `chat-model-selector.component.html:5-37` | print draws provider mark + name + effort label |
| Model dropdown | partial | root/model/effort panes `:78-290`; search `:157-163`; provider groups `:169` | no provider icon tray, no Auto-compact row; panes instead of one panel |
| Auto-compact | no UI | backend threshold is global: `src/core/session/CompactionService.ts:523-525` (`config.thresholdTokens`); per-session settings route `POST /sessions/:id/settings` exists (`sessions.controller.ts:141`), no client method | UI row + persistence; backend honouring is a future ticket |
| Permission selector | yes, 3 modes | `src/ui/harness/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component.html:1-38`; modes `src/ui/harness/workspaces/workspace.service.ts:39,42`, state `:179`; second reader `harness-workspace-inspector.component.ts:87,134` | 4 modes with icon, description, check, red bypass |
| Mic | no | none in `src/**`, `plugins/*/src/ui` | new disabled button (owner: no capture API yet) |
| Send | yes | `chat-composer.component.html:64-84`, `theme.ts:23` | 40px square -> 28px circle |
| Tooltip | library | `for-angular/src/lib/directives/tooltip/tooltip.directive.ts:15,23` (`[ngx-decaf-tooltip]`) | check multi-line support |
| Dropdown | library | `for-angular/src/lib/components/dropdown/dropdown.component.ts:27-41` | used by the permission selector already |
| Theme contract | library | `for-angular/src/lib/components/dropdown/dropdown.component.ts:30-33` - `theme = input<Partial<IXTheme>>()` + `resolvedTheme = computed(() => mergeTheme(xTheme, this.theme()))`; `mergeTheme` exported (`for-angular/src/lib/shared/helpers.ts:1078`) | `src/ui/agent` components hold a fixed `theme` const (`chat-composer.component.ts:75-76`), so a caller can only add root classes |

## Consumers of the shared agent components

- `ngx-decaf-chat-composer`: `agent-chat.component.html`, `agent-composer-shell.component.html`, `harness-workspace-chat.component.html`.
- `ngx-decaf-chat-attachment-preview`, `-attachment-input`, `-model-selector`: `agent-chat.component.html`, `harness-workspace-chat.component.html`.
- `WorkspaceApprovalMode`: `workspace.service.ts`, approval selector, inspector, `src/ui/harness/public-api.ts:313`.

## Tokens already in `src/ui/harness/styles/tokens.css`

`--dcf-harness-radius-chat-composer` (:408, 20px), `--dcf-harness-color-bg-secondary` (:153), `--dcf-harness-color-bg-elevated` (:141), `--dcf-harness-interactive-hover` (:365), `--dcf-harness-interactive-active` (:360), `--dcf-harness-shadow-popover` (:546), `--dcf-harness-color-border-overlay` (:177), `--dcf-harness-color-brand-logo` (:199), `--dcf-harness-color-status-needs-you` (:289), `--dcf-harness-font-size-base` (:474). Light values on `:root`, dark on `.dcf-palette-dark`.

## i18n

`component.agent.*` keys live in the library catalogs (`for-angular/src/lib/i18n/data/en.json`, read-only here). Harness keys (`harness.workspace.approval.*`) live in `src/frontend/src/assets/i18n/en.json` and `pt.json`.

## Owner answers - code read for Q1, Q3, Q5, Q6 (2026-12-19)

Reference-app paths are relative to its root (its name and location are never written here).

### Q1 - how fast support is detected

- Reference app, native catalogue: a model's `FastTier` is the id of its service tier named "fast" (case-insensitive) or with id `fast` (`backend/internal/adapters/chatdriver/codexappserver/conversation.go:605-611`); `SupportsFast = FastTier != ""` (`backend/internal/httpd/controllers/conversations.go:902`, `backend/internal/adapters/agent/modelcatalog/catalog.go:680`, field doc `backend/internal/ports/chat.go:572-574`); launch flag `service_tier="priority"` (`backend/internal/adapters/agent/codex/codex.go:191-200`).
- Reference app, agent config options: a toggle whose id or name matches `/(?:^|[\s_-])fast(?:[\s_-]|$)/i` is the Fast toggle (`frontend/src/renderer/components/chat/TurnSettingsBar.tsx:360-363`, `:1435-1437`).
- Reference app, variant catalogues (two agents): a model id ending in `-fast` marks a fast variant; a family `hasFast` when any variant is fast (`frontend/src/renderer/lib/model-variants.ts:52-54`, `:69-92`, `:139`).
- Reference app, UI: row shown only for `supportsFast` (`frontend/src/renderer/components/chat/AgentSwitchPicker.tsx:902-905`), carried over only to a supporting model (`:916-923`), toggle writes `fastMode` or removes it (`frontend/src/renderer/components/chat/TurnSettingsBar.tsx:365-367`).
- Subscription providers (`/home/demerson/development/saaskit/harness/ng-harness/src/providers/subscriptions/providers/codex.ts:113-118`, `:405-419`): `supportsFastTier(entry)` = a `service_tiers` id equal to `priority`, or legacy `additional_speed_tiers` containing `fast`; `fastCapableModels()` unions every logged-in account's discovered catalogue, empty when logged out (`:762-790`); the host exposes `fastModels` per session and sends `service_tier: priority` only when the session speed is `fast` and the model supports it (`host.ts:600-608`, `:795-803`, `codex.ts:590-615`).
- Harness today: `LlmProviderDescriptor` has no fast field (`src/shared/llm/decorators.ts:48-58`); custom providers store `baseUrl` and `models` (`plugins/providers/src/models/provider.model.ts:30-50`) and the providers plugin already derives the `/models` endpoint (`plugins/providers/src/services/connection-test.ts:107-117`).

### Q3 - custom connection to a CLI provider account

- Harness default origins: `deepseek` -> `https://api.deepseek.com`, `openai` -> `https://api.openai.com/v1` (`src/core/llm/LlmService.ts:404-408`); `OPENAI_DEFAULT_BASE_URL` (`src/core/llm/OpenAiLlmService.ts:14`); Anthropic and Gemini API origins (`plugins/modlens/src/shared/config.ts:141`, `:157`).
- Subscription providers' API hosts: Claude `api.anthropic.com` (`.../providers/claude.ts:60-62`), Codex `chatgpt.com` (`codex.ts:61`), Copilot `api.githubcopilot.com` (`copilot.ts:76-78`), Grok `api.x.ai` (`grok.ts:57`).
- Descriptor carries `baseUrl` (`src/shared/llm/decorators.ts:54`).
- Fallback icon exists in the library sprite: `tabler-cloud-code` (`node_modules/@decaf-ts/for-angular/assets/icons-sprites.svg`).

### Q5 - favourites and the sliders button

- Reference app: favourites persisted in `localStorage` (`frontend/src/renderer/lib/model-favorites.ts:4-42`), listed first with a filled star (`frontend/src/renderer/components/chat/AgentSwitchPicker.tsx:620-640`), star toggles without picking (`:995-1010`); the sliders/gear button at the tray's end opens agent management (`:597`, `:812-818`, label "Manage agents...").
- Harness analog for client-side persistence: workspace pins in `localStorage` (`src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.ts:150`); providers settings page: plugin `providers` under `settings/:plugin` (`src/frontend/src/app/AppRoutes.ts:70`).

### Q6 - background variants

- Library card: `color = input<ElementColor | undefined>()` (`for-angular/src/lib/components/card/card.component.ts:328`) with `CARD_COLOR_CLASSES: Record<ElementColor, string>` incl. `transparent` and `default` (`for-angular/src/lib/components/card/theme.ts:34-49`).
- `mergeTheme` merges nested records one level deep, so a host can override one `background` entry (`for-angular/src/lib/shared/helpers.ts:1068-1093`).
- Settings replace semantics: the settings route replaces the whole object (`src/core/session/SessionLogService.ts:143-144`, `src/server/services/SessionsApiService.ts:366-380`).
