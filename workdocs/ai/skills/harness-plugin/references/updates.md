# What a screen receives by itself

**A state shares the connection; what a program or a camera keeps producing has its own.**

## Choose

| What the screen receives by itself | In the plugin class | What the screen does on `changed` |
| --- | --- | --- |
| a state: something changed, a count, a status, the progress of a job as a number or a phase, a conversation | nothing: no constructor | reads the state by its route |
| what a program or a camera keeps producing, for minutes or for ever: the log of a build, a terminal, images, video | `super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } })` | reads by its route the last image, or the output after the last position it has |
| the answer to a click | no update: an ordinary request | - |

**An update says "changed", or carries one piece.** When a state is enough, call `changed()`: the screen reads the state by its
route. When each piece matters, call `changed(data)`: every page that follows the item receives that value, in order, once; it is
not stored and never sent again. `await changed(data)` waits for the pages to take it, or to be dropped; by WebSocket a page that
takes nothing for 10 s (`UPDATES_LIMITS.stalledMs`) is dropped. Await only when the program must wait, as a terminal or the live
image does.

**A screen with pieces follows one rule:** at each `changed()` it reads the state by its route, keeps the pieces that arrive
meanwhile, then drops those the state already has (by their number). What came before the first `changed()` is ignored.

**`type`** goes only with `own: true`, as `WEBSOCKET`, so that the extra connection is outside the six; everywhere else leave it out
and the setting of the user holds. The constructor takes each one alone too. In the server a WebSocket needs Node 22.21 or a later 22, or
24.9 or later. On another one the door stays off with one warning that names the range, `GET /terminal/status` and
`GET /browser/chrome/status` carry the reason, and `lost` tells a page that asked for it; the rest of the server works.

**A wrong choice.** An own connection for a state costs one more in each tab, and by SSE a browser gives six to a server, for all its
tabs: then pages stay loading. A heavy flow on the shared connection cuts a page more than 1 MiB behind (`behindBytes`), with
everything that shares the connection; by SSE decaf tells nothing of the reader, so the source cannot wait. Keep it on a connection
of its own (examples: `plugins/terminal` and `plugins/browser`).

## The constructor

In `src/ui/plugin.ts`, only for a plugin with something special:

```ts
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { CONNECTION_TYPE } from "@decaf-ts/harness/shared";

export class CameraPlugin extends HarnessPlugin {
  readonly id = "camera";

  /** Images keep arriving: a connection of its own, by WebSocket so that it is not one of the browser's six. */
  constructor() {
    super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } });
  }
}
```

The class never declares a `connection` property: the structure test refuses it.

## The screen

```ts
private readonly updates = inject(HARNESS_UPDATES); // from "@decaf-ts/harness-core/ui/shell"

// a state: read it by its route
const stop = this.updates.observe(name, id, () => this.read(id));

// pieces: take each value, and read the state when no value comes
const stopPieces = this.updates.observe(Notice, "all", (piece) => {
  if (piece === undefined) this.readState();
  else this.take(piece as HarnessNotice);
});
```

- `changed` with no piece also comes once when the item starts and after each drop: the screen reads the item there and has no
  code of reconnection.
- By SSE a hidden page lets go of its stream 250 ms after it is hidden (`UPDATES_LIMITS.hiddenMs`) and opens it again when it is
  seen; the server then says each item once, which the screen handles as any start. By WebSocket a hidden page changes nothing.
  This holds also for an SSE connection of its own: a flow that cannot stop while the page is hidden declares WebSocket.
- An item that must go on while the page is hidden asks it with `observe(name, id, changed, { hidden: true })`: only for what
  must go on with the page hidden, since it holds one of the six. An item asked for while hidden opens the connection at once,
  and one that leaves while hidden leaves the connection too.
- An item may ask `observe(name, id, changed, { lost })`: `lost` is called when the connection of the item falls, and when no
  first `changed()` came in `UPDATES_LIMITS.helloMs`, which is also how a refused item and a Node that takes no WebSocket are
  noticed. By SSE a fall cannot be told; only a missing first `changed()` is. The item stays asked and follows again when the
  connection comes back, unless the caller stops it.
- To change item, observe the new one before leaving the old one.
- Call `stop()` when the screen is destroyed. The connection opens with the first item and closes with the last.

## The server

A source `{ name, check(id), open(id, changed) }`, registered inside `ctx.effect`:

```ts
const updates = Service.get<Service & { register(source: FolderUpdateSource): () => void }>("harness-update-sources");
ctx.effect(updates.register(new FolderUpdateSource(watch, ctx.context)));
```

- `name` is what the screen observes: letters, digits and `_`.
- `check` refuses what the caller may not see.
- `open` is called once for all the pages that listen to one item, and returns how to stop. Its `changed` takes the piece to
  send (`changed(job)`), or none to say "read the present state".

Core serves the item `Project` (`PROJECT_UPDATES` of `@decaf-ts/harness/shared`, id `all`):
`ProjectSource` in `src/backend/server/updates/` calls `changed` with no piece when any project is
created, updated, paused, resumed, archived, restored or has its folders changed; the page reads the
projects by their route.

Core also serves the item `Workflows` (`WORKFLOWS_UPDATES` of `@decaf-ts/harness/shared`, id `all`):
`WorkflowsSource` in `src/backend/server/updates/` calls `changed()` with no piece when a trigger of any workflow
changed (turned on or off, paused, accepted, events marked) or a workflow run starts or ends; the page reads the
triggers and the waiting runs by their routes.

Core also serves the item `Budget` (`BUDGET_UPDATES` of `@decaf-ts/harness/shared`, id `all`):
`BudgetSource` in `src/backend/server/updates/` calls `changed()` with no piece once per tick on `budget/changed`
(a layer was stored, or midnight came) or `budget/alert` (a limit reached its alert or its end); the page reads the
layers and the alerts by `GET /ai/budgets`.

Examples: `plugins/git/src/backend/updates/GitWorkspaceSource.ts` is the smallest, a state of a workspace
(`check` resolves the workspace, `open` starts the poll shared by every page, the item is the workspace id);
`src/backend/server/updates/WorkspaceChecksSource.ts` is one of the core server, registered in `bootstrap.ts`, whose
item is the workspace id and whose changes are announced by the checks service;
`plugins/files/src/backend/updates/FolderUpdateSource.ts` is one with a text item;
`plugins/files/src/backend/updates/FilesExtraSource.ts` sends a piece on each change of an install job.

## Never

- Opening a connection, an event stream or a class for the type in a screen or plugin: the screen asks `HARNESS_UPDATES` and the
  server registers a source of `harness-update-sources`.
- An address or a type of connection in a screen.
- Offering a live stream by name, choosing the carrier of the page, or enabling the old SSE bridge in new code.
- Asking again on a timer what an update can tell.
