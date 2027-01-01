# `DcfHarnessChatModelSelectorComponent`

Tag: `ngx-decaf-harness-chat-model-selector`.

Two-level model and reasoning-effort menu for the agent chat composer. The trigger shows a bolt icon, the selected model name, and a chevron. It shows the localized placeholder when no model is selected.

The root menu has Model and, when supported, Effort rows. Model opens a searchable pane grouped by provider in catalogue order, with providerless models in the final localized Other group. Effort opens the selected model's effort list. The selector renders only supplied models; it never creates an automatic choice.

Model and effort options reserve a fixed leading check column, including on unselected rows. Their labels are left-aligned in a shared column; provider group headings and pane titles align with those labels.

## Import

```ts
import { DcfHarnessChatModelSelectorComponent } from '@decaf-ts/harness-chat/ui';
```

## Inputs and outputs

| Member | Type | Default | Purpose |
| --- | --- | --- | --- |
| `models` | `AgentChatModel[]` | `[]` | Available models and optional reasoning choices. |
| `model` | `AgentChatModel \| string \| null` | `null` | Selected model object or id. |
| `effort` | `string \| null` | `null` | Selected reasoning effort id; null uses the model default. |
| `disabled` | `boolean` | `false` | Disables opening and selection. |
| `ariaLabel` | `string` | `''` | Optional trigger accessible name override. |
| `className` | `string` | `''` | Classes appended to root theme classes. |
| `uid` | `string` | generated | Per-instance component identifier. |
| `locale` | `string` model | `''` | Shared locale state. |
| `refreshing` | `boolean` model | `false` | Shared refreshing state. |
| `enableDarkMode` | `boolean` | `true` | Follows the media service dark palette when enabled. |
| `modelChange` | `AgentChatModel` output | — | Emits the chosen model. |
| `effortChange` | `string \| undefined` output | — | Emits the effort id, or undefined for provider default. |
| `openChange` | `boolean` output | — | Emits each open or closed transition. |

Models may include `reasoning: { efforts: [{ id, name }], defaultEffort? }`. When no default effort exists, the effort pane offers Provider default first. Search matches model name, id, and description, and hides groups without matches.

The trigger, back controls and every row are library `ngx-decaf-button` components; the row roles (`menuitem`), selected `aria-current` and `data-model-id` are applied to the inner native button through `HarnessInnerAriaDirective`. The panel opens upward. Rows use `role="menuitem"`; model groups use `role="group"`. Arrow keys move focus, Escape returns to the prior pane and then closes with focus on the trigger, and Tab or an outside click closes the menu. The model search field receives focus when its pane opens. Home, End, and Space remain available for search editing.

## Translation keys

The English and Portuguese catalogs define `component.agent.model_selector.label`, `trigger`, `search`, `model`, `effort`, `provider_default`, `other`, `no_matching`, and `context_unknown`.

## Theme

`chatModelSelectorTheme` in `theme.ts` owns all visual classes. Row internals use `data-slot` hooks (`group-title`, `row-check`, `option-label`, `pane-title`, `back-icon`) instead of CSS class selectors. The SCSS file contains only host positioning rules.

## Single-panel variant (`variant="panel"`)

The default and `compact` modes render exactly as before. `variant="panel"` renders a labelled
trigger (provider mark, model name, effort) and one 256 px panel: search, provider tray with
the manage-providers button (a CLI of the computer shows "CLI" beside its icon), the active provider's model list (favourites first, "Default" tag),
the Effort row (its choices open in a box beside the panel, `ngx-decaf-harness-menu`), the conditional Fast mode row and the Auto-compact segmented row.

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `variant` | `'default' \| 'panel'` | `'default'` | Single-panel layout with labelled trigger. |
| `showPanelSettings` | `boolean` | `true` | Whether the `panel` variant shows the Effort, Fast mode and Auto-compact rows; a host that does not bind them (Prompt Studio) passes `false`. |
| `fastMode` | `boolean` | `false` | Fast mode switch state. |
| `autoCompact` | `'auto' \| '200k' \| '1m'` | `'auto'` | Active Auto-compact segment. |
| `favorites` | `readonly AgentChatModelFavorite[]` | `[]` | Favourite models shown first for the active provider. |
| `showContextWindow` | `boolean` | `false` | Shows each model row's context window size (`contextWindow`, compact K/M units); a model with no known size shows `component.agent.model_selector.context_unknown` ("unknown"), never `0`. Absent, the rows are unchanged. |
| `providerIcons` | `Record<string, string>` | `{}` | Optional provider mark URL override keyed by provider label. |
| `searchPlaceholder` | `string` | `harness.workspace.composer.search` | Search placeholder key. |
| `fastModeChange` | `boolean` output | — | Requested Fast mode state. |
| `autoCompactChange` | `'auto' \| '200k' \| '1m'` output | — | Requested Auto-compact setting. |
| `favoriteToggleEvent` | `AgentChatModelFavorite` output | — | Star toggled without selecting the model. |
| `providerPickEvent` | `string` output | — | Provider id chosen in the tray when it is not the one of the selected model; the host picks its model. |
| `manageProvidersEvent` | `void` output | — | Manage providers button activated (the panel closes first). |

`providerMark(providerId, baseUrl)` is the public resolver method (provider id plus base URL
host; `mock` none, `deepseek` mark, host table, else `cloud-code`). The Fast mode row shows iff
the selected model (else the default, else the first model) has `supportsFast === true`, with the
price hint `harness.workspace.composer.fastModeHint` under its label, linked to the switch
through `aria-describedby`. When `disabled` is true the switch is a native disabled button, so it
cannot be focused into an activation that does nothing. For a model without `supportsFast` the row
is absent from the DOM, leaves no gap or divider, and `fastModeChange` never emits.
