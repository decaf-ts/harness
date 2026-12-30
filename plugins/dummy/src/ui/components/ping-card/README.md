# ping-card

`DcfHarnessDummyPingCardComponent` (`ngx-decaf-harness-dummy-ping-card`): the card a plugin adds to the settings page of another
one: a row of a settings card with the button that calls `GET /dummy/ping` and its answer. The address and the token come from the
application; the token is read on each call.

| Input | Value |
| --- | --- |
| `theme`, `className` | override of `theme.ts`; classes on the card |

It goes to the page through `DummyPingCard` (`../../panels.ts`). Spec: `ping-card.component.spec.ts`.
