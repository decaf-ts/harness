# `DcfHarnessChatSlashCommandsComponent`

Tag: `ngx-decaf-harness-chat-slash-commands`.

Slash-command menu used by the chat composer and the workspace chat. It renders the command menu:
on an empty query an **Add** section (File, Goal, Plan, Feedback) followed by a **Commands** section
(Compact, Permission, Model, Export) and any plugin rows sorted by name; a typed query drops the
headings and ranks prefix matches first, then contiguous substrings, then ordered case-insensitive
subsequences.

## Import

```ts
import { DcfHarnessChatSlashCommandsComponent } from '@decaf-ts/harness-chat/ui';
```

## Inputs and outputs

| Member | Type | Default | Purpose |
| --- | --- | --- | --- |
| `commands` | `AgentChatSlashCommand[]` | `[]` | Menu rows in display order. Optional `title`, `glyph`, `section`, `kind`, `alias`, `hint`, `attachments`, `capability` and `definitionId` enrich the row face; plain `{ name, description }` rows keep the legacy shape. |
| `query` | `string` | `''` | Filters by fuzzy subsequence over name, title and alias, ignoring an optional leading slash. |
| `open` | `boolean` | `true` | Controls whether the menu is rendered. |
| `ariaLabel` | `string` | `''` | Optional accessible name override for the list. |
| `className` | `string` | `''` | Appended to root theme classes. |
| `theme` | `Partial<IChatSlashCommandsTheme>` | — | Theme override merged one level over `chatSlashCommandsTheme`. In the chat it drops the list card and padding for the shared dock box. |
| `uid` | `string` | generated | Per-instance component identifier; the listbox id is `${uid}-listbox`. |
| `locale`, `refreshing`, `enableDarkMode` | shared component inputs | — | Shared runtime and palette contract. |
| `select` | `AgentChatSlashCommand` output | — | Emits the chosen row. |
| `close` | `void` output | — | Requests that the host close the menu. |

## Row face and sections

A first-party row is recognized by its `definitionId` (`harness.command.<name>`); the pure
`command-menu.ts` module builds its localized title, description, glyph (`paperclip`, `target`,
`clipboard-list`, `send`, `arrows-minimize`, `shield`, `cpu`, `download`), section and dispatch kind
(`popupSelect`, `action`, `leadingInput`, `execute`). The client-only File row opens the Add section
with no description. A row shows `/name` as its alias when the localized title differs from the
registered name. Plugin rows close the Commands section, sorted by name.

## Keyboard and accessibility

Focus stays in the host textarea (combobox pattern); the host forwards `ArrowDown`/`ArrowUp`
(`navigate`), `Enter`/`Tab` (`pickActive`) and `Escape`/`Shift+Tab` (`dismiss`) to this component.
The listbox exposes `aria-activedescendant` naming the highlighted option; each option row is an
unstyled `ngx-decaf-button` whose inner button carries `role="option"`, `aria-selected`, the option
id, `data-command-index` and `data-command` through `HarnessInnerAriaDirective`. The standalone
`onKeydown` handles the same keys when focus sits on the list itself. `pickActive()` is a no-op when
the filtered list is empty, so the composer's Enter falls through to submit and its Tab moves focus
instead of being swallowed. The empty state renders `No matching commands` through
`component.agent.slash_commands.empty`.

## Testids and translation keys

`chat-slash-commands` (listbox), `chat-slash-command-<name>` (option host), `chat-slash-section`
(`data-section="add"|"commands"`), `chat-slash-empty`. Keys: `component.agent.slash_commands.label`,
`component.agent.slash_commands.empty`, `harness.commands.section.add`, `harness.commands.section.commands`.

## Theme

`chatSlashCommandsTheme` in `theme.ts` owns list, section heading, row text/glyph/alias/description/plugin,
active and inactive option, empty state and root classes. The menu geometry follows DESIGN.md: 6 px
row radius, the MenuSurface popover shadow token and light/dark token pairs. The SCSS file contains
only the host display rule.

## Spec

```bash
npm run test:frontend -- '../../../plugins/chat/src/ui/components/slash-commands/*.spec.ts'
```
