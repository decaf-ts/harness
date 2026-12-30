# create

`DcfHarnessAgentsCreateComponent` (`ngx-decaf-harness-agents-create`): the window of "New agent".
It asks for the name, the role and the description, and creates the agent with Create.

## Behaviour

- Opened from the state (`DcfHarnessAgentsService.openCreate`), which the New agent button of the
  heading and the empty list call.
- An empty name keeps the window open with the refusal in the name field. A refusal of the server
  names the field it belongs to; the others show over the form.
- A created agent has every tool and the default model (the defaults of the server), becomes the
  selected agent and the focus goes to its persona.
- Escape, the mask and Cancel close the window and clear what was typed; nothing closes while a
  creation runs.

Spec: `create.component.spec.ts`.
