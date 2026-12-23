# ping-card

`DcfHarnessDummyPingCardComponent` (`ngx-decaf-harness-dummy-ping-card`): the card a plugin adds to the settings page of another
one: the ping panel (`../ping`) as a row of a settings card. The address and the token come from the application.

| Input | Value |
| --- | --- |
| `theme`, `className` | override of `theme.ts`; classes on the card |

It goes to the page through `DummyPingCard` (`../../panels.ts`). Spec: `ping-card.component.spec.ts`.
