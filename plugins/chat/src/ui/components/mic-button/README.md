# DcfHarnessChatMicButtonComponent

`DcfHarnessChatMicButtonComponent` (`ngx-decaf-harness-chat-mic-button`) is the composer
microphone control. It ships disabled until an audio capture API exists.

## Inputs and outputs

| Name | Type | Default | Purpose |
| --- | --- | --- | --- |
| `disabled` | `boolean` | `true` | Disabled state; the button stays focusable via `aria-disabled` so the tooltip shows on keyboard focus. |
| `recording` | `boolean` | `false` | Reflected through `aria-pressed`. |
| `theme` | `Partial<IChatMicButtonTheme>` | — | Theme override merged with `mergeTheme`. |
| `toggleEvent` | `output<void>` | — | Emitted on activation while enabled; disabled clicks are swallowed. |

## Behaviour

- 28x28 ghost circle (library button) with an 18 px microphone icon; disabled renders at 50%
  opacity with `cursor-not-allowed`.
- The accessible name and tooltip are the translated
  `harness.workspace.composer.micDisabled` string ("Voice input (coming soon)") or `label`; the tooltip is the
  library's (`ngx-decaf-tooltip`), above the button, and is not announced a second time.

Spec: `mic-button.component.spec.ts`, run with `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`.
