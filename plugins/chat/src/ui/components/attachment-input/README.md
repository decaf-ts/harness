# DcfHarnessChatAttachmentInputComponent

`DcfHarnessChatAttachmentInputComponent` provides the chat attachment intake control. It validates selected, pasted, and dropped files, then emits accepted files and structured rejection details.

## Import

```ts
import { DcfHarnessChatAttachmentInputComponent } from "@decaf-ts/harness-chat/ui";
```

## Usage

```html
<ngx-decaf-harness-chat-attachment-input
  [accept]="['image/*', 'text/*']"
  [multiple]="true"
  [maxSize]="5_000_000"
  (filesSelected)="attach($event)"
  (rejected)="handleRejections($event)"
/>
```

The file picker is rendered through the library `DcfFileInputComponent`; its native input remains within the library component. The trigger uses `DcfButtonComponent` with a plus icon and a translated screen-reader name. The paste hint remains available to assistive technology without taking space in the composer row.

## Inputs

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `accept` | `string[]` | `['image/*', 'text/*', 'application/json', 'application/pdf', '.txt', '.md', '.markdown', '.csv', '.json', '.pdf']` | MIME patterns or filename extensions to accept. |
| `multiple` | `boolean` | `true` | Accept more than one file per selection. |
| `disabled` | `boolean` | `false` | Disable intake handling and picker access. |
| `globalPaste` | `boolean` | `false` | Handle file paste events outside this component; pastes inside editable fields, dialogs, the terminal and the Files editor are ignored. |
| `pasteAllow` | `string \| undefined` | `undefined` | CSS selector of a container whose own editable controls still accept a global file paste (the composer the input belongs to); other editable fields stay excluded. |
| `takesOutside` | `boolean` | `true` | Whether a file dropped or dragged outside every chat is for this input. |
| `maxSize` | `number \| null` | `null` | Maximum allowed file size in bytes; a larger file is rejected with the size message. |
| `uid`, `locale`, `enableDarkMode`, `className` | shared component inputs | — | Shared runtime, palette, and styling contract. |
| `ariaLabel` | `string \| undefined` | translated default | Override the trigger accessible name. |

## Outputs

| Output | Type | Purpose |
| --- | --- | --- |
| `filesSelected` | `File[]` | Files that passed MIME and size validation. |
| `rejected` | `AgentChatAttachmentRejection[]` | Rejected file details and reason (`mime`, `size` or `image`). |
| `error` | `string` | Translation key for the rejection message. |

## Behavior

- The native file picker accepts the configured MIME patterns and allows multiple files when enabled.
- File size is measured in bytes; size rejection takes precedence over MIME rejection and image decode failure. A raster image that cannot be decoded is rejected with reason `image` and nothing is emitted; a rejected selection announces `component.agent.attachment_input.invalid_size`, `component.agent.attachment_input.invalid_image` or `component.agent.attachment_input.invalid_type`.
- Pasted files are accepted inside the host. Set `globalPaste` to include paste events elsewhere in the document, except inside editable fields, dialogs, the terminal and the Files editor; `pasteAllow` lets the composer's own editable control accept a pasted file too.
- A window overlay appears while files are dragged and accepts a drop. Nested drag events keep it visible until the final leave.
- With several chats on one page, a paste, a drag or a drop inside a `ngx-decaf-harness-chat` belongs to that chat's input only. Outside every chat, a paste goes to the input with `globalPaste`, a file dragged or dropped to the one with `takesOutside`.
- The file input is cleared after selection so the same file can be selected again.
- The library's hidden native file input is kept out of the tab order (`tabIndex=-1`); the Attach trigger is the focus stop that opens the picker.
- Disabled components ignore selection, paste, and drop events.
- Caller `className` values are appended to the root theme classes. `enableDarkMode` controls the shared dark palette class.

All visible strings use `component.agent.attachment_input` catalog keys in English and Portuguese. Every visible action has a translated accessible name and visible keyboard focus styling.

## Accessibility

The trigger is a 40 pixel square library button with an expanded hit area, visible keyboard focus, and a translated name. The library file input has a translated label and remains programmatically opened by the trigger. Rejection feedback is announced through an alert region.

## Testing

The spec preserves the upstream behavior tests and adds the shared component, theme-slot, compiled-style, dark-mode, library-control, accessibility, and focus-target checks.

## Workspace contract additions

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `theme` | `Partial<IChatAttachmentInputTheme>` | — | Theme override merged with `mergeTheme`; templates read `resolvedTheme()`. |
| `iconSize` | `number` | `20` | Pixel size of the `+` sprite glyph. |
| `showHint` | `boolean` | `true` | When `false` the paste-hint paragraph is not rendered. |
| `tooltip` | `string` | `component.agent.attachment_input.add` | Translation key of the trigger tooltip/title. |
| `glyph` theme slot | `string` | `''` | Non-empty replaces the sprite glyph with a CSS mask. The workspace no longer overrides it: the attach button renders the fallback `ngx-decaf-harness-chat-icon name="plus"` (Tabler `tabler-plus`) at `iconSize` 14. |
