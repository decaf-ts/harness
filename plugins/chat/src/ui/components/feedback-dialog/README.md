# `DcfHarnessChatFeedbackDialogComponent`

Tag: `ngx-decaf-harness-chat-feedback-dialog`.

Session feedback dialog opened by a bare `/feedback` (menu pick or typed without text). It is built
on the library `ngx-decaf-dialog` (`DcfDialogComponent`) frame and offers the seven fixed feedback categories as
toggleable chips plus an optional description; every field is optional.

## Import

```ts
import { DcfHarnessChatFeedbackDialogComponent } from '@decaf-ts/harness-chat/ui';
```

## Consumer API

| Member | Kind | Contract |
| --- | --- | --- |
| `open` | model `boolean` | `true` renders the dialog; the modal writes `false` when the user closes it. Opening resets category and description. |
| `busy` | input `boolean` | Disables the chips, textarea and submit while the host posts the feedback. |
| `className` | input | Extra classes for the dialog frame. |
| `uid`, `locale`, `refreshing`, `enableDarkMode` | shared | Standard component contract. |
| `submit` | output `HarnessFeedbackDraft` | `{ category?, description? }`; empty fields are omitted, the description is trimmed. |

## Behaviour contracts (do not regress)

- The seven chips follow `FEEDBACK_CATEGORIES` in presentation order and carry `aria-pressed`.
- Submitting emits once; the host is responsible for `POST /sessions/:id/feedback`, the toast and
  closing the dialog on success, and for keeping it open on failure.
- Chips carry `data-dialog-autofocus` on the first category so the dialog focuses a sensible control.

## Testids and translation keys

`harness-feedback-dialog`, `harness-feedback-category-<id>`, `harness-feedback-description`,
`harness-feedback-submit`. Keys: `harness.commands.feedback.*` in `en.json` and `pt.json`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/chat/src/ui/components/feedback-dialog/*.spec.ts'
```
