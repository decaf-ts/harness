# `DcfHarnessChatCommandClaimChipComponent`

Tag: `ngx-decaf-harness-chat-command-claim-chip`.

Claim chip shown in the composer draft (projected into `chatComposerTop`) while a leading-input
command such as `/goal` or `/feedback` waits for its arguments. It shows the claimed token, the
localized title and the input hint; Send dispatches the command line instead of a chat message.

## Import

```ts
import { DcfHarnessChatCommandClaimChipComponent } from '@decaf-ts/harness-chat/ui';
```

## Consumer API

| Member | Kind | Contract |
| --- | --- | --- |
| `command` | input | Registered command name (`goal`). |
| `token` | input | `/name` token the chip replaced in the draft; defaults to `/<command>`. |
| `title` | input | Localized command title shown beside the token. |
| `hint` | input | Input hint of the row (for example `[<objective>|clear|edit <objective>|pause|resume]`). |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | shared | Standard component contract. |
| `remove` | output `void` | Emitted by the remove button; the host clears the claim. |

## Behaviour contracts (do not regress)

- The remove button is a 24 px target with a translated `aria-label` naming the command.
- The chip renders nothing editable; focus stays in the composer textarea, which the host refocuses
  after a removal.

## Testids and translation keys

`harness-command-claim-chip` (`data-command`), `harness-command-claim-remove`.
Keys: `harness.commands.claim.remove`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/chat/src/ui/components/command-claim-chip/*.spec.ts'
```

The title and hint truncate (`min-w-0 truncate`) so a long command title keeps the remove button on screen; the remove button has a `focus-visible:outline-solid` ring.
