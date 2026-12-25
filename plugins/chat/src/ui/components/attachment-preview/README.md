# `DcfHarnessChatAttachmentPreviewComponent`

Tag: `ngx-decaf-harness-chat-attachment-preview`.

Preview strip for files staged for the next chat message. It renders allowlisted image thumbnails, short text previews, file metadata and a remove action for each attachment.

## Import

```ts
import { DcfHarnessChatAttachmentPreviewComponent } from '@decaf-ts/harness-chat/ui';
```

## Inputs and outputs

| Member | Type | Default | Purpose |
| --- | --- | --- | --- |
| `attachments` | `AgentChatStagedAttachment[]` | `[]` | Files staged for the next send. |
| `maxTextPreview` | `number` | `100` | Maximum characters in a decoded or supplied text excerpt. |
| `ariaLabel` | `string` | `''` | Optional accessible name override for the preview strip. |
| `className` | `string` | `''` | Appended to the root theme classes. |
| `uid` | `string` | generated | Per-instance component identifier. |
| `locale` | `string` model | `''` | Shared locale state. |
| `refreshing` | `boolean` model | `false` | Shared refreshing state. |
| `enableDarkMode` | `boolean` | `true` | Follows the media service dark palette when enabled. |
| `remove` | `string` output | — | Emits the id of the removed attachment. |

## Rendering and lifecycle

- Image files use an existing URL when supplied or a generated object URL and render through `ngx-decaf-image`. The shared URL allowlist blocks unsafe schemes; generated object URLs are revoked when attachments leave the input or the component is destroyed.
- Text MIME types include `text/*`, JSON, XML and JavaScript. If no preview is supplied, the component reads the file text and truncates it to `maxTextPreview` characters.
- Other MIME types render as file cards. Sizes are formatted as bytes, kilobytes or megabytes.
- An empty attachment list renders no preview section.

## Translation keys

The English and Portuguese catalogs define `component.agent.attachment_preview.label`; each remove
button is named with its file through `harness.workspace.composer.reference.removeChip` (`Remove
{label}` / `Remover {label}`), and has a `focus-visible:outline-solid` ring.

## Theme

`chatAttachmentPreviewTheme` in `theme.ts` owns image, text and file item states, metadata chips, thumbnails and the remove button. Stable `data-slot` hooks (`item`, `thumb`, `fallback-icon`, `excerpt`, `chip`) mark the test-asserted regions. The SCSS file contains only the host display rule.

## Workspace contract additions

| Input | Type | Default | Purpose |
| --- | --- | --- | --- |
| `theme` | `Partial<IChatAttachmentPreviewTheme>` | — | Theme override merged with `mergeTheme`; templates read `resolvedTheme()`. |
| `variant` | `'card' \| 'pill'` | `'card'` | `pill` renders the compact 26 px pill row (no size/mime chips); `card` keeps the original DOM. |

Pill mode uses the `pill*` theme slots: 24x24 thumbnail (image preview or file glyph mask), 12 px muted name truncated at 120 px and a 12 px remove glyph.
