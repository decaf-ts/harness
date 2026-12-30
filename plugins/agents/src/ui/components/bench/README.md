# bench

`DcfHarnessAgentsBenchComponent` (`ngx-decaf-harness-agents-bench`): the window "Test". It sends
one message to the draft of the agent on the screen (a save on its way ends first) through
`POST /agents/:id/test`, with no tools.

## Behaviour

- Says before sending that the test calls the model, costs money and uses no tools.
- Shows the output, the provider and the model that answered, the tokens and the cost. A reserve
  that answered is said.
- A failure says why and keeps the message; the button is off while it runs.
- Close leaves without a question.

Test ids: `agents-bench-modal`, `agents-bench-cost`, `agents-bench-input`, `agents-bench-run`,
`agents-bench-error`, `agents-bench-result`, `agents-bench-output`, `agents-bench-meta`,
`agents-bench-reserve`, `agents-bench-close`. Spec: `bench.component.spec.ts`.
