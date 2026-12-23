# DcfHarnessChatSkillSourcePreviewComponent (`ngx-decaf-harness-chat-skill-source-preview`)

## What it is

Right-panel preview of one skill's raw `SKILL.md` source. It reads the bounded raw text of the
skill named by its `name` input through `DcfHarnessSkillPreviewService` (and so through the
optional `AGENT_SKILL_TRANSPORT` token) and renders it verbatim with the shared
`ngx-decaf-harness-chat-code-block` component (plain, not syntax-highlighted). Loading, failed and
truncated states are explicit. It lives in the `agent` entry (`@harness/agent`), is registered in
the Workspace right panel as the hidden entry `skill.source`
(`src/frontend/src/app/plugins/skill-source-panel.registration.ts`), and follows the media
service dark palette.

## Consumer API

```html
<ngx-decaf-harness-chat-skill-source-preview [name]="skillName" />
```

| Name | Default | Purpose |
| --- | --- | --- |
| `name` | `''` | Skill name whose source is read; changing it reloads the source. |
| `className` | `''` | Caller classes joined to the root slot through `elementClass`. |
| `uid` | generated | Unique component instance id (`IDecafComponent`). |
| `locale` | `''` | Application locale (`IDecafComponent`). |
| `refreshing` | `false` | Whether the component is refreshing (`IDecafComponent`). |
| `enableDarkMode` | `true` | Whether the component follows the media service dark palette. |

Public members: `state` (signal `'idle' | 'loading' | 'ready' | 'failed'`), `content` (signal raw
source text) and `truncated` (signal, true when the server cut the source at 256 KiB).

## Behavior contracts

- The effect watching `name` reloads the source on every change; a response that arrives after the
  name changed (or after the component was destroyed) is discarded.
- An empty name stays `idle` and renders an empty root. A non-empty name goes `loading` (spinner
  with `role="status"` and `aria-busy="true"` plus the translated text), then `ready` with the
  code block titled with the skill name, or `failed` with a `role="alert"` message.
- Without the transport token the service rejects with a `HarnessError`
  (`SkillTransportUnavailableError`) and the preview shows the failed state.
- When the server reports `truncated: true` a `role="status"` banner renders
  `agent.chat.skill.source.truncated` above the text.
- Every user-visible string is translated through `AgentTranslateFallbackPipe` with the
  `agent.chat.skill.source.*` keys and English fallbacks.
- The dark palette class is synchronized from `NgxMediaService` and can be disabled per instance.
- Presentation lives only in `theme.ts` (Tailwind utilities; colours from `var(--dcf-harness-*)`
  tokens); the stylesheet carries the `:host` box rule only.

## Gotchas

- Stable hooks: `data-testid="harness-skill-source-preview"` on the root, `data-state` on the root,
  and `data-slot` values `loading`, `loading-text`, `failed`, `truncated`, `body`. The root keeps
  the non-BEM `dcf-harness-skill-source-preview` class.
- The source is untrusted text: it renders only through the code block interpolation (never
  HTML); do not replace the code block with an `innerHTML` surface.
- The right-panel entry is registered with `showInLauncher: false`; it opens only through
  `requestRightPanelEntry('skill.source', { name })` (from a `/name` chip).

## Testing

```bash
NO_COLOR=1 npm run test:frontend -- '../ui/agent/components/harness-skill-source-preview/*.spec.ts'
```

The spec proves `[C18]` the transport read and rendered text, loading, failed (including the
missing transport), truncated and name-change reload states, `[C19]` the colour-utility token
audit over the row, chip and preview themes, every theme slot through the DOM, the
`IDecafComponent` members and the dark-palette toggle.
