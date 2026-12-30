# Terminal

`TerminalComponent` (`ngx-decaf-harness-terminal`): one live terminal of the server, in a tab of the right panel or in the bottom part of the Workspace page, exported
from `@decaf-ts/harness-terminal/ui`.

## Inputs

| Input | Type | Default | Use |
| --- | --- | --- | --- |
| `sessionId` | `string \| undefined` | `undefined` | session of the tab |
| `workspaceId` | `string \| undefined` | `undefined` | workspace whose folder the shell starts in |
| `apiBaseUrl` | `string` | `""` | harness API base URL of the default client |
| `apiToken` | `string \| undefined` | `undefined` | bearer token of the default client |
| `instanceKey` | `string \| undefined` | `undefined` | terminal id; without it the saved one, else one per session (`tab.<sessionId>`, random for a draft) |
| `restoredEnded` | `boolean` | `false` | tab brought back after a reload for a program that ended: shows its transcript and attaches only when the person asks for a new shell |
| `takeFocus` | `boolean` | `true` | whether a terminal just opened takes the focus; read once |
| `savedState`, `saveState` | tab state | - | keep that id across a reload |
| `transport` | `TerminalPtyTransport \| undefined` | `undefined` | transport of this terminal only |
| `typed` | `string \| undefined` | `undefined` | text typed into the session once for the terminal id, when the terminal is ready, with no line end; refused with a line break or control character; a remounted tab of the same terminal id types nothing; comes only from a component of the application |

There are no outputs.

## Transport precedence

The transport is chosen once, when the terminal opens: the `transport` input, then the app-wide class
bound by `provideTerminalPtyTransport(Class)`, then `TerminalPtyClient` with `apiBaseUrl` and
`apiToken`. Tabs with the same backend share one `TerminalLiveConnection`: one `Terminal` updates item per page, on the plugin's own WebSocket.

## Behaviour

It attaches while its session is on screen and parks the terminal when the session or workspace leaves
or the view is destroyed; the program keeps running. `closeTerminal(id)` kills it when its tab is
closed. An agent's terminal is never restarted from the page, and a pinned or agent terminal of
another session is joined without this tab's folder. The emulator is created once its box has a size. What the server kept is drawn before the live
output, and the emulator's answers to old questions in it are not sent. A lost stream is opened again
each 2 s; after three failures the reason and Retry show. A view that leaves while its attach is on its way parks after the answer, or sends nothing. An
agent terminal that is gone is only reported.

Tab and Shift+Tab go to the program; **Shift+Escape** leaves the terminal, moving the focus to the
tab of the panel, and the accessible name says so. A tab the user opens takes the focus once its
program runs. Ctrl+Shift+C, Ctrl+Insert and Cmd+C copy; Ctrl or Cmd with a click opens a web
address, wrapped or written by the program (OSC 8, whose address shows on hover); Ctrl or Cmd with
`+`, `-` or the wheel changes the font size.

```bash
npm run test:frontend -- '../../../plugins/terminal/src/ui/**/*.spec.ts'
```

In the right panel `instanceKey` is the terminal id, also for a pinned terminal shown in another
session; the panel keeps one guest tab per key in each session panel. A terminal of the agent takes
typing like any other. The tab takes its title from the shell once attached. A tab restored for a
program that already ended reads its transcript with `GET /terminal/live/:client/transcript/:id`
without attaching, so no new shell starts until the person picks New terminal. Tabs, limit, menu and
restore are in `../../panel`.

In the bottom part `instanceKey` is `bottom.<workspaceId>`: one terminal per workspace, in every conversation of it. It has no tab,
takes no number and is left out of `restore`. It belongs to the workspace: it takes no place of a conversation, archiving or
rolling back one leaves it running, and removing the workspace ends it.
