# Probe of the decaf path, 2026-12-26

Throwaway code, outside the repository, own ports and temporary folders. Real: `@decaf-ts/for-http` 1.2.0, `@decaf-ts/for-nest` 1.2.0
(`DecafStreamModule` with `subscriptionMode`), Nest, `ws`, the `FileWatchService` of the files plugin with `fs.watch`. Stand-ins: a
workspace registry with two folders and a one-line token check. Not run: the harness server itself.

## Server and client in Node

`w1` shows `.` and `src.d` (a name with a dot). Also asked and refused: a link that leaves `w1`, an unknown workspace, `Session`.

| Step | SSE | WebSocket |
| --- | --- | --- |
| items said when they start | `.`, `src.d`; 2 watches | the same |
| file created in `.`, then in `src.d` | `.`, then `src.d` | the same |
| file in a folder not shown, in `w2`, behind the link; `refresh("Session", ...)` | nothing | nothing |
| folder added while open | it is said; 3 watches | the same |
| folder removed | 2 watches | the same |
| server stopped | 0 watches | 0 watches |
| file created while down, server started on the same port | each item said again; 2 watches; a later change arrives | the same |
| every item left | 0 watches, 0 pages, 0 sockets | the same |
| token in any address | no | no |
| wrong token | nothing received | nothing received |

Both types at once on the same folder: each received the change, 1 watch. Leaving and returning in the same tick: works in both.

## Browser (Chromium), page and server on different origins

| `Access-Control-Allow-Credentials` | SSE | WebSocket |
| --- | --- | --- |
| absent, as in the server today | refused by the browser (CORS, credentials mode `include`) | works |
| `true` | works | works |

Bundle of the client alone: 320 kB minified, 96 kB compressed, measured outside the application build; most of it is decaf packages the application already loads. Probably new to it:
`axios` (60 kB minified), `for-http` (31 kB), `ofetch` and `event-source-plus` (5 kB each). Hence the `import()` on first use.

## What the probe taught

- The event of something that is not a stored record passes end to end: `adapter.refresh(name, "update", id, context)` on the server
  reaches `observe()` in the browser. `context` must come from `adapter.context("update", {}, undefined)`; a bare `Context` throws (`noEmit`).
- Asking by item needs no override of decaf's private code: `HttpDispatcher` reads the topic from the `class` text of the observer and adds `.*`.
- One dispatcher for each adapter is no limit: two adapters live together.
- The adapter that publishes must be created after the persistence of the server: `RamAdapter` also takes the flavour name `ram`, and a second
  one without an alias then fails with "already registered". `Adapter.unregister(alias)` when the server closes.
- In the browser, `Adapter.unregister(alias)` right after creating the adapter keeps it from becoming decaf's current adapter; it goes on working.
- `UpdateSubscriptions` starts the items of a page in a microtask after `claimConnection`: decaf adds its observer just after that call.
- Defect of decaf 1.2.0: leaving several items in one tick makes `HttpDispatcher` send one `subscribe` without headers, answered `401` when a
  token is set, with a `console.warn`. Harmless: that page has left, and a page that never connects starts nothing.
- `HttpDispatcher` calls `logCtx`; a WebSocket dispatcher does the same (`logCtx([], "update", true)`) before `updateObservers`.
