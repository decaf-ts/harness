# What a screen receives by itself

**A state shares the connection; what a program or a camera keeps producing has its own.**

## Choose

| What the screen receives by itself | In the plugin class | What the screen does on `changed` |
| --- | --- | --- |
| a state: something changed, a count, a status, the progress of a job as a number or a phase, a conversation | nothing: no constructor | reads the state by its route |
| what a program or a camera keeps producing, for minutes or for ever: the log of a build, a terminal, images, video | `super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } })` | reads by its route the last image, or the output after the last position it has |
| the answer to a click | no update: an ordinary request | - |

**An update only says "changed"**: it carries no data. A flow that needs each piece pushed, or a source that must wait for a slow
page, is not possible through the entry: stop and ask the owner, and never fall back to the old classes.

**`type`** goes only with `own: true`, as `WEBSOCKET`, so that the extra connection is outside the six; everywhere else leave it out
and the setting of the user holds. The constructor takes each one alone too. In the server a WebSocket needs Node 22.22 or a later 22, or
24.9 or later: on another one the page is told nothing.

**A wrong choice.** An own connection for a state costs one more in each tab, and by SSE a browser gives six to a server, for all its
tabs: then pages stay loading. Such output on the shared connection costs little today, since an update has no data; once updates carry it
(not yet), a page more than 1 MiB behind is cut, with everything that shares the connection.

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
const stop = this.updates.observe(name, id, () => this.read(id));
```

- `changed` also comes once when the item starts and after each drop: the screen reads the item there and has no code of
  reconnection.
- By SSE a hidden page lets go of its stream 250 ms after it is hidden (`UPDATES_LIMITS.hiddenMs`) and opens it again when it is
  seen; the server then says each item once, which the screen handles as any start. By WebSocket a hidden page changes nothing.
  This holds also for an SSE connection of its own: a flow that cannot stop while the page is hidden declares WebSocket.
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
- `open` is called once for all the pages that listen to one item, and returns how to stop.

Examples: `plugins/git/src/backend/updates/GitWorkspaceSource.ts` is the smallest, a state of a workspace
(`check` resolves the workspace, `open` starts the poll shared by every page, the item is the workspace id);
`plugins/files/src/backend/updates/FolderUpdateSource.ts` is one with a text item.

## Never

- `WebSocket`, `EventSource`, `readSseStream` or a `fetch` of an event stream in a screen or plugin.
- An address or a type of connection in a screen.
- `registerLive`, `LiveStream`, `DcfHarnessLiveStream`, `LIVE_TRANSPORT` or `enableSse` in new code.
- Asking again on a timer what an update can tell.
