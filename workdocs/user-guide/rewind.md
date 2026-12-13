# Rewind and retract a chat message — quick reference

The **rewind** feature retracts one of your sent messages in a conversation. It
does not edit the existing session: it forks the conversation at the last
completed turn **before** the retracted message, archives the source session,
and opens the child session in place. The source stays readable; only the
branch you continue on is new.

The feature is a backend plugin, `@decaf-ts/harness-rewind` (plugin id
`rewind`), plus a per-message contribution in the chat UI. With the plugin
disabled nothing appears — no action, no route, no placeholder.

## Enable the plugin

Ship `plugins/rewind` (the `@decaf-ts/harness-rewind` package) in the plugin
roots and enable it like any v2 plugin:

- boot allowlist: add `rewind` (or `@decaf-ts/harness-rewind`) to
  `plugins.enabled` / `PLUGINS__ENABLED`; `plugins.disabled` is the kill-switch
  and wins over it.
- live toggle: `POST /plugins/rewind/enable` and `POST /plugins/rewind/disable`
  (the Plugins page uses the same endpoints).

The plugin declares the `services`, `controllers`, and `events` capabilities. It
uses the `harness-sessions` service (`forkBeforeMessage`,
`cancelRunningTurns`, `updateSessionStatus`) and, when present, the
`harness-workspace-registry` (`archiveSession`). Its runtime route is registered
through a reversible `effect()` disposer, so disabling the plugin unmounts the
route immediately.

## Retract from the chat

1. Open a conversation that has at least one completed turn.
2. Open the message's action bar and choose **Retract this message** from the
   overflow menu (the `…` button, separate from the inline copy/vote/edit/delete
   buttons). The action is contributed only for `user` messages and is marked
   destructive. It stays available while a turn runs; the confirmation then
   reports that the running turn will be cancelled.
3. Review the confirmation, then choose **Retract and continue**.

The confirmation states the consequences before anything is destroyed:

| Fact | Copy | Meaning |
|:--|:--|:--|
| Fork at | The completed turn boundary before this message | The child resumes from the last finished turn, not mid-turn. |
| Child | A new session opens in place | You continue in a new session; the page navigates to it. |
| Source | Archived but still readable | The original session is archived, not deleted. |
| Running turn | Cancelled before the fork | Only shown when a turn is still streaming; it is cancelled first. |

The dialog shows a short preview of the retracted message, disables both buttons
while a request is in flight, and displays a server error inline. `Escape` and
the backdrop cancel while idle.

The page then resolves the durable `user/message` event id and calls the rewind
route. It maps the retracted transcript message by its ordinal among user
messages to the same ordinal in the durable log, then navigates to
`/chat/<childSessionId>`.

## Disabled state

The retract action is absent, not disabled, whenever the plugin is not usable:

- the plugin is disabled or uninstalled, or the plugin-status probe fails, so
  `rewindEnabled` is `false` and `retractMessageActions` is empty;
- `POST /sessions/:id/rewind` is unmounted and answers **404** (the plugin HTTP
  registry also gates managed routes by live enabled state);
- the confirmation component stays mounted but renders nothing while `open` is
  `false` — there is no placeholder, tab, or ghost action.

## HTTP contract

The plugin exposes one route:

```http
POST /sessions/:id/rewind
Content-Type: application/json

{ "retractedUserMessageId": "<durable user/message event id>" }
```

Success:

```json
{ "newSessionId": "rewind-<digest>", "sourceArchived": true }
```

- `newSessionId` is the child session id. The client normalizes the response and
  accepts `newSessionId`, `childSessionId`, or `session.sessionId`, exposing it
  as `HarnessRewindResult.childSessionId`.
- `sourceArchived` reports whether the source archive committed.

Failure codes: `400` (missing session/message id, or the source is a
`subagent`/`side` session), `404` (unknown session, or the plugin disabled so
the route is unmounted), `409` (`RewindInFlightError` when a different retract is
already running for the session; `RewindForkUnavailableError` when the fork is
unavailable).

Rewind is idempotent per `(source session, retractedUserMessageId)`: a repeat
call joins the in-flight request, and after completion the recorded
`session/rewind` event replays the existing child instead of forking again. The
source session records `newSessionId`, `boundarySeq`, `inheritedEventCount`,
`archived`, and `origin: "rewind"`.

## `message-action` contribution contract (plugin authors)

`message-action` is an **additive client kind**. It travels through the open
`Contribution` envelope, so `apiVersion` stays `2` and no new root slot is
added. A host that does not know the kind keeps the envelope inert.

```ts
import {
  MESSAGE_ACTION_KIND,
  messageActionKindDefinition,
  type MessageActionContribution,
} from "@decaf-ts/ui-decorators/plugin";

const retract: MessageActionContribution = {
  kind: MESSAGE_ACTION_KIND,        // "message-action"
  id: "rewind",                     // stable id within your plugin
  title: "rewind.action",           // translation key
  label: "Retract this message",    // fallback / visible label
  description: "Forks the conversation before this message.",
  order: 900,                       // lower renders first
  data: {
    action: "retract",              // host action identifier you dispatch
    roles: ["user"],                // omit to apply to every role
    icon: "refresh",
    destructive: true,              // danger styling
    confirm: {
      title: "rewind.confirm.title",
      body: "rewind.confirm.body",
      confirmLabel: "rewind.confirm.confirm",
      cancelLabel: "rewind.confirm.cancel",
    },
  },
};
```

The host's `ContributionKindRegistry` must know the kind, or the envelope stays
inert. Register the definition once (the manifest `apiVersion` does not change):

```ts
import {
  createContributionKindRegistry,
  messageActionKindDefinition,
} from "@decaf-ts/ui-decorators/plugin";

const registry = createContributionKindRegistry();
registry.register(messageActionKindDefinition());
```

A harness plugin normally registers through the host-owned registry passed to
it; use the snippet only when you build the registry yourself.

Rules the host applies:

- Only actions whose `data.roles` include the message role are shown (`roles`
  omitted means every role).
- Actions render in the per-message overflow menu in `order` ascending, then by
  `id`; destructive actions get danger styling.
- Selecting an action emits `AgentChatMessageActionEvent`
  (`{ messageId, actionId, action }`) through the chat's `messageAction`
  output. The host decides what to do with `data.action` and `actionId`; the
  harness chat page wires only the `id: "rewind"` action and opens the retract
  confirmation itself.
- The optional `confirm` copy is a host hint. The harness page renders its own
  dialog (`HarnessRewindConfirmComponent`) using the same `rewind.confirm.*`
  keys.
- Backend plugins may declare the mirror kind through
  `BACKEND_PLUGIN_CONTRIBUTION_KINDS` (`integrations/src/plugins/backend.ts`).

See [`../plugin-development.md`](../plugin-development.md) for the rest of the
plugin API and [`user-guide.md`](./user-guide.md) for the full UI guide.
