# DcfHarnessChatAtFilePickerComponent (`ngx-decaf-harness-chat-at-file-picker`)

Presentational `@` workspace path and agent picker mounted above the workspace composer while an `@` query
is active. The host loads the index (`GET /files/search`) and the callable agents, ranks and filters them
and owns the active index; the picker renders the small `at-file` header, folder/file library icons, agent
rows with initials, name and description, highlighted active row and the loading, error, empty and
truncated states. When agents are present they form the group Agents above the group Files, each with a
`role="group"` wrapper and its translated heading (`agents.call.group`, `agents.call.files`); without
agents the list stays the file list of today with no headings. Every visual class comes from
`harnessAtFilePickerTheme` (`theme.ts`); the component implements `IDecafComponent`, carries `@Dynamic()`
and OnPush, and follows the media service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-chat-at-file-picker
  [candidates]="candidates"        <!-- readonly HarnessAtMentionCandidate[] -->
  [activeIndex]="activeIndex"      <!-- number, clamped to the list -->
  [loading]="loading"              <!-- boolean -->
  [error]="error"                  <!-- string | null -->
  [truncated]="truncated"          <!-- boolean -->
  [theme]="themeOverride"          <!-- Partial<IHarnessAtFilePickerTheme> merged one level over the defaults -->
  (pick)="onPick($event)"          <!-- HarnessAtMentionCandidate -->
  (navigate)="onNavigate($event)"  <!-- folder candidate; from the browse button, ArrowRight or Tab -->
  (dismiss)="onDismiss()"          <!-- Escape while focus is inside the picker -->
/>
```

`HarnessAtMentionCandidate` is `HarnessAtFileCandidate` (`{ relative, kind: 'file' | 'dir', name, description? }`)
or `HarnessAtAgentCandidate` (`{ kind: 'agent', callName, name, description? }`). Agents are rendered
first and take the first flat `activeIndex` positions; file and folder rows follow in their ranked order.
Methods `pickActive()` and `navigateActive()` let the host forward the composer's `atPick` and ArrowRight
intents; `pickActive` emits `pick` for the active row and `navigateActive` emits `navigate` only for
directory rows. A folder row ends with a Browse folder button (accessible name `Browse folder {name}` /
`Explorar pasta {name}`, kit tooltip in the same text) that stops the row click and emits `navigate`; the
highlighted folder row shows the `Browse folder` hint and the `Tab` keycap. There is no double click: a
single click (or Enter) attaches the folder as before, and repeated clicks with `event.detail > 1` on a
row or Browse are ignored so a second tap never hits the row that moved under the pointer. Browse carries
`tabindex="-1"` so it is not a Tab stop inside the `role="option"` row. Tab on a highlighted folder enters
it, Tab on a file or agent accepts it, Shift+Tab dismisses and ArrowRight still enters the folder.

## Contracts

- `role="listbox"` sits on the scrollable list; rows are `role="option"` with `aria-selected`, per-instance
  ids derived from `uid()` and `aria-activedescendant` pointing at the active row. With agents present
  the listbox holds two `role="group"` wrappers with `aria-labelledby` headings, the agent group first.
- Rows keep `tabindex="-1"` and prevent `mousedown` default so the composer textarea keeps focus while a
  click picks the row. Agent rows render initials hidden from assistive technology, the name and the
  description, so the option name carries the agent name.
- The header text is the translated `harness.atFile.header` (`at-file`); all visible strings use
  `DcfTranslatePipe` keys from `harness.atFile.*` and `agents.call.*`.
- `loading` and `error` lines render above the list; the empty state only renders when neither loading nor
  error is set; `truncated` renders a note below the list.
- `row` and `rowActive` are complete class alternatives; `rowActive` restates its own hover and `dark:`
  utilities so the base hover never repaints the active row.
- Folder icons use the library `ngx-decaf-icon` (`folder` / `file`); agent rows use the initials badge, and
  selection is appended by the host as `@relative` plus `/` for directories, or `@agent:<call name>`, each
  with a trailing space.

## Gotchas

- Do not add a focusable row or steal focus from the textarea: the composer owns the keyboard model
  (ArrowUp/Down/Enter/Escape) and the host forwards ArrowRight/Tab (Tab drills into a folder, accepts a
  file or agent; Shift+Tab dismisses). The browse button prevents mousedown default so focus stays in the
  textarea, and its click stops propagation so it never picks the folder.
- The host follows the chosen row by identity when the candidate list changes and resets it when the
  query changes; the picker clamps `activeIndex` only for rendering and picking.
- No agents means no group wrappers and no headings; do not render an empty Agents group.

Spec: `at-file-picker.component.spec.ts`, run with `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`.
