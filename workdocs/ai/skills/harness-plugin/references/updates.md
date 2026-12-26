# What a screen receives by itself

**A small notice shares the connection; a continuous heavy flow has its own.**

## Choose

| What the screen receives by itself | In the plugin class | If you choose wrong |
| --- | --- | --- |
| something changed; a status; the progress of a job; the text of a conversation | nothing: no constructor | with `own`, one more connection for each tab: by SSE a browser gives six to a server, for all its tabs, and then pages stay loading |
| a continuous heavy flow: output of a program, images | `super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } })` | shared, it fills the queue: above 1 MiB not read the connection is cut, and everything that shares it stops and comes back |
| the answer to a click | no update: an ordinary request | a connection open for nothing |

**Today an update only says "changed".** It carries no data: on each `changed` the screen reads the newest state by its route, such
as the last image, or the output after the last position it has. A flow that needs each piece pushed, or a source that must wait for a
slow page, is not possible through the entry yet: stop and ask the owner, and never fall back to the old classes.

**`type`**: leave it out, and the setting of the user holds. Give it only when the flow cannot work with the other one, and say why
in the comment of the constructor. **`own`**: the connection is used by no other plugin, by SSE or by WebSocket.

## The constructor

In `src/ui/plugin.ts`, only for a plugin with something special:

```ts
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { CONNECTION_TYPE } from "@decaf-ts/harness/shared";

export class CameraPlugin extends HarnessPlugin {
  readonly id = "camera";

  /** Its own WebSocket: its constant updates must not hold the queue of the others, nor take one of the browser's six. */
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

Example: `plugins/files/src/backend/updates/FolderUpdateSource.ts`.

## Never

- `WebSocket`, `EventSource`, `readSseStream` or a `fetch` of an event stream in a screen or plugin.
- An address or a type of connection in a screen.
- `registerLive`, `LiveStream`, `DcfHarnessLiveStream`, `LIVE_TRANSPORT` or `enableSse` in new code.
- Asking again on a timer what an update can tell.
