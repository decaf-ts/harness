# Owner scripts, walked by the implementer, 2026-12-26

Real server (`bin/harness.cjs web`, mock provider) and a built web client, own ports and data folder, Chrome driven by
Playwright. A workspace with a folder `docs` shown in the Files tab; each file was created from outside the application.
The setting was stored through `PUT /general-settings` before each script; the choice in the screen is in the last table.

## (a) to (d)

| Script | File shown after | Requests of the page to `updates` |
| --- | --- | --- |
| (a) stored SSE | 341 ms | `POST /updates/subscribe`, `GET /updates?cid=…`; no `files/changes` |
| (b) stored WebSocket | 335 ms | one `/updates` WebSocket, whose messages name `WorkspaceFolder`; no `GET /updates` |
| (c) Files declares WebSocket, SSE stored | 350 ms | one `/updates` WebSocket |
| (d) SSE, server stopped and started | created while down: 3815 ms after the start; the next one: 344 ms | same two requests |
| (d) WebSocket, server stopped and started | created while down: 1927 ms after the start; the next one: 339 ms | one `/updates` WebSocket |

(c) used the plan's line in `plugins/files/src/ui/plugin.ts`, in the form `override readonly connection = CONNECTION_TYPE.WEBSOCKET;`,
removed after the build.

## Settings > General (C24)

| Language | Label | Help text | Options | Choosing the other one |
| --- | --- | --- | --- | --- |
| en | Connection | What carries the updates of the page, such as files that change. Applies after the page is loaded again. | Server-sent events, WebSocket | stored `websocket` |
| pt | Conexão | O que transporta as atualizações da página, como arquivos que mudam. Vale depois que a página for recarregada. | Server-sent events, WebSocket | stored `sse` |

## Console

Errors seen while walking, none from `updates` except the refused connections while the server was down:
`404` on `/terminal/live/<id>` and on `/sessions/<id>/commands`, on pages this work does not touch.

## Not walked

Dark mode, a 390 px window, and a token configured in the browser (the server side of it is C05 and C07). The page
and the server had different origins in every script, so the credentials header was exercised.
