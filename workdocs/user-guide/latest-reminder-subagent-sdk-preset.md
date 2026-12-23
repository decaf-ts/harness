# Latest reminder, subagent continuation, and SDK presets — quick reference

Three related harness-core capabilities added for parity with upstream
(`context/latest-reminder`, `subagent-continuable-provider`,
`bundle/sdk-preset`). This page is the maintainer/user reference for enabling
and limiting each one.

## Latest reminder

`LatestReminderService` (`src/backend/core/context/latest-reminder.ts`) appends one
durable, source-attributed reminder line for the newest user message in an LLM
request. The line records the calendar date, weekday, platform, and language,
is wrapped in a `<system-reminder>` frame, and is re-projected into the request
as a `system`-role message. It is appended once per `(session, message)`: the
recorded ids are hydrated from session history, so a restart never duplicates a
reminder.

The service is opt-in through the context wiring; nothing is appended unless
`registerContextLoaders(...)` registered its handler on the dedicated
`agent/request-context` channel. The agent loop dispatches that channel after
`agent/request`, so a `waterfall` handler on `agent/request` can coexist without
being forced onto `serial`.

### Configuration

| Knob | Where | Default | Meaning |
|:--|:--|:--|:--|
| `HARNESS__LATEST_REMINDER__LANGUAGE` | environment | `en` | Language for the weekday and language-name segments. Accepts a supported primary tag (`zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt`) or a full locale; unsupported values fall back to `en`. |
| `language` | `ContextLoaderWiringOptions.language` | env value | Default language for the reminder when `latestReminder.language` is omitted. |
| `timeZone` | `ContextLoaderWiringOptions.timeZone` | resolved process zone (`TZ`, then `Intl` default) | IANA zone used for the date/weekday. |
| `latestReminder.language` | `registerContextLoaders` option | `options.language` | Per-loader language override. |
| `latestReminder.timeZone` | `registerContextLoaders` option | `options.timeZone` | Per-loader zone override. |
| `latestReminder.platform` | `registerContextLoaders` option | `process.platform` | Platform label written into the line. |
| `latestReminder.enabled` | `registerContextLoaders` option | `true` | Set `false` to construct the service but never record. |
| `enableLatestReminder` | `registerContextLoaders` option | `true` | Set `false` to skip registering the handler and the event type entirely. |

```ts
await registerContextLoaders(
  { context, bus, sessions, prompts, effect },
  {
    workspaceRoot,
    language: "pt",
    timeZone: "America/Sao_Paulo",
    latestReminder: { platform: "web" },
  }
);
```

To disable reminders without touching code, pass
`enableLatestReminder: false` (or `latestReminder: { enabled: false }` when only
recording should stop). The durable event type is
`context/latest-reminder`; `registerLatestReminderEventType(...)` registers it
as a `system`-role message-producing event and returns a reversible disposer.

## Subagent continuation

`SubagentService` (`src/backend/core/subagent/SubagentService.ts`) offers three ways to
talk to a child:

- `spawn(parentSessionId, prompt)` — a fresh-context child (`spawn` provider).
- `fork(parentSessionId, prompt)` — a child seeded with the parent's completed
  turn prefix (`fork` provider).
- `continue({ childSessionId, prompt })` — **another turn in an existing
  child**, never a duplicate session.

`continue(...)` is gated by the provider capability
`SubagentProvider.continuable`. Both built-in providers declare `continuable:
true`; a provider that does not is rejected with `UNSUPPORTED_CAPABILITY`.
Continuation:

- requires a `childSessionId` that is already a subagent child
  (`INVALID_REQUEST` otherwise),
- reuses the child's recorded model unless `model`/`llm` override it,
- runs the turn through `AgentLoopService` and appends `subagent/end` with
  `continued: true`,
- fails with `CHILD_BUSY` (HTTP 409) while the child already has a turn in
  progress, and `CHILD_FAILED` (HTTP 500) if the turn fails.

```ts
const first = await subagents.spawn({ parentSessionId, prompt: "Plan the change." });
const again = await subagents.continue({
  childSessionId: first.childSessionId,
  prompt: "Now implement step 2.",
});
```

Use `spawn`/`fork` to create work; use `continue` to add a turn to work that
already exists.

## SDK preset selection

The SDK profile registers the Web-equivalent preset roster
(`WEB_PRESETS`: `standard`, `chat`, `ptc`, `minimal`, `cordis`). Select a preset
in any of three places:

1. `bootHarnessSdkRuntime({ preset: "ptc" })` /
   `HarnessSdkRuntimeOptions.preset` — initial selection for the runtime.
2. `SdkStdioOptions.preset` / `HarnessSdkServerOptions.preset` — initial
   selection for the stdio server.
3. `initialize({ preset: "chat" })` — per-client selection at handshake; the
   selected id is returned in `InitializeResult.preset`.

The first prompt on a session pins the composed preset by appending an
`sdk/session-preset` event, so later turns reuse it regardless of the runtime's
current selection. `SessionPromptResult.preset` reports the composed id. When
the profile has no preset registry, the `presets` runtime surface is absent and
sessions run without a composed preset.

```ts
const runtime = await bootHarnessSdkRuntime({ preset: "ptc" });
runtime.presets?.select("chat");        // change the default for new sessions
runtime.presets?.composition("ptc");    // flatten before inspecting
```
