# Plugin Slash Commands

A plugin exposes a slash command as **two halves**:

1. a `command` contribution that declares the metadata the host catalogue shows
   (`id`, `title`, `description`, `category`, optional `icon`/`shortcut`), and
2. an executable handler registered with `ctx.registerCommand({ id, run })`.

Keeping the halves separate means the command list is never a second catalogue:
the host reads metadata from the same revisioned contribution catalog used by
the plugin detail panel, and only joins it with the handler registry to decide
whether a command is runnable.

## Authoring

```ts
import {
  defineBundle,
  defineCommand,
} from "@decaf-ts/integrations/plugins/sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";

const echoCommand = defineCommand({
  id: "notes.echo",
  title: "Echo",
  description: "Echo the trailing arguments back to the conversation.",
  category: "notes",
  handler: "notes.echo",
});

interface CommandCapableContext extends PluginContext {
  registerContribution?(contribution: ReturnType<typeof defineCommand>): () => void;
  registerCommand?(registration: {
    id: string;
    run: (execution: { args: string; sessionId?: string; taskId?: string }) => unknown;
  }): () => void;
}

export const notesBundle = defineBundle({
  name: "notes",
  register(context: PluginContext): void {
    const ctx = context as CommandCapableContext;
    // Metadata — shown by /commands and the plugin detail catalogue.
    ctx.effect?.(ctx.registerContribution!(echoCommand));
    // Executable half — invoked by the dispatcher.
    ctx.effect?.(
      ctx.registerCommand!({
        id: "notes.echo",
        run: ({ args, sessionId }) => ({ echo: args, sessionId }),
      })
    );
  },
});
```

Important details:

- The command `id` must match in both halves. The host resolves the owning
  `pluginId` from the contribution, so two plugins can use the same id without
  colliding.
- Commands are split across two capabilities: the metadata contribution is a
  `panels` surface, while the executable handler is a `commands` surface. A v2
  manifest must declare `"panels"` for the contribution and `"commands"` for
  `ctx.registerCommand` (`"panels"` and `"commands"` together in the common
  case).
- Both registrations go through `ctx.effect(...)`, so disabling or uninstalling
  the plugin removes its metadata and its handler together.
- `run` may return a value or a promise. The dispatcher redacts secrets from the
  result, the recorded arguments, and any thrown error message before returning
  or appending them to a session, so a secret never reaches the session log or
  SSE stream through the command path.
- Available commands are listed by `GET /commands` and executed by
  `POST /commands/:id/dispatch` or `POST /sessions/:id/commands`.

## Dispatch semantics

`CommandDispatcherService` runs a handler in a bounded execution context:

| Bound | Value |
| --- | --- |
| Default timeout | 10 s |
| Maximum timeout | 30 s |
| Maximum argument length | 8 000 chars |

It rejects an unknown id (`404`), a command whose owning plugin is disabled
(`403`, or `404` once the disable has unwound its catalogue entry and handler),
a contribution with no handler (`409`), a timeout (`504`), and any handler
failure (`500`). If plugin state cannot be read the dispatcher fails closed
(`503`) instead of assuming every command is enabled. Successful runs record `command/dispatch` and
`command/result` events on the invoking session; failures record
`command/error`. A disabled plugin's command disappears from the catalogue and
from the dispatcher, because its contributions and handler are unwound
together.

## Reference implementation

`plugins/dummy` registers `dummy.echo` this way. It is covered by the plugin
command integration tests.
