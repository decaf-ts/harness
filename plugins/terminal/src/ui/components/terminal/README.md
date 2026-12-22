# Terminal

`TerminalComponent` (`ngx-decaf-terminal`): terminal panel over one persistent PTY session, exported
from `@decaf-ts/harness-terminal/ui`.

## Inputs

| Input | Type | Default | Use |
| --- | --- | --- | --- |
| `sessionId` | `string \| undefined` | `undefined` | PTY owner, trimmed; `default` when absent or blank |
| `apiBaseUrl` | `string` | `""` | harness API base URL of the default client |
| `apiToken` | `string \| undefined` | `undefined` | bearer token of the default client; no `Authorization` header when absent |
| `transport` | `TerminalPtyTransport \| undefined` | `undefined` | transport of this terminal only |

There are no outputs.

## Transport precedence

The transport is chosen once, when the terminal opens; a later change of an input has no effect.

1. the `transport` input;
2. the app-wide class bound by `provideTerminalPtyTransport(Class)` (`TERMINAL_PTY_TRANSPORT`);
3. `TerminalPtyClient`, with `apiBaseUrl` and `apiToken`.

`terminal.component.spec.ts` pins it: "uses the app-wide transport when no input is given", "prefers
the transport input over the app-wide transport", "keeps the transport resolved at open when the
input changes" and, for the default client, "C3 opens the PTY session for the resolved owner with the
bearer token".

## Behaviour

It opens a session when it mounts, polls the screen every 700 ms, forwards input and resize, offers
Reconnect and New terminal when the session needs the user, and closes the session once on destroy.
When it is destroyed while the session is still opening, it closes the session as soon as the open
response arrives, so no shell stays on the server.

Reloading, leaving or closing the page (`pagehide`) closes the session as well, and the terminal opens a
new one after the reload; a page restored from the back/forward cache also gets a new session. The
default client sends that `close` with `keepalive`, so it completes after the page is gone. A custom
transport must do the same: a request the browser cancels with the page leaves the shell running.

Not covered: a page left while `open` is still pending does not know the session id, and a browser that
crashes or loses the network sends nothing. Those shells run until the server stops.

```bash
npm run test:frontend -- '../../../plugins/terminal/src/ui/**/*.spec.ts'
```
