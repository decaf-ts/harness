---
name: harness-ui-contrib
description: Give a decaf harness plugin a screen - a panel, a settings page, texts - with HarnessPlugin and @panel. Use when a plugin must change what the application shows. It only works for a plugin written in the harness repository.
---

# Harness UI of a plugin

A screen is compiled with the application, from `plugins/<id>/src/ui/plugin.ts`. **A plugin outside the repository has
no screen**; loading one at run time does not exist. Say so instead of writing UI that nothing draws.

Smallest example, to copy: `plugins/dummy/src/ui/`. Rules: repository skills `harness-plugin` (slots, wiring, decorators of each file),
`harness-settings` (settings pages) and `harness-ui-components` (components), in `workdocs/ai/skills/`.

| File in `src/ui/` | Holds |
|:--|:--|
| `plugin.ts` | one class that extends `HarnessPlugin`: `id`, `panels`, `settings`, `texts`; a constructor only for a heavy flow |
| `panels.ts` | one class with `@panel({ slot, component })` per place asked; `components` imports lazily |
| `shell.ts` | exports the plugin class; imports no component |
| `components/<name>/` | the Angular component |
| `i18n/en.json`, `pt.json` | the texts |

Then `npm run plugin-list` and rebuild the application. Never register the plugin by hand in the application.

## Control surface metadata

Every contribution is mirrored automatically by the `control` plugin's
contribution-backed dcp-1 surface when control is enabled (catalogue,
enumeration, `panel.open`/`route.goto`, generic form/action/invoke paths). A new
plugin must consider its control surface when registering contributions: give
every panel/page/action a title and description, declare form fields/schema on
the contribution or in `decaf.plugin.control`, and classify any invocable
commands/tools/skills/actions and mutations with `risk`, `tier`,
`requiresApproval`, `phrases` and `backing`. Unclassified mutations are
fail-closed; see repository skill `harness-plugin` "Control surface" section.

## What the screen receives by itself

A screen never opens a connection (`WebSocket`, `EventSource`, an event stream). The server registers a source inside `ctx.effect`,
`ctx.effect(Service.get("harness-update-sources").register({ name, check(id), open(id, changed) }))` (`check` refuses what the caller
may not see; `open` returns how to stop). The screen calls `inject(HARNESS_UPDATES).observe(name, id, changed)`, which returns how to
stop; `HARNESS_UPDATES` and `HarnessPlugin` come from `@decaf-ts/harness-core/ui/shell`.

An update says "changed", or carries one piece. When a state is enough, call `changed()`: the screen reads the state by its route
(also once at the start and after a drop). When each piece matters, call `changed(data)`: each page that follows the item receives
that value, in order, once; it is not stored and never sent again. `await changed(data)` waits for the pages to take it, or to be
dropped; a page that takes nothing for 10 s (`UPDATES_LIMITS.stalledMs`, by WebSocket) is dropped, so await only when the program
must wait. A screen with pieces reads the state by its route at each `changed()`, keeps the pieces that arrive meanwhile, then drops
those the state already has (by their number); what came before the first `changed()` is ignored. A heavy flow on the shared
connection cuts a page more than 1 MiB behind, with everything that shares the connection: keep a terminal, images or video on a
connection of its own (examples: `plugins/terminal` and `plugins/browser`).

A state (a count, a status, the progress of a job as a number or a phase) shares the connection: write no constructor. What a program or a
camera keeps producing (the log of a build, a terminal, images, video) has its own, and the screen reads the last image, or the output after
the last position it has:

```ts
import { CONNECTION_TYPE } from "@decaf-ts/harness/shared";

// in the class of plugin.ts
constructor() {
  super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } });
}
```

An item that must go on while the page is hidden asks `observe(name, id, changed, { hidden: true })`: only for what must go on with
the page hidden, since it holds one of the six; the other items rest while hidden. An item of a heavy flow may also ask
`{ lost }`: called when its connection falls, or when no first `changed()` came in `UPDATES_LIMITS.helloMs` (a refused item, or a
Node that takes no WebSocket).

Give `type` only like this, with `own`: the extra connection is then outside the six that a browser gives to a server by SSE (the
server needs Node 22.21 or a later 22, or 24.9 or later, for it). On another one the door stays off with one warning that names
the range, and the status of the terminal and of the browser panel carries the reason. An own connection for a state uses up those six and pages stay loading. Never declare a
`connection` property, and never poll what an update can tell.

Slots today (`plugins/workspaces/src/ui/slots.ts`): `sidebar.right.pane.tab`, `sidebar.right.pane.tab.title`,
`chat-region.footer.branch`, `workspace.dock.bottom`.

`@panel`, `@page`, `@flow`, `@theme` and `@locale` on classes the package `entry` exports are also published in
`GET /plugins/ui-contributions`. The application draws none of those by itself; only its `settings` list is used.
