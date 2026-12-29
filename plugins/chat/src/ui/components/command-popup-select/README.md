# `DcfHarnessChatCommandPopupSelectComponent`

Tag: `ngx-decaf-harness-chat-command-popup-select`.

Popup select opened by the `/model` and `/permission` command menu rows. It shows a focused search
field over the loaded options, filters rows locally, opens the highlight on the option marked as the
session's current value and emits the accepted option.

## Import

```ts
import { DcfHarnessChatCommandPopupSelectComponent } from '@decaf-ts/harness-chat/ui';
```

## Consumer API

| Member | Kind | Contract |
| --- | --- | --- |
| `options` | input `HarnessCommandPopupOption[]` | Rows `{ id, label, detail?, active? }`; `active` marks the session's current value and renders a check. |
| `title` | input | Accessible name of the popup and listbox (`/model options`). |
| `searchPlaceholder`, `searchLabel` | input | Search field placeholder and combobox accessible name. |
| `emptyLabel`, `noResultsLabel` | input | Line shown when the catalogue is empty or a query hides every row. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | shared | Standard component contract. |
| `theme` | input `Partial<IHarnessCommandPopupSelectTheme>` | Theme override merged one level over `harnessCommandPopupSelectTheme`; in the chat it drops the popup card and padding for the shared dock box. |
| `pick` | output `HarnessCommandPopupOption` | Emitted when an option is accepted (Enter, Tab, click). |
| `dismiss` | output `void` | Emitted on Escape, Shift+Tab or when the host closes the popup. |

## Behaviour contracts (do not regress)

- The search input is focused on desktop pointers (`(pointer: coarse)` skips the autofocus).
- Labels match fuzzily (prefix, substring, ordered subsequence); details match as substrings.
- `activeIndex` opens on the `active` option when the query is blank and resets to the top of the
  filtered rows while a query is typed; arrow keys wrap.
- The native search input carries `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`,
  `aria-controls` and `aria-activedescendant`; the listbox options are `role="option"` with
  `aria-selected` and stable per-instance ids.
- Filtering and selection use the same filtered order; the highlight is not the current value — the
  check glyph marks `option.active`.

## Testids

`harness-command-popup-select`, `harness-command-popup-search`, `harness-command-popup-list`,
`harness-command-popup-option` (`data-option-id`), `harness-command-popup-empty`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/chat/src/ui/components/command-popup-select/*.spec.ts'
```
