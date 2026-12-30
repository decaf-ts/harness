# route

`DcfHarnessAgentsRouteComponent` (`ngx-decaf-harness-agents-route`): a provider and a model chosen
together. Used by the model card of the agent page and by the two reserves of the "If the model
fails" window.

## API

- `provider`, `model` (`input<string>`): the pair on screen; both empty is the default of the application.
- `providers` (`input<readonly LlmProviderDescriptor[] | null>`): the catalogue; `null` while unread.
- `defaultModel` (`input<string>`): model shown in the label of the empty pair.
- `allowDefault` (`input<boolean>`, default `true`): whether the empty pair (default of the application) is offered.
- `disabled` (`input<boolean>`): locks both selects.
- `prefix` (`input<string>`, default `agents-route`): prefix of the ids and test ids (`<prefix>-provider`, `<prefix>-model`).
- `pairChange` (`output<AgentPair>`): emitted only when the pair is whole.

## Behaviour

- Choosing a provider clears the model and sends nothing; the model select waits for the choice.
- Choosing a model with a provider chosen emits the pair. Choosing the default of the application
  emits the empty pair.
- A stored provider or model that the catalogue no longer has stays selected and is marked with
  `agents.model.missingOption`.
- The owner gives the pair back as inputs; a new pair from the owner replaces the one waiting here.

Spec: `route.component.spec.ts`.
