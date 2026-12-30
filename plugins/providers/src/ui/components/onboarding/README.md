# onboarding

`DcfHarnessProvidersOnboardingComponent` (`ngx-decaf-harness-providers-onboarding`): the content of the
first step of the onboarding window, the default provider. The window draws the title, the buttons and
the status line; this component draws the two cards of how to connect and only what the chosen option
needs: the command of a CLI, or the name, API type, address and key of a provider, and the model.

- The cards are one `radiogroup`: one unstyled `ngx-decaf-button` per card with `harnessInnerAria`
  (`role="radio"`, `aria-checked`, `aria-disabled`); arrows, Home and End pass over the cards that
  cannot be chosen. A card that is checking, reading or refused shows its command and "Check again".
- The lists are the library select; the fields are `ngx-decaf-input`, `ngx-decaf-password-field` and
  `ngx-decaf-label`; the errors are `ngx-decaf-field-error`; the refused test is `ngx-decaf-alert`.
- Every rule, every call and the typed key live in `DcfHarnessProvidersOnboardingService`
  (`../../services/onboarding.service.ts`). The key is bound through a plain field, never a signal, and
  the service asks the component where to put the focus.

Proof: `onboarding.component.spec.ts` and `../../services/onboarding.service.spec.ts`, run with
`npm run test:frontend`.
