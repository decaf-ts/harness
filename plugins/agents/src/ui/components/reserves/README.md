# reserves

`DcfHarnessAgentsReservesComponent` (`ngx-decaf-harness-agents-reserves`): the window "If the model
fails", with the two reserves of the agent in the order they are tried (the first is the cheaper
model, the second the fallback). Each is a `route` pair with the empty pair as "None".

## Behaviour

- Save stores `cheapProvider`, `cheapModel`, `fallbackProvider` and `fallbackModel` in one PATCH.
- A reserve equal to the main model or to the other reserve is refused in that reserve and nothing
  is saved; both empty is saved.
- Cancel closes without saving and without a question. Escape, the mask and the close button ask
  when something changed; the answer "stay" reopens the window.
- The focus goes back to the button that opened it (the pane does it on `closed`).

Test ids: `agents-reserves-modal`, `agents-cheap-provider`, `agents-cheap-model`,
`agents-fallback-provider`, `agents-fallback-model`, `agents-reserves-save`,
`agents-reserves-cancel`, `agents-reserve-first-error`, `agents-reserve-second-error`.

Spec: `reserves.component.spec.ts`.
